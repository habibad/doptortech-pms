import "server-only";
import type { PrismaClient, RoleCode } from "@/generated/prisma/client";
import { ForbiddenError, UnauthorizedError } from "@/lib/errors";
import { getPrisma } from "@/lib/prisma";
import {
  ZERO_AUDIT_ENTITY_ID,
  writeSecurityAuditLog,
  type DbClientLike,
} from "@/server/auth/audit";
import { getCurrentAuthenticatedUser, type AuthenticatedUser } from "@/server/auth/session";
import {
  isCanonicalPermissionCode,
  isCanonicalRole,
  type AuthorizationContext,
  type PermissionCode,
} from "@/server/security/permissions";

export interface DenialAuditOptions {
  db?: DbClientLike;
  entityType?: string;
  entityId?: string;
  ipAddress?: string | null;
  operation?: string;
}

/**
 * Loads live PostgreSQL roles and permissions for a verified authenticated session user.
 * Fails closed when the user or linked employee is inactive, or when no canonical role is assigned.
 * Never caches permissions across requests so DB role/permission revocations take effect immediately.
 */
export async function resolveAuthorizationContext(
  db: DbClientLike,
  authenticatedUser: AuthenticatedUser,
): Promise<AuthorizationContext> {
  const userRecord = await db.user.findUnique({
    where: { id: authenticatedUser.userId },
    select: {
      id: true,
      name: true,
      email: true,
      isActive: true,
      lastLoginAt: true,
      employee: {
        select: {
          id: true,
          designation: true,
          isActive: true,
          department: {
            select: { name: true },
          },
        },
      },
      userRoles: {
        select: {
          role: {
            select: {
              code: true,
              rolePermissions: {
                select: {
                  permission: {
                    select: { code: true },
                  },
                },
              },
            },
          },
        },
      },
    },
  });

  if (!userRecord || !userRecord.isActive) {
    throw new UnauthorizedError("Authentication is required.");
  }

  if (userRecord.employee && !userRecord.employee.isActive) {
    throw new UnauthorizedError("Authentication is required.");
  }

  const roleSet = new Set<RoleCode>();
  const permissionSet = new Set<PermissionCode>();

  for (const assignment of userRecord.userRoles) {
    const roleCode = assignment.role.code;
    if (!isCanonicalRole(roleCode)) {
      continue;
    }

    roleSet.add(roleCode);

    for (const grant of assignment.role.rolePermissions) {
      const permCode = grant.permission.code;
      if (isCanonicalPermissionCode(permCode)) {
        permissionSet.add(permCode);
      }
    }
  }

  if (roleSet.size === 0) {
    throw new ForbiddenError("Account has no valid canonical role assigned.");
  }

  return {
    sessionId: authenticatedUser.sessionId,
    userId: userRecord.id,
    employeeId: userRecord.employee?.id ?? null,
    name: userRecord.name,
    email: userRecord.email,
    designation: userRecord.employee?.designation ?? null,
    departmentName: userRecord.employee?.department.name ?? null,
    roles: Array.from(roleSet).sort(),
    permissions: Array.from(permissionSet).sort(),
    lastLoginAt: userRecord.lastLoginAt?.toISOString() ?? null,
    sessionExpiresAt: authenticatedUser.sessionExpiresAt,
  };
}

/**
 * Resolves the current session cookie from request headers, validates it against PostgreSQL,
 * and loads the user's live DB roles and permissions.
 * Throws `401 UnauthorizedError` when unauthenticated or inactive, `403 ForbiddenError` if no canonical role.
 */
export async function requireAuthenticatedUser(
  db: PrismaClient = getPrisma(),
): Promise<AuthorizationContext> {
  const sessionUser = await getCurrentAuthenticatedUser(db);
  if (!sessionUser) {
    throw new UnauthorizedError("Authentication is required.");
  }

  return resolveAuthorizationContext(db, sessionUser);
}

/**
 * Checks whether an authorization context holds a specific database-granted permission.
 * Strictly prohibits blanket role bypasses (`ADMIN_CEO` included).
 */
export function hasPermission(
  actor: Pick<AuthorizationContext, "permissions"> | null | undefined,
  permission: PermissionCode,
): boolean {
  if (!actor || !isCanonicalPermissionCode(permission)) {
    return false;
  }

  return actor.permissions.includes(permission);
}

/**
 * Returns true if the actor holds at least one of the listed permissions.
 * Fails closed on an empty requirement list.
 */
export function hasAnyPermission(
  actor: Pick<AuthorizationContext, "permissions"> | null | undefined,
  permissions: readonly PermissionCode[],
): boolean {
  if (!actor || permissions.length === 0) {
    return false;
  }

  return permissions.some((permission) => hasPermission(actor, permission));
}

/**
 * Returns true if the actor holds every listed permission.
 * Fails closed on an empty requirement list.
 */
export function hasAllPermissions(
  actor: Pick<AuthorizationContext, "permissions"> | null | undefined,
  permissions: readonly PermissionCode[],
): boolean {
  if (!actor || permissions.length === 0) {
    return false;
  }

  return permissions.every((permission) => hasPermission(actor, permission));
}

/**
 * Returns true if the actor holds the specified canonical role.
 */
export function hasRole(
  actor: Pick<AuthorizationContext, "roles"> | null | undefined,
  role: RoleCode,
): boolean {
  if (!actor || !isCanonicalRole(role)) {
    return false;
  }

  return actor.roles.includes(role);
}

/**
 * Records a non-sensitive `RBAC_ACCESS_DENIED` security event inside `audit_logs`.
 */
export async function recordAuthorizationDenied(
  db: DbClientLike,
  params: {
    actorId: string;
    entityType?: string;
    entityId?: string;
    ipAddress?: string | null;
    operation?: string;
    required?: readonly string[];
  },
): Promise<void> {
  try {
    await writeSecurityAuditLog(db, {
      actorId: params.actorId,
      entityType: params.entityType ?? "AUTHORIZATION_POLICY",
      entityId: params.entityId ?? ZERO_AUDIT_ENTITY_ID,
      action: "RBAC_ACCESS_DENIED",
      ipAddress: params.ipAddress,
      newValues: {
        operation: params.operation ?? "permission_check",
        ...(params.required ? { required: [...params.required] } : {}),
      },
    });
  } catch {
    // Keep failure to audit from weakening the primary 403 Forbidden rejection.
  }
}

function assertActorAuthenticated(
  actor: AuthorizationContext | null | undefined,
): AuthorizationContext {
  if (!actor) {
    throw new UnauthorizedError("Authentication is required.");
  }

  if (actor.roles.length === 0) {
    throw new ForbiddenError("Account has no valid canonical role assigned.");
  }

  return actor;
}

/**
 * Enforces a single database permission (`403 ForbiddenError` when missing).
 */
export async function requirePermission(
  actor: AuthorizationContext | null | undefined,
  permission: PermissionCode,
  audit?: DenialAuditOptions,
): Promise<AuthorizationContext> {
  const authenticated = assertActorAuthenticated(actor);

  if (!hasPermission(authenticated, permission)) {
    if (audit?.db) {
      await recordAuthorizationDenied(audit.db, {
        actorId: authenticated.userId,
        entityType: audit.entityType,
        entityId: audit.entityId,
        ipAddress: audit.ipAddress,
        operation: audit.operation ?? "require_permission",
        required: [permission],
      });
    }
    throw new ForbiddenError("You do not have permission to perform this action.");
  }

  return authenticated;
}

/**
 * Enforces OR permission semantics (actor must hold at least one permission).
 */
export async function requireAnyPermission(
  actor: AuthorizationContext | null | undefined,
  permissions: readonly PermissionCode[],
  audit?: DenialAuditOptions,
): Promise<AuthorizationContext> {
  const authenticated = assertActorAuthenticated(actor);

  if (!hasAnyPermission(authenticated, permissions)) {
    if (audit?.db) {
      await recordAuthorizationDenied(audit.db, {
        actorId: authenticated.userId,
        entityType: audit.entityType,
        entityId: audit.entityId,
        ipAddress: audit.ipAddress,
        operation: audit.operation ?? "require_any_permission",
        required: permissions,
      });
    }
    throw new ForbiddenError("You do not have permission to perform this action.");
  }

  return authenticated;
}

/**
 * Enforces AND permission semantics (actor must hold every listed permission).
 */
export async function requireAllPermissions(
  actor: AuthorizationContext | null | undefined,
  permissions: readonly PermissionCode[],
  audit?: DenialAuditOptions,
): Promise<AuthorizationContext> {
  const authenticated = assertActorAuthenticated(actor);

  if (!hasAllPermissions(authenticated, permissions)) {
    if (audit?.db) {
      await recordAuthorizationDenied(audit.db, {
        actorId: authenticated.userId,
        entityType: audit.entityType,
        entityId: audit.entityId,
        ipAddress: audit.ipAddress,
        operation: audit.operation ?? "require_all_permissions",
        required: permissions,
      });
    }
    throw new ForbiddenError("You do not have permission to perform this action.");
  }

  return authenticated;
}

/**
 * Enforces that the actor holds one of the allowed canonical roles.
 */
export async function requireRole(
  actor: AuthorizationContext | null | undefined,
  allowedRoles: readonly RoleCode[],
  audit?: DenialAuditOptions,
): Promise<AuthorizationContext> {
  const authenticated = assertActorAuthenticated(actor);

  const validAllowed = allowedRoles.filter((r) => isCanonicalRole(r));
  if (validAllowed.length === 0 || !validAllowed.some((role) => authenticated.roles.includes(role))) {
    if (audit?.db) {
      await recordAuthorizationDenied(audit.db, {
        actorId: authenticated.userId,
        entityType: audit.entityType,
        entityId: audit.entityId,
        ipAddress: audit.ipAddress,
        operation: audit.operation ?? "require_role",
        required: validAllowed,
      });
    }
    throw new ForbiddenError("Your role is not permitted to perform this action.");
  }

  return authenticated;
}

/**
 * Request-boundary helper: authenticates session from cookies, resolves DB permissions,
 * and enforces the required permission in one call.
 */
export async function authorizePermission(
  permission: PermissionCode,
  options: { db?: PrismaClient } & Omit<DenialAuditOptions, "db"> = {},
): Promise<AuthorizationContext> {
  const db = options.db ?? getPrisma();
  const actor = await requireAuthenticatedUser(db);
  return requirePermission(actor, permission, { ...options, db });
}

export async function authorizeAnyPermission(
  permissions: readonly PermissionCode[],
  options: { db?: PrismaClient } & Omit<DenialAuditOptions, "db"> = {},
): Promise<AuthorizationContext> {
  const db = options.db ?? getPrisma();
  const actor = await requireAuthenticatedUser(db);
  return requireAnyPermission(actor, permissions, { ...options, db });
}

export async function authorizeAllPermissions(
  permissions: readonly PermissionCode[],
  options: { db?: PrismaClient } & Omit<DenialAuditOptions, "db"> = {},
): Promise<AuthorizationContext> {
  const db = options.db ?? getPrisma();
  const actor = await requireAuthenticatedUser(db);
  return requireAllPermissions(actor, permissions, { ...options, db });
}
