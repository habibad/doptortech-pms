import "server-only";
import type { RoleCode } from "@/generated/prisma/client";
import { getAuthEnv } from "@/lib/env.server";
import { NotFoundError } from "@/lib/errors";
import type { PermissionCode } from "@/modules/auth/constants/rbac.constants";
import { writeSecurityAuditLog, type DbClientLike } from "@/server/auth/audit";
import { readSessionCookieFromHeaders } from "@/server/auth/cookies";
import { generateOpaqueToken, hashOpaqueToken } from "@/server/auth/tokens";
import { hasPermission, recordAuthorizationDenied, resolveAuthorizationContext } from "@/server/security/authorization";
import { isCanonicalRole, PERMISSION_CODES } from "@/server/security/permissions";

export const DEFAULT_ACTIVITY_THROTTLE_MS = 5 * 60 * 1000;

export interface AuthenticatedUser {
  sessionId: string;
  userId: string;
  employeeId: string | null;
  name: string;
  email: string;
  designation: string | null;
  departmentName: string | null;
  roles: RoleCode[];
  permissions?: PermissionCode[];
  lastLoginAt: string | null;
  sessionExpiresAt: string;
}

export interface CreatedSessionResult {
  sessionId: string;
  rawToken: string;
  expiresAt: Date;
}

/**
 * Persists a new server-side database session storing ONLY the SHA-256 hash of the token.
 */
export async function createUserSession(
  db: DbClientLike,
  params: {
    userId: string;
    ipAddress?: string | null;
    userAgent?: string | null;
    ttlHours?: number;
    now?: Date;
  },
): Promise<CreatedSessionResult> {
  const now = params.now ?? new Date();
  const authEnv = getAuthEnv();
  const ttlHours = params.ttlHours ?? authEnv.sessionTtlHours;
  const expiresAt = new Date(now.getTime() + ttlHours * 60 * 60 * 1000);

  const { rawToken, tokenHash } = generateOpaqueToken(32);

  const session = await db.userSession.create({
    data: {
      userId: params.userId,
      tokenHash,
      expiresAt,
      lastActiveAt: now,
      ipAddress: params.ipAddress ? params.ipAddress.slice(0, 64) : null,
      userAgent: params.userAgent ? params.userAgent.slice(0, 512) : null,
    },
    select: {
      id: true,
      expiresAt: true,
    },
  });

  return {
    sessionId: session.id,
    rawToken,
    expiresAt: session.expiresAt,
  };
}

/**
 * Validates an opaque session token against PostgreSQL and returns a safe user DTO.
 * Rejects missing, expired, revoked, or inactive accounts without exposing secrets or hashes.
 */
export async function validateSessionToken(
  db: DbClientLike,
  rawToken: string | null | undefined,
  options: {
    now?: Date;
    activityThrottleMs?: number;
  } = {},
): Promise<AuthenticatedUser | null> {
  if (!rawToken || rawToken.length < 16 || rawToken.length > 512) {
    return null;
  }

  const now = options.now ?? new Date();
  const throttleMs = options.activityThrottleMs ?? DEFAULT_ACTIVITY_THROTTLE_MS;
  const tokenHash = hashOpaqueToken(rawToken);

  const session = await db.userSession.findUnique({
    where: { tokenHash },
    select: {
      id: true,
      userId: true,
      expiresAt: true,
      revokedAt: true,
      lastActiveAt: true,
      user: {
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
                select: { code: true },
              },
            },
          },
        },
      },
    },
  });

  if (!session) {
    return null;
  }

  if (session.revokedAt !== null || session.expiresAt <= now) {
    return null;
  }

  if (!session.user.isActive) {
    return null;
  }

  if (session.user.employee && !session.user.employee.isActive) {
    return null;
  }

  const shouldTouchActivity =
    session.lastActiveAt === null || now.getTime() - session.lastActiveAt.getTime() >= throttleMs;

  if (shouldTouchActivity) {
    await db.userSession.updateMany({
      where: {
        id: session.id,
        revokedAt: null,
      },
      data: {
        lastActiveAt: now,
      },
    });
  }

  return {
    sessionId: session.id,
    userId: session.user.id,
    employeeId: session.user.employee?.id ?? null,
    name: session.user.name,
    email: session.user.email,
    designation: session.user.employee?.designation ?? null,
    departmentName: session.user.employee?.department.name ?? null,
    roles: session.user.userRoles
      .map((entry) => entry.role.code)
      .filter((code): code is RoleCode => isCanonicalRole(code)),
    lastLoginAt: session.user.lastLoginAt?.toISOString() ?? null,
    sessionExpiresAt: session.expiresAt.toISOString(),
  };
}

/**
 * Reads the request session cookie and validates it against PostgreSQL.
 */
export async function getCurrentAuthenticatedUser(
  db: DbClientLike,
): Promise<AuthenticatedUser | null> {
  const rawToken = await readSessionCookieFromHeaders();
  if (!rawToken) {
    return null;
  }
  return validateSessionToken(db, rawToken);
}

/**
 * Revokes all currently active sessions for a user using non-destructive revocation timestamps.
 */
export async function revokeAllUserSessions(
  db: DbClientLike,
  userId: string,
  reason: string,
  now = new Date(),
): Promise<number> {
  const result = await db.userSession.updateMany({
    where: {
      userId,
      revokedAt: null,
    },
    data: {
      revokedAt: now,
      revocationReason: reason.slice(0, 120),
    },
  });

  return result.count;
}

/**
 * Revokes a session matching an opaque cookie token on logout.
 */
export async function revokeSessionByToken(
  db: DbClientLike,
  rawToken: string | null | undefined,
  params: {
    reason?: string;
    ipAddress?: string | null;
    now?: Date;
  } = {},
): Promise<{ revoked: boolean; sessionId?: string }> {
  if (!rawToken) {
    return { revoked: false };
  }

  const now = params.now ?? new Date();
  const tokenHash = hashOpaqueToken(rawToken);
  const existing = await db.userSession.findUnique({
    where: { tokenHash },
    select: {
      id: true,
      userId: true,
      revokedAt: true,
    },
  });

  if (!existing || existing.revokedAt !== null) {
    return { revoked: false };
  }

  const reason = (params.reason ?? "USER_LOGOUT").slice(0, 120);

  await db.userSession.updateMany({
    where: {
      id: existing.id,
      revokedAt: null,
    },
    data: {
      revokedAt: now,
      revocationReason: reason,
    },
  });

  await writeSecurityAuditLog(db, {
    actorId: existing.userId,
    entityType: "USER_SESSION",
    entityId: existing.id,
    action: "AUTH_LOGOUT",
    ipAddress: params.ipAddress,
    newValues: {
      revocationReason: reason,
      revokedAt: now.toISOString(),
    },
  });

  return { revoked: true, sessionId: existing.id };
}

/**
 * Revokes a specific session by ID using DB-driven Stage B RBAC:
 * callers may revoke their own session, or an actor holding `system:manage` in PostgreSQL
 * may revoke another user's session. Never bypasses permissions via hardcoded role names.
 */
export async function revokeSessionById(
  db: DbClientLike,
  params: {
    sessionId: string;
    actor: AuthenticatedUser & { permissions?: PermissionCode[] };
    reason?: string;
    ipAddress?: string | null;
    now?: Date;
  },
): Promise<{
  sessionId: string;
  targetUserId: string;
  alreadyRevoked: boolean;
  revokedAt: string;
}> {
  const target = await db.userSession.findUnique({
    where: { id: params.sessionId },
    select: {
      id: true,
      userId: true,
      revokedAt: true,
      revocationReason: true,
    },
  });

  if (!target) {
    throw new NotFoundError("Session not found.");
  }

  const isSelf = target.userId === params.actor.userId;
  const actorPermissions =
    params.actor.permissions ?? (await resolveAuthorizationContext(db, params.actor)).permissions;
  const hasSystemManage = hasPermission(
    { permissions: actorPermissions },
    PERMISSION_CODES.SYSTEM_MANAGE,
  );

  if (!isSelf && !hasSystemManage) {
    await recordAuthorizationDenied(db, {
      actorId: params.actor.userId,
      entityType: "USER_SESSION",
      entityId: target.id,
      ipAddress: params.ipAddress,
      operation: "session_revoke_cross_user",
      required: [PERMISSION_CODES.SYSTEM_MANAGE],
    });
    const { ForbiddenError } = await import("@/lib/errors");
    throw new ForbiddenError("You are not authorized to revoke another user's session.");
  }

  if (target.revokedAt !== null) {
    return {
      sessionId: target.id,
      targetUserId: target.userId,
      alreadyRevoked: true,
      revokedAt: target.revokedAt.toISOString(),
    };
  }

  const now = params.now ?? new Date();
  const defaultReason = isSelf ? "USER_REVOKED_SESSION" : "ADMIN_REVOKED_SESSION";
  const reason = (params.reason ?? defaultReason).slice(0, 120);

  await db.userSession.updateMany({
    where: {
      id: target.id,
      revokedAt: null,
    },
    data: {
      revokedAt: now,
      revocationReason: reason,
    },
  });

  await writeSecurityAuditLog(db, {
    actorId: params.actor.userId,
    entityType: "USER_SESSION",
    entityId: target.id,
    action: "AUTH_SESSION_REVOKED",
    ipAddress: params.ipAddress,
    newValues: {
      targetUserId: target.userId,
      revocationReason: reason,
      revokedByAdmin: !isSelf,
      revokedAt: now.toISOString(),
    },
  });

  return {
    sessionId: target.id,
    targetUserId: target.userId,
    alreadyRevoked: false,
    revokedAt: now.toISOString(),
  };
}
