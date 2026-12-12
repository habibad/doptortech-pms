import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { RoleCode, type PrismaClient } from "@/generated/prisma/client";
import { requireDatabaseUrl } from "@/lib/env";
import { createUserSession, hashPassword } from "@/server/auth";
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
import { POST as loginPost } from "@/app/api/auth/login/route";
import { GET as sessionGet } from "@/app/api/auth/session/route";
import { POST as revokeSessionPost } from "@/app/api/auth/sessions/[id]/revoke/route";

const TEST_DOMAIN = "rbac-routes-test.doptortech.local";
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

describe("Stage B RBAC API Route Enforcement", () => {
  let prisma: PrismaClient;
  const createdUserIds: string[] = [];

  async function seedUser(roleCode?: RoleCode, password = "RbacRoutePass123") {
    const suffix = randomUUID().slice(0, 8);
    const email = `rbac-route-${suffix}@${TEST_DOMAIN}`;
    const passwordHash = await hashPassword(password);
    const dept = await prisma.department.findFirstOrThrow({ where: { isActive: true } });
    const role = roleCode
      ? await prisma.role.findUniqueOrThrow({ where: { code: roleCode } })
      : null;

    const user = await prisma.user.create({
      data: {
        name: `Route RBAC ${suffix}`,
        email,
        passwordHash,
        isActive: true,
        ...(role ? { userRoles: { create: { roleId: role.id } } } : {}),
        employee: {
          create: {
            departmentId: dept.id,
            designation: roleCode ?? "NoRole",
            joinedAt: new Date(),
            isActive: true,
          },
        },
      },
    });
    createdUserIds.push(user.id);
    return { user, email, password };
  }

  beforeAll(() => {
    prisma = createPrismaClient(requireDatabaseUrl());
  });

  beforeEach(() => {
    activeCookieJar = {};
  });

  afterAll(async () => {
    if (createdUserIds.length > 0) {
      await prisma.auditLog.deleteMany({
        where: {
          OR: [{ actorId: { in: createdUserIds } }, { entityId: { in: createdUserIds } }],
        },
      });
      await prisma.userSession.deleteMany({ where: { userId: { in: createdUserIds } } });
      await prisma.employee.deleteMany({ where: { userId: { in: createdUserIds } } });
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
    }
    await prisma.$disconnect();
  });

  it("blocks unauthenticated requests (401), forged client roles (403), and zero-role users", async () => {
    // Unauthenticated change-password and revoke return 401
    const unauthChange = await changePasswordPost(
      new Request(`${ORIGIN}/api/auth/change-password`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: ORIGIN, host: "localhost:3000" },
        body: JSON.stringify({
          currentPassword: "RbacRoutePass123",
          newPassword: "NewPassword456",
        }),
      }),
    );
    expect(unauthChange.status).toBe(401);

    const randomSessionId = randomUUID();
    const unauthRevoke = await revokeSessionPost(
      new Request(`${ORIGIN}/api/auth/sessions/${randomSessionId}/revoke`, {
        method: "POST",
        headers: { origin: ORIGIN, host: "localhost:3000" },
      }),
      { params: Promise.resolve({ id: randomSessionId }) },
    );
    expect(unauthRevoke.status).toBe(401);

    // Zero-role account fails closed on login and session endpoints
    const zeroRole = await seedUser(undefined);
    const zeroLogin = await loginPost(
      new Request(`${ORIGIN}/api/auth/login`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: ORIGIN, host: "localhost:3000" },
        body: JSON.stringify({ email: zeroRole.email, password: zeroRole.password }),
      }),
    );
    expect(zeroLogin.status).toBe(403);

    const zeroSession = await createUserSession(prisma, { userId: zeroRole.user.id });
    activeCookieJar.doptortech_session = zeroSession.rawToken;
    const zeroSessionGet = await sessionGet();
    expect(zeroSessionGet.status).toBe(403);
  }, 20_000);

  it("rejects cross-user session revocation despite spoofed client role headers and leaves DB untouched", async () => {
    const assigner = await seedUser(RoleCode.PROJECT_ASSIGNER);
    const dev = await seedUser(RoleCode.DEVELOPER);
    const admin = await seedUser(RoleCode.ADMIN_CEO);

    const devSession = await createUserSession(prisma, { userId: dev.user.id });

    // Log in as PROJECT_ASSIGNER
    const assignerLogin = await loginPost(
      new Request(`${ORIGIN}/api/auth/login`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: ORIGIN, host: "localhost:3000" },
        body: JSON.stringify({ email: assigner.email, password: assigner.password }),
      }),
    );
    expect(assignerLogin.status).toBe(200);
    applySetCookie(assignerLogin);

    // Session endpoint returns live DB roles + permissions
    const sessionRes = await sessionGet();
    const sessionJson = (await sessionRes.json()) as {
      data: { user: { roles: RoleCode[]; permissions: string[] } };
    };
    expect(sessionJson.data.user.roles).toEqual([RoleCode.PROJECT_ASSIGNER]);
    expect(sessionJson.data.user.permissions).toContain("projects:launch");
    expect(sessionJson.data.user.permissions).not.toContain("system:manage");

    // Attempt cross-user revoke while spoofing client role headers and preview cookies -> 403
    activeCookieJar.doptortech_pms_preview_role = "ADMIN_CEO";
    const spoofedRevoke = await revokeSessionPost(
      new Request(`${ORIGIN}/api/auth/sessions/${devSession.sessionId}/revoke`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: ORIGIN,
          host: "localhost:3000",
          "x-role": "ADMIN_CEO",
          "x-preview-role": "ADMIN_CEO",
        },
        body: JSON.stringify({ role: "ADMIN_CEO", userId: admin.user.id }),
      }),
      { params: Promise.resolve({ id: devSession.sessionId }) },
    );
    expect(spoofedRevoke.status).toBe(403);

    // Verify DB target session remained active & unrevoked
    const targetAfterDenied = await prisma.userSession.findUniqueOrThrow({
      where: { id: devSession.sessionId },
    });
    expect(targetAfterDenied.revokedAt).toBeNull();

    // Verify RBAC_ACCESS_DENIED audit log created
    const auditDenial = await prisma.auditLog.findFirst({
      where: {
        actorId: assigner.user.id,
        action: "RBAC_ACCESS_DENIED",
        entityId: devSession.sessionId,
      },
    });
    expect(auditDenial).not.toBeNull();

    // Real ADMIN_CEO with PostgreSQL `system:manage` succeeds (200)
    const adminLogin = await loginPost(
      new Request(`${ORIGIN}/api/auth/login`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: ORIGIN, host: "localhost:3000" },
        body: JSON.stringify({ email: admin.email, password: admin.password }),
      }),
    );
    applySetCookie(adminLogin);

    const adminRevoke = await revokeSessionPost(
      new Request(`${ORIGIN}/api/auth/sessions/${devSession.sessionId}/revoke`, {
        method: "POST",
        headers: { origin: ORIGIN, host: "localhost:3000" },
      }),
      { params: Promise.resolve({ id: devSession.sessionId }) },
    );
    expect(adminRevoke.status).toBe(200);

    const targetAfterAdmin = await prisma.userSession.findUniqueOrThrow({
      where: { id: devSession.sessionId },
    });
    expect(targetAfterAdmin.revokedAt).not.toBeNull();
  }, 20_000);
});
