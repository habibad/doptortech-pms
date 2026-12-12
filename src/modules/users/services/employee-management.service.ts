import "server-only";
import type { PrismaClient, RoleCode } from "@/generated/prisma/client";
import { getAuthEnv } from "@/lib/env.server";
import { BadRequestError, ConflictError, NotFoundError } from "@/lib/errors";
import { idSchema, parseOrThrow } from "@/lib/validations";
import {
  generateOpaqueToken,
  hashPassword,
  normalizeEmail,
  revokeAllUserSessions,
  writeSecurityAuditLog,
} from "@/server/auth";
import {
  countActiveAdminUsers,
  findActiveDepartmentById,
  findCanonicalRolesByCodes,
  findEmployeeDetailById,
  findPaginatedEmployees,
  findSafeUserByEmail,
  isPrismaUniqueViolation,
  listActiveDepartments,
  listCanonicalRolesWithPermissions,
  replaceUserRoles,
  type DbClientLike,
  type EmployeeDirectoryRecord,
  type PaginatedResult,
} from "@/server/repositories";
import { PERMISSION_CODES } from "@/server/security";
import {
  enforceServicePermission,
  runInTransaction,
  type ServiceContext,
} from "@/server/services/base-service";
import type {
  CanonicalRoleOptionDto,
  EmployeeDirectoryItemDto,
  EmployeeManagementMetadataDto,
  OnboardEmployeeResultDto,
  UpdateEmployeeRolesResultDto,
  UpdateEmployeeStatusResultDto,
} from "../types/user-management.types";
import {
  EMPLOYMENT_TYPES,
  employeeListQuerySchema,
  onboardEmployeeSchema,
  updateEmployeeProfileSchema,
  updateEmployeeRolesSchema,
  updateEmployeeStatusSchema,
  type EmployeeListQueryInput,
  type OnboardEmployeeInput,
  type UpdateEmployeeProfileInput,
  type UpdateEmployeeRolesInput,
  type UpdateEmployeeStatusInput,
} from "../validators/user-management.validators";

const UNLOGINABLE_INVITE_SENTINEL = "LOCKED_INVITE_RESET_REQUIRED";

function toEmployeeDto(record: EmployeeDirectoryRecord): EmployeeDirectoryItemDto {
  return {
    employeeId: record.id,
    userId: record.user.id,
    name: record.user.name,
    email: record.user.email,
    designation: record.designation,
    employmentType: record.employmentType,
    bio: record.bio,
    joinedAt: record.joinedAt.toISOString(),
    isActive: record.isActive && record.user.isActive,
    userIsActive: record.user.isActive,
    employeeIsActive: record.isActive,
    lastLoginAt: record.user.lastLoginAt ? record.user.lastLoginAt.toISOString() : null,
    createdAt: record.createdAt.toISOString(),
    activeSessionsCount: record.user.sessions.length,
    department: {
      id: record.department.id,
      name: record.department.name,
    },
    roles: record.user.userRoles.map((assignment) => ({
      id: assignment.role.id,
      code: assignment.role.code,
      name: assignment.role.name,
      assignedAt: assignment.assignedAt.toISOString(),
    })),
  };
}

/**
 * Returns canonical roles, active departments, and employment types for onboarding & editing dialogs.
 */
export async function getUserManagementMetadata(
  db: DbClientLike,
  ctx: ServiceContext,
): Promise<EmployeeManagementMetadataDto> {
  await enforceServicePermission(db, ctx, PERMISSION_CODES.SYSTEM_MANAGE, {
    entityType: "SYSTEM",
    operation: "read_user_management_metadata",
  });

  const [roles, departments] = await Promise.all([
    listCanonicalRolesWithPermissions(db),
    listActiveDepartments(db),
  ]);

  const roleDtos: CanonicalRoleOptionDto[] = roles.map((role) => ({
    id: role.id,
    code: role.code,
    name: role.name,
    description: role.description,
    permissions: role.rolePermissions.map((rp) => ({
      id: rp.permission.id,
      code: rp.permission.code,
      module: rp.permission.module,
      action: rp.permission.action,
    })),
  }));

  return {
    roles: roleDtos,
    departments,
    employmentTypes: EMPLOYMENT_TYPES,
  };
}

/**
 * Lists paginated agency employees and their role assignments using safe projections.
 */
export async function listEmployees(
  db: DbClientLike,
  ctx: ServiceContext,
  rawQuery: Partial<EmployeeListQueryInput> = {},
): Promise<PaginatedResult<EmployeeDirectoryItemDto>> {
  await enforceServicePermission(db, ctx, PERMISSION_CODES.SYSTEM_MANAGE, {
    entityType: "EMPLOYEE",
    operation: "list_employees",
  });

  const query = parseOrThrow(employeeListQuerySchema, rawQuery);
  const result = await findPaginatedEmployees(db, {
    search: query.search,
    roleCode: query.role,
    departmentId: query.departmentId,
    isActive: query.status === "all" ? undefined : query.status === "active",
    page: query.page,
    pageSize: query.pageSize,
  });

  return {
    items: result.items.map(toEmployeeDto),
    pagination: result.pagination,
  };
}

/**
 * Fetches detailed safe metadata for a single employee by Employee ID.
 */
export async function getEmployeeById(
  db: DbClientLike,
  ctx: ServiceContext,
  rawEmployeeId: string,
): Promise<EmployeeDirectoryItemDto> {
  const employeeId = parseOrThrow(idSchema, rawEmployeeId);

  await enforceServicePermission(db, ctx, PERMISSION_CODES.SYSTEM_MANAGE, {
    entityType: "EMPLOYEE",
    entityId: employeeId,
    operation: "read_employee_detail",
  });

  const employee = await findEmployeeDetailById(db, employeeId);
  if (!employee) {
    throw new NotFoundError("Employee record not found.");
  }

  return toEmployeeDto(employee);
}

/**
 * Onboards a new internal agency employee atomically (User + Employee + UserRole + optional ResetInvite + AuditLog).
 * Enforces `system:manage` permission and canonical role boundaries.
 */
export async function onboardEmployee(
  db: PrismaClient | DbClientLike,
  ctx: ServiceContext,
  rawInput: OnboardEmployeeInput,
): Promise<OnboardEmployeeResultDto> {
  await enforceServicePermission(db, ctx, PERMISSION_CODES.SYSTEM_MANAGE, {
    entityType: "EMPLOYEE",
    operation: "onboard_employee",
  });

  const input = parseOrThrow(onboardEmployeeSchema, rawInput);
  const normalizedEmail = normalizeEmail(input.email);

  const [existingUser, department, roles] = await Promise.all([
    findSafeUserByEmail(db, normalizedEmail),
    findActiveDepartmentById(db, input.departmentId),
    findCanonicalRolesByCodes(db, input.roleCodes),
  ]);

  if (existingUser) {
    throw new ConflictError("An account with this email address already exists.");
  }

  if (!department) {
    throw new BadRequestError("Selected department does not exist or is inactive.");
  }

  if (roles.length !== input.roleCodes.length) {
    throw new BadRequestError("One or more specified roles could not be resolved.");
  }

  // Compute cryptographic password hash or reset invite token OUTSIDE the transaction lock.
  let passwordHash = UNLOGINABLE_INVITE_SENTINEL;
  let inviteTokenData:
    | { rawToken: string; tokenHash: string; expiresAt: Date }
    | null = null;

  const authEnv = getAuthEnv();
  const isProd = process.env.NODE_ENV === "production";
  if (input.credentialMode === "INITIAL_PASSWORD") {
    passwordHash = await hashPassword(input.initialPassword!);
  } else {
    const generated = generateOpaqueToken(32);
    const inviteTtlMinutes = Math.max(authEnv.resetTokenTtlMinutes, 24 * 60);
    inviteTokenData = {
      rawToken: generated.rawToken,
      tokenHash: generated.tokenHash,
      expiresAt: new Date(Date.now() + inviteTtlMinutes * 60 * 1000),
    };
  }

  const joinedAt = input.joinedAt ?? new Date();

  try {
    const createdEmployeeId = await runInTransaction(db, async (tx) => {
      const user = await tx.user.create({
        data: {
          name: input.name,
          email: normalizedEmail,
          passwordHash,
          isActive: true,
        },
        select: { id: true },
      });

      const employee = await tx.employee.create({
        data: {
          userId: user.id,
          departmentId: department.id,
          designation: input.designation,
          employmentType: input.employmentType,
          bio: input.bio,
          joinedAt,
          isActive: true,
        },
        select: { id: true },
      });

      await tx.userRole.createMany({
        data: roles.map((role) => ({
          userId: user.id,
          roleId: role.id,
        })),
      });

      if (inviteTokenData) {
        await tx.passwordResetToken.create({
          data: {
            userId: user.id,
            tokenHash: inviteTokenData.tokenHash,
            expiresAt: inviteTokenData.expiresAt,
            requestedIp: ctx.ipAddress ? ctx.ipAddress.slice(0, 64) : null,
          },
        });
      }

      await writeSecurityAuditLog(tx, {
        actorId: ctx.actor.userId,
        entityType: "EMPLOYEE",
        entityId: employee.id,
        action: "EMPLOYEE_ONBOARDED",
        ipAddress: ctx.ipAddress,
        newValues: {
          userId: user.id,
          email: normalizedEmail,
          name: input.name,
          departmentId: department.id,
          departmentName: department.name,
          designation: input.designation,
          employmentType: input.employmentType,
          roleCodes: roles.map((r) => r.code),
          credentialMode: input.credentialMode,
        },
      });

      return employee.id;
    });

    const createdRecord = await findEmployeeDetailById(db, createdEmployeeId);
    if (!createdRecord) {
      throw new NotFoundError("Created employee could not be loaded.");
    }

    const result: OnboardEmployeeResultDto = {
      employee: toEmployeeDto(createdRecord),
      credentialMode: input.credentialMode,
      ...(inviteTokenData
        ? {
            resetInviteExpiresAt: inviteTokenData.expiresAt.toISOString(),
            ...(!isProd && authEnv.exposeDevResetToken
              ? { devInviteResetToken: inviteTokenData.rawToken }
              : {}),
          }
        : {}),
    };

    return result;
  } catch (error) {
    if (isPrismaUniqueViolation(error)) {
      throw new ConflictError("An account with this email address already exists.");
    }
    throw error;
  }
}

/**
 * Updates an employee's profile metadata (`User.name`, `Employee.*`) and logs `EMPLOYEE_PROFILE_UPDATED`.
 */
export async function updateEmployeeProfile(
  db: PrismaClient | DbClientLike,
  ctx: ServiceContext,
  rawEmployeeId: string,
  rawInput: UpdateEmployeeProfileInput,
): Promise<EmployeeDirectoryItemDto> {
  const employeeId = parseOrThrow(idSchema, rawEmployeeId);

  await enforceServicePermission(db, ctx, PERMISSION_CODES.SYSTEM_MANAGE, {
    entityType: "EMPLOYEE",
    entityId: employeeId,
    operation: "update_employee_profile",
  });

  const input = parseOrThrow(updateEmployeeProfileSchema, rawInput);

  const [existing, department] = await Promise.all([
    findEmployeeDetailById(db, employeeId),
    findActiveDepartmentById(db, input.departmentId),
  ]);

  if (!existing) {
    throw new NotFoundError("Employee record not found.");
  }

  if (!department) {
    throw new BadRequestError("Selected department does not exist or is inactive.");
  }

  await runInTransaction(db, async (tx) => {
    await tx.user.update({
      where: { id: existing.userId },
      data: { name: input.name },
    });

    await tx.employee.update({
      where: { id: employeeId },
      data: {
        departmentId: department.id,
        designation: input.designation,
        employmentType: input.employmentType,
        bio: input.bio,
        ...(input.joinedAt ? { joinedAt: input.joinedAt } : {}),
      },
    });

    await writeSecurityAuditLog(tx, {
      actorId: ctx.actor.userId,
      entityType: "EMPLOYEE",
      entityId: employeeId,
      action: "EMPLOYEE_PROFILE_UPDATED",
      ipAddress: ctx.ipAddress,
      oldValues: {
        name: existing.user.name,
        departmentId: existing.departmentId,
        designation: existing.designation,
        employmentType: existing.employmentType,
        bio: existing.bio,
      },
      newValues: {
        name: input.name,
        departmentId: department.id,
        designation: input.designation,
        employmentType: input.employmentType,
        bio: input.bio,
        ...(input.reason ? { reason: input.reason } : {}),
      },
    });
  });

  const updated = await findEmployeeDetailById(db, employeeId);
  if (!updated) {
    throw new NotFoundError("Updated employee record not found.");
  }

  return toEmployeeDto(updated);
}

/**
 * Atomically updates an employee's canonical role assignments and records `RBAC_ROLE_CHANGED` in `audit_logs`.
 * Protects against leaving the system without an active `ADMIN_CEO` or self-removing admin access.
 */
export async function updateEmployeeRoles(
  db: PrismaClient | DbClientLike,
  ctx: ServiceContext,
  rawEmployeeId: string,
  rawInput: UpdateEmployeeRolesInput,
): Promise<UpdateEmployeeRolesResultDto> {
  const employeeId = parseOrThrow(idSchema, rawEmployeeId);

  await enforceServicePermission(db, ctx, PERMISSION_CODES.SYSTEM_MANAGE, {
    entityType: "EMPLOYEE",
    entityId: employeeId,
    operation: "update_employee_roles",
  });

  const input = parseOrThrow(updateEmployeeRolesSchema, rawInput);
  const existing = await findEmployeeDetailById(db, employeeId);
  if (!existing) {
    throw new NotFoundError("Employee record not found.");
  }

  const targetRoles = await findCanonicalRolesByCodes(db, input.roleCodes);
  if (targetRoles.length !== input.roleCodes.length) {
    throw new BadRequestError("One or more specified canonical roles do not exist.");
  }

  const previousRoles = existing.user.userRoles.map((ur) => ur.role.code).sort();
  const nextRoles = targetRoles.map((r) => r.code).sort();

  const hadAdminCeo = previousRoles.includes("ADMIN_CEO");
  const keepsAdminCeo = nextRoles.includes("ADMIN_CEO");

  if (hadAdminCeo && !keepsAdminCeo) {
    if (existing.userId === ctx.actor.userId) {
      throw new ConflictError("You cannot remove ADMIN_CEO from your own active account.");
    }
    if (existing.isActive && existing.user.isActive) {
      const remainingAdmins = await countActiveAdminUsers(db, existing.userId);
      if (remainingAdmins === 0) {
        throw new ConflictError(
          "Cannot remove ADMIN_CEO from the last active administrator account.",
        );
      }
    }
  }

  await runInTransaction(db, async (tx) => {
    if (hadAdminCeo && !keepsAdminCeo && existing.isActive && existing.user.isActive) {
      const remainingAdminsInTx = await countActiveAdminUsers(tx, existing.userId);
      if (remainingAdminsInTx === 0) {
        throw new ConflictError(
          "Cannot remove ADMIN_CEO from the last active administrator account.",
        );
      }
    }

    await replaceUserRoles(tx, {
      userId: existing.userId,
      roleIds: targetRoles.map((r) => r.id),
    });

    await writeSecurityAuditLog(tx, {
      actorId: ctx.actor.userId,
      entityType: "USER",
      entityId: existing.userId,
      action: "RBAC_ROLE_CHANGED",
      ipAddress: ctx.ipAddress,
      oldValues: {
        employeeId: existing.id,
        roles: previousRoles,
      },
      newValues: {
        employeeId: existing.id,
        roles: nextRoles,
        ...(input.reason ? { reason: input.reason } : {}),
      },
    });
  });

  const updated = await findEmployeeDetailById(db, employeeId);
  if (!updated) {
    throw new NotFoundError("Updated employee record not found.");
  }

  return {
    employee: toEmployeeDto(updated),
    previousRoles: previousRoles as RoleCode[],
    newRoles: nextRoles as RoleCode[],
  };
}

/**
 * Activates or deactivates an employee and linked user account atomically.
 * Deactivation preserves all historical records and immediately revokes all active sessions & unused reset tokens.
 */
export async function updateEmployeeStatus(
  db: PrismaClient | DbClientLike,
  ctx: ServiceContext,
  rawEmployeeId: string,
  rawInput: UpdateEmployeeStatusInput,
): Promise<UpdateEmployeeStatusResultDto> {
  const employeeId = parseOrThrow(idSchema, rawEmployeeId);

  await enforceServicePermission(db, ctx, PERMISSION_CODES.SYSTEM_MANAGE, {
    entityType: "EMPLOYEE",
    entityId: employeeId,
    operation: "update_employee_status",
  });

  const input = parseOrThrow(updateEmployeeStatusSchema, rawInput);
  const existing = await findEmployeeDetailById(db, employeeId);
  if (!existing) {
    throw new NotFoundError("Employee record not found.");
  }

  const previousIsActive = existing.isActive && existing.user.isActive;
  const isAdminCeo = existing.user.userRoles.some((ur) => ur.role.code === "ADMIN_CEO");

  if (!input.isActive) {
    if (existing.userId === ctx.actor.userId) {
      throw new ConflictError("You cannot deactivate your own active administrator account.");
    }
    if (previousIsActive && isAdminCeo) {
      const remainingAdmins = await countActiveAdminUsers(db, existing.userId);
      if (remainingAdmins === 0) {
        throw new ConflictError("Cannot deactivate the last active administrator account.");
      }
    }
  }

  const now = new Date();

  const revokedSessionsCount = await runInTransaction(db, async (tx) => {
    if (!input.isActive && previousIsActive && isAdminCeo) {
      const remainingAdminsInTx = await countActiveAdminUsers(tx, existing.userId);
      if (remainingAdminsInTx === 0) {
        throw new ConflictError("Cannot deactivate the last active administrator account.");
      }
    }

    await tx.user.update({
      where: { id: existing.userId },
      data: { isActive: input.isActive },
    });

    await tx.employee.update({
      where: { id: employeeId },
      data: { isActive: input.isActive },
    });

    let revokedCount = 0;
    if (!input.isActive) {
      revokedCount = await revokeAllUserSessions(
        tx,
        existing.userId,
        "ACCOUNT_DEACTIVATED",
        now,
      );

      await tx.passwordResetToken.updateMany({
        where: {
          userId: existing.userId,
          usedAt: null,
        },
        data: { usedAt: now },
      });
    }

    await writeSecurityAuditLog(tx, {
      actorId: ctx.actor.userId,
      entityType: "EMPLOYEE",
      entityId: employeeId,
      action: input.isActive ? "EMPLOYEE_ACTIVATED" : "EMPLOYEE_DEACTIVATED",
      ipAddress: ctx.ipAddress,
      oldValues: {
        userId: existing.userId,
        userIsActive: existing.user.isActive,
        employeeIsActive: existing.isActive,
      },
      newValues: {
        userId: existing.userId,
        userIsActive: input.isActive,
        employeeIsActive: input.isActive,
        revokedSessionsCount: revokedCount,
        ...(input.reason ? { reason: input.reason } : {}),
      },
    });

    return revokedCount;
  });

  const updated = await findEmployeeDetailById(db, employeeId);
  if (!updated) {
    throw new NotFoundError("Updated employee record not found.");
  }

  return {
    employee: toEmployeeDto(updated),
    previousIsActive,
    newIsActive: input.isActive,
    revokedSessionsCount,
  };
}
