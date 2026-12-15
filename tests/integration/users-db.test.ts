import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { RoleCode, type PrismaClient } from "@/generated/prisma/client";
import { requireDatabaseUrl } from "@/lib/env";
import { ConflictError, ForbiddenError } from "@/lib/errors";
import { listAuditLogs } from "@/modules/audit/services/audit-query.service";
import {
  listEmployees,
  onboardEmployee,
  updateEmployeeProfile,
  updateEmployeeRoles,
  updateEmployeeStatus,
} from "@/modules/users/services/employee-management.service";
import {
  createRateLimitBucketKey,
  createUserSession,
  hashPassword,
  loginWithPassword,
  resetPasswordWithToken,
  validateSessionToken,
} from "@/server/auth";
import { createPrismaClient } from "@/server/database/prisma-client";
import {
  buildProjectReadScopeWhere,
  buildTaskReadScopeWhere,
} from "@/server/repositories";
import { resolveAuthorizationContext, type AuthorizationContext } from "@/server/security";
import { createServiceContext } from "@/server/services/base-service";

const TEST_DOMAIN = "stage-c-users-db.doptortech.local";

describe("Stage C Employee Management Services, Audit Logs & Scoped Repository Patterns", () => {
  let prisma: PrismaClient;
  const createdUserIds: string[] = [];
  const createdEmployeeIds: string[] = [];
  const createdBucketKeys: string[] = [];

  async function seedActor(roleCode: RoleCode): Promise<{
    userId: string;
    employeeId: string;
    email: string;
    departmentId: string;
    auth: AuthorizationContext;
  }> {
    const suffix = randomUUID().slice(0, 8);
    const email = `actor-${roleCode.toLowerCase()}-${suffix}@${TEST_DOMAIN}`;
    const passwordHash = await hashPassword("ActorPass123!");
    const role = await prisma.role.findUniqueOrThrow({ where: { code: roleCode } });
    const dept = await prisma.department.findFirstOrThrow({ where: { isActive: true } });

    const created = await prisma.user.create({
      data: {
        name: `StageC Actor ${suffix}`,
        email,
        passwordHash,
        isActive: true,
        userRoles: { create: { roleId: role.id } },
        employee: {
          create: {
            departmentId: dept.id,
            designation: "Stage C Tester",
            employmentType: "FULL_TIME",
            joinedAt: new Date(),
            isActive: true,
          },
        },
      },
      include: { employee: true },
    });

    createdUserIds.push(created.id);
    if (created.employee) {
      createdEmployeeIds.push(created.employee.id);
    }

    const session = await createUserSession(prisma, { userId: created.id });
    const authenticatedUser = await validateSessionToken(prisma, session.rawToken);
    if (!authenticatedUser) {
      throw new Error("Expected seeded session to validate cleanly.");
    }
    const auth = await resolveAuthorizationContext(prisma, authenticatedUser);

    return {
      userId: created.id,
      employeeId: created.employee!.id,
      email,
      departmentId: dept.id,
      auth,
    };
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
    if (createdUserIds.length > 0 || createdEmployeeIds.length > 0) {
      const entityIds = [...createdUserIds, ...createdEmployeeIds];
      await prisma.auditLog.deleteMany({
        where: {
          OR: [{ actorId: { in: createdUserIds } }, { entityId: { in: entityIds } }],
        },
      });
      await prisma.passwordResetToken.deleteMany({
        where: { userId: { in: createdUserIds } },
      });
      await prisma.userSession.deleteMany({
        where: { userId: { in: createdUserIds } },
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

  it("onboards employees atomically (initial password & invite reset token), enforces uniqueness, and records safe audit logs", async () => {
    const admin = await seedActor("ADMIN_CEO");
    const nonAdmin = await seedActor("PROJECT_MANAGER");
    const adminCtx = createServiceContext(admin.auth);
    const nonAdminCtx = createServiceContext(nonAdmin.auth);

    const suffix = randomUUID().slice(0, 8);
    const newEmail = `onboarded-${suffix}@${TEST_DOMAIN}`;
    createdBucketKeys.push(
      createRateLimitBucketKey("email", newEmail),
      createRateLimitBucketKey("email_ip", `${newEmail}|127.0.0.1`),
      createRateLimitBucketKey("ip", "127.0.0.1"),
    );

    // Negative check: PROJECT_MANAGER lacks system:manage
    await expect(
      onboardEmployee(prisma, nonAdminCtx, {
        name: "Unauthorized Create",
        email: newEmail,
        departmentId: admin.departmentId,
        designation: "Developer",
        employmentType: "FULL_TIME",
        roleCodes: ["DEVELOPER"],
        credentialMode: "INITIAL_PASSWORD",
        initialPassword: "StrongPassword123",
      }),
    ).rejects.toThrow(ForbiddenError);

    // Valid onboarding with INITIAL_PASSWORD
    const onboarded = await onboardEmployee(prisma, adminCtx, {
      name: "Ayesha Developer",
      email: newEmail,
      departmentId: admin.departmentId,
      designation: "Senior Full Stack Developer",
      employmentType: "FULL_TIME",
      bio: "Stage C backend & UI engineer",
      roleCodes: ["DEVELOPER", "SALES_MEMBER"],
      credentialMode: "INITIAL_PASSWORD",
      initialPassword: "TempPassword123!",
    });
    createdUserIds.push(onboarded.employee.userId);
    createdEmployeeIds.push(onboarded.employee.employeeId);

    expect(onboarded.employee.email).toBe(newEmail);
    expect(onboarded.employee.roles.map((r) => r.code).sort()).toEqual(["DEVELOPER", "SALES_MEMBER"]);
    expect("passwordHash" in (onboarded.employee as unknown as Record<string, unknown>)).toBe(false);

    // Duplicate email rejected cleanly with 409 ConflictError
    await expect(
      onboardEmployee(prisma, adminCtx, {
        name: "Duplicate Email",
        email: newEmail.toUpperCase(),
        departmentId: admin.departmentId,
        designation: "Developer",
        employmentType: "FULL_TIME",
        roleCodes: ["DEVELOPER"],
        credentialMode: "INITIAL_PASSWORD",
        initialPassword: "TempPassword123!",
      }),
    ).rejects.toThrow(ConflictError);

    // Newly onboarded employee can sign in immediately with assigned password
    const loginRes = await loginWithPassword(prisma, {
      email: newEmail,
      password: "TempPassword123!",
      ipAddress: "127.0.0.1",
    });
    expect(loginRes.user.userId).toBe(onboarded.employee.userId);
    expect(loginRes.user.roles.sort()).toEqual(["DEVELOPER", "SALES_MEMBER"]);

    // Onboarding via RESET_TOKEN_INVITE
    const env = process.env as Record<string, string | undefined>;
    const origExpose = env.AUTH_EXPOSE_DEV_RESET_TOKEN;
    const origEnv = env.NODE_ENV;
    env.NODE_ENV = "test";
    env.AUTH_EXPOSE_DEV_RESET_TOKEN = "true";
    try {
      const inviteEmail = `invite-${suffix}@${TEST_DOMAIN}`;
      const invited = await onboardEmployee(prisma, adminCtx, {
        name: "Invited Sales Member",
        email: inviteEmail,
        departmentId: admin.departmentId,
        designation: "Account Executive",
        employmentType: "CONTRACT",
        roleCodes: ["SALES_MEMBER"],
        credentialMode: "RESET_TOKEN_INVITE",
      });
      createdUserIds.push(invited.employee.userId);
      createdEmployeeIds.push(invited.employee.employeeId);
      expect(invited.devInviteResetToken).toBeTruthy();

      await resetPasswordWithToken(prisma, {
        token: invited.devInviteResetToken!,
        newPassword: "ChosenByEmployee99!",
      });
      const invitedLogin = await loginWithPassword(prisma, {
        email: inviteEmail,
        password: "ChosenByEmployee99!",
        ipAddress: "127.0.0.1",
      });
      expect(invitedLogin.user.userId).toBe(invited.employee.userId);
    } finally {
      if (origExpose === undefined) delete env.AUTH_EXPOSE_DEV_RESET_TOKEN;
      else env.AUTH_EXPOSE_DEV_RESET_TOKEN = origExpose;
      if (origEnv === undefined) delete env.NODE_ENV;
      else env.NODE_ENV = origEnv;
    }

    // Audit log check
    const logs = await listAuditLogs(prisma, adminCtx, {
      action: "EMPLOYEE_ONBOARDED",
      page: 1,
      pageSize: 20,
    });
    expect(logs.items.some((entry) => entry.entityId === onboarded.employee.employeeId)).toBe(true);
  }, 15_000);

  it("updates profiles/roles with RBAC_ROLE_CHANGED audit, enforces self/last-admin guards, and revokes sessions on deactivation", async () => {
    const admin = await seedActor("ADMIN_CEO");
    const target = await seedActor("DEVELOPER");
    const dev = await seedActor("DEVELOPER");
    const adminCtx = createServiceContext(admin.auth);
    const devCtx = createServiceContext(dev.auth);

    // Update profile
    const updatedProfile = await updateEmployeeProfile(prisma, adminCtx, target.employeeId, {
      name: "Updated Target Name",
      departmentId: target.departmentId,
      designation: "Lead Developer",
      employmentType: "PART_TIME",
      bio: "Updated bio note",
      reason: "Annual role review",
    });
    expect(updatedProfile.name).toBe("Updated Target Name");
    expect(updatedProfile.employmentType).toBe("PART_TIME");

    // Role change records RBAC_ROLE_CHANGED
    const roleUpdate = await updateEmployeeRoles(prisma, adminCtx, target.employeeId, {
      roleCodes: ["PROJECT_MANAGER"],
      reason: "Promoted to PM",
    });
    expect(roleUpdate.previousRoles).toEqual(["DEVELOPER"]);
    expect(roleUpdate.newRoles).toEqual(["PROJECT_MANAGER"]);

    const roleAudit = await listAuditLogs(prisma, adminCtx, {
      action: "RBAC_ROLE_CHANGED",
      page: 1,
      pageSize: 10,
    });
    expect(roleAudit.items.some((row) => row.entityId === target.userId)).toBe(true);

    // Non-admin cannot read audit logs or list employees
    await expect(listAuditLogs(prisma, devCtx, {})).rejects.toThrow(ForbiddenError);
    await expect(listEmployees(prisma, devCtx, {})).rejects.toThrow(ForbiddenError);

    // Self-deactivation & self ADMIN_CEO removal rejected
    await expect(
      updateEmployeeStatus(prisma, adminCtx, admin.employeeId, { isActive: false }),
    ).rejects.toThrow(ConflictError);
    await expect(
      updateEmployeeRoles(prisma, adminCtx, admin.employeeId, { roleCodes: ["DEVELOPER"] }),
    ).rejects.toThrow(ConflictError);

    // Create active session for target, then deactivate target -> session immediately invalidated
    const targetSession = await createUserSession(prisma, { userId: target.userId });
    await expect(validateSessionToken(prisma, targetSession.rawToken)).resolves.not.toBeNull();

    const deactivation = await updateEmployeeStatus(prisma, adminCtx, target.employeeId, {
      isActive: false,
      reason: "Offboarded",
    });
    expect(deactivation.newIsActive).toBe(false);
    expect(deactivation.revokedSessionsCount).toBeGreaterThanOrEqual(1);
    await expect(validateSessionToken(prisma, targetSession.rawToken)).resolves.toBeNull();

    // Reactivation restores account eligibility
    const reactivation = await updateEmployeeStatus(prisma, adminCtx, target.employeeId, {
      isActive: true,
      reason: "Rehired",
    });
    expect(reactivation.newIsActive).toBe(true);
  });

  it("produces permission-driven PostgreSQL read scope filters in domain-repository-patterns", async () => {
    const salesMember = await seedActor("SALES_MEMBER");
    const developer = await seedActor("DEVELOPER");

    // Sales Members hold `projects:read_all`, so scope is unrestricted (`{}`)
    expect(buildProjectReadScopeWhere(salesMember.auth)).toEqual({});
    expect(buildTaskReadScopeWhere(salesMember.auth)).toEqual({});

    // Developers do not hold `projects:read_all`, so scope filters to active `endedAt: null` assignments
    expect(buildProjectReadScopeWhere(developer.auth)).toEqual({
      assignments: {
        some: {
          employeeId: developer.employeeId,
          endedAt: null,
        },
      },
    });
  });
});
