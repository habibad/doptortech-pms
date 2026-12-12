import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { RoleCode, type PrismaClient } from "@/generated/prisma/client";
import { requireDatabaseUrl } from "@/lib/env";
import { BadRequestError, ConflictError, ForbiddenError, TooManyRequestsError, UnauthorizedError, ValidationError } from "@/lib/errors";
import {
  assertLoginNotRateLimited,
  changeUserPassword,
  cleanupExpiredAuthRecords,
  clearLoginRateLimitOnSuccess,
  createRateLimitBucketKey,
  createUserSession,
  hashPassword,
  loginWithPassword,
  provisionInitialAdmin,
  recordFailedLoginAttempt,
  requestPasswordReset,
  resetPasswordWithToken,
  revokeSessionById,
  revokeSessionByToken,
  validateSessionToken,
} from "@/server/auth";
import * as passwordUtils from "@/server/auth/password";
import { createPrismaClient } from "@/server/database/prisma-client";

const TEST_DOMAIN = "auth-stage-a-test.doptortech.local";

describe("Stage A PostgreSQL Authentication, Session, Reset & Rate-Limit Security", () => {
  let prisma: PrismaClient;
  const createdUserIds: string[] = [];
  const createdBucketKeys: string[] = [];

  async function createTestUser(options: {
    roleCode?: RoleCode;
    password?: string;
    isActive?: boolean;
    employeeActive?: boolean;
  } = {}) {
    const suffix = randomUUID().slice(0, 8);
    const email = `user-${suffix}@${TEST_DOMAIN}`;
    const password = options.password ?? "ValidPass123";
    const passwordHash = await hashPassword(password);

    const role = await prisma.role.findUniqueOrThrow({
      where: { code: options.roleCode ?? RoleCode.DEVELOPER },
    });
    const dept = await prisma.department.findFirstOrThrow({
      where: { isActive: true },
    });

    const user = await prisma.user.create({
      data: {
        name: `Test User ${suffix}`,
        email,
        passwordHash,
        isActive: options.isActive ?? true,
        userRoles: {
          create: { roleId: role.id },
        },
        employee: {
          create: {
            departmentId: dept.id,
            designation: "QA Security Engineer",
            joinedAt: new Date(),
            isActive: options.employeeActive ?? true,
          },
        },
      },
      include: { employee: true },
    });

    createdUserIds.push(user.id);
    return { user, email, password };
  }

  function trackIp(email: string, ipAddress: string) {
    createdBucketKeys.push(createRateLimitBucketKey("ip", ipAddress));
    createdBucketKeys.push(createRateLimitBucketKey("email_ip", `${email.toLowerCase()}|${ipAddress}`));
    createdBucketKeys.push(createRateLimitBucketKey("email", email.toLowerCase()));
  }

  beforeAll(() => {
    prisma = createPrismaClient(requireDatabaseUrl());
  });

  afterAll(async () => {
    if (createdBucketKeys.length > 0) {
      await prisma.authRateLimit.deleteMany({
        where: { bucketKey: { in: createdBucketKeys } },
      });
    }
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

  it("prevents duplicate or concurrent initial ADMIN_CEO provisioning", async () => {
    const existingCount = await prisma.userRole.count({
      where: { role: { code: RoleCode.ADMIN_CEO }, user: { isActive: true } },
    });

    if (existingCount === 0) {
      const email1 = `ceo1-${randomUUID().slice(0, 6)}@${TEST_DOMAIN}`;
      const email2 = `ceo2-${randomUUID().slice(0, 6)}@${TEST_DOMAIN}`;

      const [r1, r2] = await Promise.allSettled([
        provisionInitialAdmin(prisma, {
          name: "Initial CEO One",
          email: email1,
          password: "CeoSecurePass123",
        }),
        provisionInitialAdmin(prisma, {
          name: "Initial CEO Two",
          email: email2,
          password: "CeoSecurePass123",
        }),
      ]);

      const fulfilled = [r1, r2].filter((r) => r.status === "fulfilled");
      const rejected = [r1, r2].filter((r) => r.status === "rejected");

      expect(fulfilled).toHaveLength(1);
      expect(rejected).toHaveLength(1);

      if (fulfilled[0]?.status === "fulfilled") {
        createdUserIds.push(fulfilled[0].value.userId);
      }
      if (rejected[0]?.status === "rejected") {
        expect(rejected[0].reason).toBeInstanceOf(ConflictError);
      }
    } else {
      await expect(
        provisionInitialAdmin(prisma, {
          name: "Duplicate CEO",
          email: `dup-ceo-${randomUUID().slice(0, 6)}@${TEST_DOMAIN}`,
          password: "CeoSecurePass123",
        }),
      ).rejects.toThrow(ConflictError);
    }
  });

  it(
    "creates hashed DB session on login, enforces expiration/revocation/active status, and tracks activity throttle",
    { timeout: 20_000 },
    async () => {
    const { user, email, password } = await createTestUser({ roleCode: RoleCode.PROJECT_MANAGER });
    const ipAddress = `198.51.100.${Math.floor(Math.random() * 200) + 1}`;
    trackIp(email, ipAddress);

    // Wrong password rejected with generic message
    await expect(
      loginWithPassword(prisma, { email, password: "WrongPassword9", ipAddress }),
    ).rejects.toThrow(new UnauthorizedError("Invalid email or password."));

    // Nonexistent user rejected identically
    await expect(
      loginWithPassword(prisma, {
        email: `missing-${randomUUID().slice(0, 6)}@${TEST_DOMAIN}`,
        password: "WrongPassword9",
        ipAddress,
      }),
    ).rejects.toThrow(new UnauthorizedError("Invalid email or password."));

    // Valid login
    const loginResult = await loginWithPassword(prisma, {
      email,
      password,
      ipAddress,
      userAgent: "Vitest-Agent",
    });

    expect(loginResult.user.email).toBe(email);
    expect(loginResult.user.roles).toContain(RoleCode.PROJECT_MANAGER);
    expect("passwordHash" in loginResult.user).toBe(false);

    // Raw token is not stored in database
    const storedSession = await prisma.userSession.findUniqueOrThrow({
      where: { id: loginResult.user.sessionId },
    });
    expect(storedSession.tokenHash).not.toBe(loginResult.rawToken);
    expect(storedSession.tokenHash).toMatch(/^[a-f0-9]{64}$/);
    expect(storedSession.revokedAt).toBeNull();

    // Valid session resolves
    const validated = await validateSessionToken(prisma, loginResult.rawToken);
    expect(validated?.userId).toBe(user.id);

    // Throttle prevents redundant lastActiveAt writes inside 5m window, updates past throttle
    const t0 = storedSession.lastActiveAt!;
    await validateSessionToken(prisma, loginResult.rawToken, {
      now: new Date(t0.getTime() + 60_000),
      activityThrottleMs: 300_000,
    });
    const afterWithinWindow = await prisma.userSession.findUniqueOrThrow({
      where: { id: storedSession.id },
    });
    expect(afterWithinWindow.lastActiveAt?.getTime()).toBe(t0.getTime());

    const afterThrottleTime = new Date(t0.getTime() + 360_000);
    await validateSessionToken(prisma, loginResult.rawToken, {
      now: afterThrottleTime,
      activityThrottleMs: 300_000,
    });
    const afterExceededWindow = await prisma.userSession.findUniqueOrThrow({
      where: { id: storedSession.id },
    });
    expect(afterExceededWindow.lastActiveAt?.getTime()).toBe(afterThrottleTime.getTime());

    // Expired session rejected
    const pastCheck = new Date(loginResult.expiresAt.getTime() + 1000);
    await expect(validateSessionToken(prisma, loginResult.rawToken, { now: pastCheck })).resolves.toBeNull();

    // Disabled account rejected
    await prisma.user.update({ where: { id: user.id }, data: { isActive: false } });
    await expect(validateSessionToken(prisma, loginResult.rawToken)).resolves.toBeNull();
    await prisma.user.update({ where: { id: user.id }, data: { isActive: true } });

    // Logout sets revokedAt and preserves DB history
    const logoutResult = await revokeSessionByToken(prisma, loginResult.rawToken, { ipAddress });
    expect(logoutResult.revoked).toBe(true);
    const revokedRow = await prisma.userSession.findUniqueOrThrow({
      where: { id: storedSession.id },
    });
    expect(revokedRow.revokedAt).not.toBeNull();
    expect(revokedRow.revocationReason).toBe("USER_LOGOUT");
    await expect(validateSessionToken(prisma, loginResult.rawToken)).resolves.toBeNull();
    },
  );

  it(
    "revokes all sessions on password change and rejects cross-user vs authorizes admin session revocation",
    { timeout: 20_000 },
    async () => {
    const devA = await createTestUser({ roleCode: RoleCode.DEVELOPER, password: "DevPass123" });
    const devB = await createTestUser({ roleCode: RoleCode.SALES_MEMBER, password: "SalesPass123" });
    const admin = await createTestUser({ roleCode: RoleCode.ADMIN_CEO, password: "AdminPass123" });

    const sessionA1 = await createUserSession(prisma, { userId: devA.user.id });
    const sessionA2 = await createUserSession(prisma, { userId: devA.user.id });
    const sessionB = await createUserSession(prisma, { userId: devB.user.id });
    const sessionAdmin = await createUserSession(prisma, { userId: admin.user.id });

    const actorB = (await validateSessionToken(prisma, sessionB.rawToken))!;
    const actorAdmin = (await validateSessionToken(prisma, sessionAdmin.rawToken))!;
    const actorA = (await validateSessionToken(prisma, sessionA1.rawToken))!;

    // Negative check: Dev B cannot revoke Dev A's session
    await expect(
      revokeSessionById(prisma, { sessionId: sessionA2.sessionId, actor: actorB }),
    ).rejects.toThrow(ForbiddenError);

    // Self-revocation succeeds
    const selfRevoke = await revokeSessionById(prisma, {
      sessionId: sessionA2.sessionId,
      actor: actorA,
    });
    expect(selfRevoke.alreadyRevoked).toBe(false);
    await expect(validateSessionToken(prisma, sessionA2.rawToken)).resolves.toBeNull();

    // Admin revokes Dev B's session
    await revokeSessionById(prisma, {
      sessionId: sessionB.sessionId,
      actor: actorAdmin,
    });
    await expect(validateSessionToken(prisma, sessionB.rawToken)).resolves.toBeNull();

    // Password change revokes Dev A's remaining active session
    await changeUserPassword(prisma, {
      userId: devA.user.id,
      currentPassword: "DevPass123",
      newPassword: "NewDevPass456",
    });
    await expect(validateSessionToken(prisma, sessionA1.rawToken)).resolves.toBeNull();

    const oldRow = await prisma.userSession.findUniqueOrThrow({
      where: { id: sessionA1.sessionId },
    });
    expect(oldRow.revocationReason).toBe("PASSWORD_CHANGED");
    },
  );

  it(
    "handles password reset atomically under concurrent requests, rejecting reuse and expiration",
    { timeout: 20_000 },
    async () => {
    const env = process.env as Record<string, string | undefined>;
    const originalExpose = env.AUTH_EXPOSE_DEV_RESET_TOKEN;
    const originalNodeEnv = env.NODE_ENV;
    env.AUTH_EXPOSE_DEV_RESET_TOKEN = "true";
    env.NODE_ENV = "test";

    try {
      const { user, email } = await createTestUser({ password: "InitialReset123" });
      const activeSession = await createUserSession(prisma, { userId: user.id });

      // Non-existing account still returns identical neutral shape
      const missingRes = await requestPasswordReset(prisma, {
        email: `ghost-${randomUUID().slice(0, 6)}@${TEST_DOMAIN}`,
      });
      expect(missingRes.submitted).toBe(true);
      expect(missingRes.devResetToken).toBeUndefined();

      // Existing account generates dev token when enabled in non-prod
      const resetReq = await requestPasswordReset(prisma, { email });
      expect(resetReq.submitted).toBe(true);
      expect(resetReq.devResetToken).toBeTruthy();
      const rawResetToken = resetReq.devResetToken!;

      // Concurrent reset attempts using exact same token: ONLY 1 may succeed
      const [attempt1, attempt2] = await Promise.allSettled([
        resetPasswordWithToken(prisma, { token: rawResetToken, newPassword: "ResetDone123" }),
        resetPasswordWithToken(prisma, { token: rawResetToken, newPassword: "ResetRace456" }),
      ]);

      const successes = [attempt1, attempt2].filter((r) => r.status === "fulfilled");
      const failures = [attempt1, attempt2].filter((r) => r.status === "rejected");

      expect(successes).toHaveLength(1);
      expect(failures).toHaveLength(1);
      if (failures[0]?.status === "rejected") {
        expect(failures[0].reason).toBeInstanceOf(BadRequestError);
      }

      // Active session revoked after reset
      await expect(validateSessionToken(prisma, activeSession.rawToken)).resolves.toBeNull();

      // Subsequent reuse fails
      await expect(
        resetPasswordWithToken(prisma, { token: rawResetToken, newPassword: "AgainFail123" }),
      ).rejects.toThrow(BadRequestError);

      // Expired reset token rejected
      const expiredReq = await requestPasswordReset(prisma, { email });
      const expiredToken = expiredReq.devResetToken!;
      const futureNow = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000);
      await expect(
        resetPasswordWithToken(prisma, {
          token: expiredToken,
          newPassword: "ExpiredAttempt123",
          now: futureNow,
        }),
      ).rejects.toThrow(BadRequestError);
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

  it("enforces atomic DB rate limits across email+IP and independent IP buckets including concurrency", async () => {
    const email = `ratelimit-${randomUUID().slice(0, 8)}@${TEST_DOMAIN}`;
    const otherEmail = `other-${randomUUID().slice(0, 8)}@${TEST_DOMAIN}`;
    const ip = `203.0.113.${Math.floor(Math.random() * 200) + 1}`;
    trackIp(email, ip);
    trackIp(otherEmail, ip);

    const t0 = new Date();
    const policy = {
      maxAttempts: 3,
      ipMaxAttempts: 5,
      windowSeconds: 300,
      lockoutSeconds: 300,
    };

    // 3 simultaneous failed attempts hit exact attemptCount=3 atomically and trigger email_ip lock
    await Promise.all([
      recordFailedLoginAttempt(prisma, { email, ipAddress: ip, now: t0, policy }),
      recordFailedLoginAttempt(prisma, { email, ipAddress: ip, now: t0, policy }),
      recordFailedLoginAttempt(prisma, { email, ipAddress: ip, now: t0, policy }),
    ]);

    await expect(
      assertLoginNotRateLimited(prisma, { email, ipAddress: ip, now: t0, policy }),
    ).rejects.toThrow(TooManyRequestsError);

    // Other email on same IP not yet locked (only 3 attempts on IP bucket < ipMaxAttempts 5)
    await expect(
      assertLoginNotRateLimited(prisma, { email: otherEmail, ipAddress: ip, now: t0, policy }),
    ).resolves.toBeUndefined();

    // Two more failures on otherEmail hit independent IP threshold (5)
    await recordFailedLoginAttempt(prisma, { email: otherEmail, ipAddress: ip, now: t0, policy });
    await recordFailedLoginAttempt(prisma, { email: otherEmail, ipAddress: ip, now: t0, policy });

    await expect(
      assertLoginNotRateLimited(prisma, { email: otherEmail, ipAddress: ip, now: t0, policy }),
    ).rejects.toThrow(TooManyRequestsError);

    // After lockout expires, attempts are allowed again and success clears state
    const afterLockout = new Date(t0.getTime() + 301_000);
    await expect(
      assertLoginNotRateLimited(prisma, { email, ipAddress: ip, now: afterLockout, policy }),
    ).resolves.toBeUndefined();

    await clearLoginRateLimitOnSuccess(prisma, { email, ipAddress: ip, now: afterLockout });
  });

  it("enforces standalone email rate-limit bucket across distributed IP addresses", async () => {
    const email = `distributed-${randomUUID().slice(0, 8)}@${TEST_DOMAIN}`;
    const t0 = new Date();
    const policy = {
      maxAttempts: 5,
      ipMaxAttempts: 15,
      emailMaxAttempts: 4,
      windowSeconds: 300,
      lockoutSeconds: 300,
    };

    for (let idx = 1; idx <= 4; idx++) {
      const ip = `198.51.100.${idx}`;
      trackIp(email, ip);
      await recordFailedLoginAttempt(prisma, { email, ipAddress: ip, now: t0, policy });
    }

    const freshIp = "198.51.100.250";
    trackIp(email, freshIp);
    await expect(
      assertLoginNotRateLimited(prisma, { email, ipAddress: freshIp, now: t0, policy }),
    ).rejects.toThrow(TooManyRequestsError);
  });

  it("rejects invalid reset tokens BEFORE invoking Argon2id and blocks reset for disabled employees", async () => {
    const { user, email } = await createTestUser({ employeeActive: true });
    const env = process.env as Record<string, string | undefined>;
    const originalExpose = env.AUTH_EXPOSE_DEV_RESET_TOKEN;
    const originalNodeEnv = env.NODE_ENV;
    env.NODE_ENV = "test";
    env.AUTH_EXPOSE_DEV_RESET_TOKEN = "true";

    const hashSpy = vi.spyOn(passwordUtils, "hashPassword");
    try {
      await expect(
        resetPasswordWithToken(prisma, {
          token: "definitely-invalid-reset-token-1234567890",
          newPassword: "NewStrongPassword99",
        }),
      ).rejects.toThrow(BadRequestError);

      // Argon2id MUST NOT be triggered on non-existent tokens
      expect(hashSpy).not.toHaveBeenCalled();

      // Request valid reset token, then deactivate employee -> reset must fail
      const resetReq = await requestPasswordReset(prisma, { email });
      const rawToken = resetReq.devResetToken!;
      await prisma.employee.update({
        where: { userId: user.id },
        data: { isActive: false },
      });

      await expect(
        resetPasswordWithToken(prisma, {
          token: rawToken,
          newPassword: "DisabledEmpPassword99",
        }),
      ).rejects.toThrow(BadRequestError);
    } finally {
      hashSpy.mockRestore();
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
  });

  it("rate limits repeated wrong current-password attempts in changeUserPassword and validates provisionInitialAdmin inputs", async () => {
    const { user, password } = await createTestUser();
    createdBucketKeys.push(createRateLimitBucketKey("cp_user", user.id));

    for (let i = 0; i < 4; i++) {
      await expect(
        changeUserPassword(prisma, {
          userId: user.id,
          currentPassword: "WrongCurrentPass1",
          newPassword: "UpdatedStrongPass99",
        }),
      ).rejects.toThrow(UnauthorizedError);
    }

    // 5th wrong attempt triggers TooManyRequestsError lockout
    await expect(
      changeUserPassword(prisma, {
        userId: user.id,
        currentPassword: "WrongCurrentPass1",
        newPassword: "UpdatedStrongPass99",
      }),
    ).rejects.toThrow(TooManyRequestsError);

    // Even valid currentPassword is blocked while cp_user bucket is locked
    await expect(
      changeUserPassword(prisma, {
        userId: user.id,
        currentPassword: password,
        newPassword: "UpdatedStrongPass99",
      }),
    ).rejects.toThrow(TooManyRequestsError);

    // provisionInitialAdmin rejects weak/invalid input internally
    await expect(
      provisionInitialAdmin(prisma, {
        email: "not-an-email",
        password: "weak",
        name: "A",
      }),
    ).rejects.toThrow(ValidationError);

    // cleanupExpiredAuthRecords removes expired unlocked buckets while leaving active ones intact
    const expiredKey = createRateLimitBucketKey("ip", `cleanup-expired-${randomUUID()}`);
    createdBucketKeys.push(expiredKey);
    await prisma.authRateLimit.create({
      data: {
        bucketKey: expiredKey,
        attemptCount: 2,
        windowStartedAt: new Date(Date.now() - 86_400_000),
        lockedUntil: null,
      },
    });
    const cleanupResult = await cleanupExpiredAuthRecords(prisma);
    expect(cleanupResult.deletedRateLimits).toBeGreaterThanOrEqual(1);
    await expect(
      prisma.authRateLimit.findUnique({ where: { bucketKey: expiredKey } }),
    ).resolves.toBeNull();
  });
});
