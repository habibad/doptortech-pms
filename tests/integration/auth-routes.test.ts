import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { RoleCode, type PrismaClient } from "@/generated/prisma/client";
import { requireDatabaseUrl } from "@/lib/env";
import { hashPassword } from "@/server/auth/password";
import { createRateLimitBucketKey } from "@/server/auth/tokens";
import { createPrismaClient } from "@/server/database/prisma-client";

let activeCookieJar: Record<string, string> = {};

vi.mock("next/server", async () => {
  const actual = await vi.importActual<typeof import("next/server")>("next/server");
  return {
    ...actual,
    connection: vi.fn().mockResolvedValue(undefined),
  };
});

vi.mock("next/headers", () => ({
  cookies: vi.fn(async () => ({
    get: (name: string) => {
      const value = activeCookieJar[name];
      return value ? { name, value } : undefined;
    },
  })),
}));

import { POST as changePasswordPost } from "@/app/api/auth/change-password/route";
import { POST as forgotPasswordPost } from "@/app/api/auth/forgot-password/route";
import { POST as loginPost } from "@/app/api/auth/login/route";
import { POST as logoutPost } from "@/app/api/auth/logout/route";
import { POST as resetPasswordPost } from "@/app/api/auth/reset-password/route";
import { GET as sessionGet } from "@/app/api/auth/session/route";
import { POST as revokeSessionPost } from "@/app/api/auth/sessions/[id]/revoke/route";

const TEST_DOMAIN = "auth-routes-test.doptortech.local";
const ORIGIN = "http://localhost:3000";

function applySetCookie(response: Response) {
  const rawSetCookie = response.headers.get("set-cookie");
  if (!rawSetCookie) return;
  const firstPair = rawSetCookie.split(";")[0];
  if (!firstPair) return;
  const eqIdx = firstPair.indexOf("=");
  if (eqIdx === -1) return;
  const name = firstPair.slice(0, eqIdx).trim();
  const value = firstPair.slice(eqIdx + 1).trim();
  if (!value || rawSetCookie.toLowerCase().includes("max-age=0")) {
    delete activeCookieJar[name];
  } else {
    activeCookieJar[name] = value;
  }
}

describe("Stage A Auth API Route Handlers", () => {
  let prisma: PrismaClient;
  const createdUserIds: string[] = [];
  const createdBucketKeys: string[] = [];

  async function seedTestUser(roleCode: RoleCode, password = "RoutePass123") {
    const suffix = randomUUID().slice(0, 8);
    const email = `route-${suffix}@${TEST_DOMAIN}`;
    const passwordHash = await hashPassword(password);
    const role = await prisma.role.findUniqueOrThrow({ where: { code: roleCode } });
    const dept = await prisma.department.findFirstOrThrow({ where: { isActive: true } });

    const user = await prisma.user.create({
      data: {
        name: `Route User ${suffix}`,
        email,
        passwordHash,
        isActive: true,
        userRoles: { create: { roleId: role.id } },
        employee: {
          create: {
            departmentId: dept.id,
            designation: "Security Tester",
            joinedAt: new Date(),
            isActive: true,
          },
        },
      },
    });
    createdUserIds.push(user.id);
    createdBucketKeys.push(
      createRateLimitBucketKey("email", email),
      createRateLimitBucketKey("email_ip", `${email}|127.0.0.1`),
      createRateLimitBucketKey("email_ip", `${email}|untrusted-proxy-peer`),
      createRateLimitBucketKey("fp_email", email),
    );
    return { user, email, password };
  }

  beforeAll(() => {
    prisma = createPrismaClient(requireDatabaseUrl());
  });

  beforeEach(() => {
    activeCookieJar = {};
  });

  afterAll(async () => {
    const cleanupKeys = new Set<string>([
      ...createdBucketKeys,
      createRateLimitBucketKey("ip", "127.0.0.1"),
      createRateLimitBucketKey("ip", "untrusted-proxy-peer"),
      createRateLimitBucketKey("fp_ip", "untrusted-proxy-peer"),
      createRateLimitBucketKey("rp_ip", "untrusted-proxy-peer"),
      ...createdUserIds.map((uid) => createRateLimitBucketKey("cp_user", uid)),
    ]);
    await prisma.authRateLimit.deleteMany({
      where: { bucketKey: { in: Array.from(cleanupKeys) } },
    });
    if (createdUserIds.length > 0) {
      await prisma.auditLog.deleteMany({
        where: {
          OR: [
            { actorId: { in: createdUserIds } },
            { entityId: { in: createdUserIds } },
          ],
        },
      });
      await prisma.employee.deleteMany({
        where: { userId: { in: createdUserIds } },
      });
      await prisma.user.deleteMany({
        where: { id: { in: createdUserIds } },
      });
    }
    await prisma.$disconnect();
  });

  it(
    "handles login, session retrieval, cross-site origin blocking, logout, and password change",
    { timeout: 20_000 },
    async () => {
    const { email, password } = await seedTestUser(RoleCode.SALES_MEMBER, "RoutePass123");
    const ip = "198.51.100.88";
    createdBucketKeys.push(createRateLimitBucketKey("ip", ip));
    createdBucketKeys.push(createRateLimitBucketKey("email_ip", `${email}|${ip}`));

    // Cross-site Origin blocked with 403
    const csrfRes = await loginPost(
      new Request(`${ORIGIN}/api/auth/login`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "https://evil.example",
          host: "localhost:3000",
        },
        body: JSON.stringify({ email, password }),
      }),
    );
    expect(csrfRes.status).toBe(403);

    // Failed login returns generic 401
    const failRes = await loginPost(
      new Request(`${ORIGIN}/api/auth/login`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: ORIGIN,
          host: "localhost:3000",
          "x-forwarded-for": ip,
        },
        body: JSON.stringify({ email, password: "WrongPassword9" }),
      }),
    );
    expect(failRes.status).toBe(401);
    const failBody = (await failRes.json()) as { error: { message: string } };
    expect(failBody.error.message).toBe("Invalid email or password.");

    // Unauthenticated session check
    const unauthSession = await sessionGet();
    const unauthBody = (await unauthSession.json()) as {
      data: { authenticated: boolean; user: null };
    };
    expect(unauthSession.status).toBe(200);
    expect(unauthBody.data.authenticated).toBe(false);
    expect(unauthBody.data.user).toBeNull();

    // Valid login sets HttpOnly cookie and omits sensitive hashes
    const loginRes = await loginPost(
      new Request(`${ORIGIN}/api/auth/login`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: ORIGIN,
          host: "localhost:3000",
          "x-forwarded-for": ip,
        },
        body: JSON.stringify({ email, password }),
      }),
    );
    expect(loginRes.status).toBe(200);
    expect(loginRes.headers.get("set-cookie")).toContain("HttpOnly");
    applySetCookie(loginRes);

    const loginJson = (await loginRes.json()) as {
      data: { user: Record<string, unknown> };
    };
    expect(loginJson.data.user.email).toBe(email);
    expect("passwordHash" in loginJson.data.user).toBe(false);
    expect("tokenHash" in loginJson.data.user).toBe(false);

    // Authenticated session check
    const authSession = await sessionGet();
    const authBody = (await authSession.json()) as {
      data: { authenticated: boolean; user: { sessionId: string; email: string } };
    };
    expect(authBody.data.authenticated).toBe(true);
    expect(authBody.data.user.email).toBe(email);

    // Change password succeeds, revokes sessions, and clears cookie
    const changeRes = await changePasswordPost(
      new Request(`${ORIGIN}/api/auth/change-password`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: ORIGIN,
          host: "localhost:3000",
        },
        body: JSON.stringify({
          currentPassword: password,
          newPassword: "UpdatedRoutePass789",
        }),
      }),
    );
    expect(changeRes.status).toBe(200);
    applySetCookie(changeRes);

    const postChangeSession = await sessionGet();
    const postChangeJson = (await postChangeSession.json()) as {
      data: { authenticated: boolean };
    };
    expect(postChangeJson.data.authenticated).toBe(false);

    // Re-login with new password then logout
    const reLoginRes = await loginPost(
      new Request(`${ORIGIN}/api/auth/login`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: ORIGIN,
          host: "localhost:3000",
          "x-forwarded-for": ip,
        },
        body: JSON.stringify({ email, password: "UpdatedRoutePass789" }),
      }),
    );
    expect(reLoginRes.status).toBe(200);
    applySetCookie(reLoginRes);

    const logoutRes = await logoutPost(
      new Request(`${ORIGIN}/api/auth/logout`, {
        method: "POST",
        headers: { origin: ORIGIN, host: "localhost:3000" },
      }),
    );
    expect(logoutRes.status).toBe(200);
    applySetCookie(logoutRes);

    const afterLogout = await sessionGet();
    const afterLogoutJson = (await afterLogout.json()) as {
      data: { authenticated: boolean };
    };
    expect(afterLogoutJson.data.authenticated).toBe(false);
    },
  );

  it(
    "handles forgot/reset password and own vs unauthorized cross-user session revocation",
    { timeout: 20_000 },
    async () => {
    const env = process.env as Record<string, string | undefined>;
    const originalExpose = env.AUTH_EXPOSE_DEV_RESET_TOKEN;
    const originalNodeEnv = env.NODE_ENV;
    env.AUTH_EXPOSE_DEV_RESET_TOKEN = "true";
    env.NODE_ENV = "test";

    try {
      const devUser = await seedTestUser(RoleCode.DEVELOPER, "RouteDev123");
      const otherUser = await seedTestUser(RoleCode.PROJECT_MANAGER, "RoutePm123");

      // Log in as otherUser to obtain their sessionId
      const otherLogin = await loginPost(
        new Request(`${ORIGIN}/api/auth/login`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            origin: ORIGIN,
            host: "localhost:3000",
          },
          body: JSON.stringify({ email: otherUser.email, password: otherUser.password }),
        }),
      );
      const otherJson = (await otherLogin.json()) as {
        data: { user: { sessionId: string } };
      };
      const otherSessionId = otherJson.data.user.sessionId;

      // Log in as devUser (overwrites activeCookieJar with devUser's session)
      const devLogin = await loginPost(
        new Request(`${ORIGIN}/api/auth/login`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            origin: ORIGIN,
            host: "localhost:3000",
          },
          body: JSON.stringify({ email: devUser.email, password: devUser.password }),
        }),
      );
      applySetCookie(devLogin);
      const devJson = (await devLogin.json()) as {
        data: { user: { sessionId: string } };
      };
      const devSessionId = devJson.data.user.sessionId;

      // Negative authorization test: devUser cannot revoke otherUser's session
      const forbiddenRevoke = await revokeSessionPost(
        new Request(`${ORIGIN}/api/auth/sessions/${otherSessionId}/revoke`, {
          method: "POST",
          headers: { origin: ORIGIN, host: "localhost:3000" },
        }),
        { params: Promise.resolve({ id: otherSessionId }) },
      );
      expect(forbiddenRevoke.status).toBe(403);

      // Own-session revoke succeeds
      const ownRevoke = await revokeSessionPost(
        new Request(`${ORIGIN}/api/auth/sessions/${devSessionId}/revoke`, {
          method: "POST",
          headers: { origin: ORIGIN, host: "localhost:3000" },
        }),
        { params: Promise.resolve({ id: devSessionId }) },
      );
      expect(ownRevoke.status).toBe(200);
      applySetCookie(ownRevoke);

      // Forgot password neutral response
      const forgotRes = await forgotPasswordPost(
        new Request(`${ORIGIN}/api/auth/forgot-password`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            origin: ORIGIN,
            host: "localhost:3000",
          },
          body: JSON.stringify({ email: devUser.email }),
        }),
      );
      expect(forgotRes.status).toBe(200);
      const forgotJson = (await forgotRes.json()) as {
        data: { submitted: boolean; devResetToken?: string };
      };
      expect(forgotJson.data.submitted).toBe(true);
      expect(forgotJson.data.devResetToken).toBeTruthy();

      // Reset password via endpoint
      const resetRes = await resetPasswordPost(
        new Request(`${ORIGIN}/api/auth/reset-password`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            origin: ORIGIN,
            host: "localhost:3000",
          },
          body: JSON.stringify({
            token: forgotJson.data.devResetToken,
            newPassword: "FinalResetPass99",
          }),
        }),
      );
      expect(resetRes.status).toBe(200);

      // Forgot-password route throttling (email bucket max 5, 6th returns 429 + Retry-After)
      const fpThrottleEmail = `fp-throttle-${randomUUID().slice(0, 8)}@${TEST_DOMAIN}`;
      createdBucketKeys.push(createRateLimitBucketKey("fp_email", fpThrottleEmail));
      for (let i = 0; i < 5; i++) {
        const res = await forgotPasswordPost(
          new Request(`${ORIGIN}/api/auth/forgot-password`, {
            method: "POST",
            headers: {
              "content-type": "application/json",
              origin: ORIGIN,
              host: "localhost:3000",
            },
            body: JSON.stringify({ email: fpThrottleEmail }),
          }),
        );
        expect(res.status).toBe(200);
      }
      const fpLocked = await forgotPasswordPost(
        new Request(`${ORIGIN}/api/auth/forgot-password`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            origin: ORIGIN,
            host: "localhost:3000",
          },
          body: JSON.stringify({ email: fpThrottleEmail }),
        }),
      );
      expect(fpLocked.status).toBe(429);
      expect(fpLocked.headers.get("retry-after")).toBeTruthy();

      // Reset-password route throttling (ip bucket max 10 -> 11th returns 429)
      for (let i = 0; i < 10; i++) {
        const res = await resetPasswordPost(
          new Request(`${ORIGIN}/api/auth/reset-password`, {
            method: "POST",
            headers: {
              "content-type": "application/json",
              origin: ORIGIN,
              host: "localhost:3000",
            },
            body: JSON.stringify({
              token: "non-existent-throttle-token-1234567890",
              newPassword: "FinalResetPass99",
            }),
          }),
        );
        expect([400, 429]).toContain(res.status);
      }
      const rpLocked = await resetPasswordPost(
        new Request(`${ORIGIN}/api/auth/reset-password`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            origin: ORIGIN,
            host: "localhost:3000",
          },
          body: JSON.stringify({
            token: "non-existent-throttle-token-1234567890",
            newPassword: "FinalResetPass99",
          }),
        }),
      );
      expect(rpLocked.status).toBe(429);
      expect(rpLocked.headers.get("retry-after")).toBeTruthy();
    } finally {
      if (originalExpose === undefined) {
        delete env.AUTH_EXPOSE_DEV_RESET_TOKEN;
      } else {
        env.AUTH_EXPOSE_DEV_RESET_TOKEN = originalExpose;
      }
      if (originalNodeEnv === undefined) {
        delete env.NODE_ENV;
      } else {
        env.NODE_ENV = originalNodeEnv;
      }
    }
    },
  );
});
