import "server-only";
import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import { extractClientIp } from "@/server/auth/origin";
import type { DbClientLike } from "@/server/repositories/base-repository";
import {
  requireAllPermissions,
  requireAnyPermission,
  requirePermission,
  type AuthorizationContext,
  type PermissionCode,
} from "@/server/security";

/**
 * Request-scoped service execution context derived strictly from server-verified session & RBAC state.
 */
export interface ServiceContext {
  actor: AuthorizationContext;
  ipAddress?: string | null;
}

/**
 * Builds a ServiceContext from a server-verified AuthorizationContext and optional HTTP Request.
 */
export function createServiceContext(
  actor: AuthorizationContext,
  request?: Request,
): ServiceContext {
  return {
    actor,
    ipAddress: request ? extractClientIp(request) : null,
  };
}

/**
 * Executes multiple repository mutations within a single PostgreSQL transaction.
 * If already inside a transaction client, reuses it transparently without nesting failures.
 */
export async function runInTransaction<T>(
  db: DbClientLike,
  fn: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  if ("$transaction" in db && typeof db.$transaction === "function") {
    return (db as PrismaClient).$transaction((tx) => fn(tx));
  }
  return fn(db as Prisma.TransactionClient);
}

/**
 * Enforces a required DB-backed permission at the domain service boundary, writing RBAC_ACCESS_DENIED on failure.
 */
export async function enforceServicePermission(
  db: DbClientLike,
  ctx: ServiceContext,
  permission: PermissionCode,
  audit?: { entityType?: string; entityId?: string; operation?: string },
): Promise<void> {
  await requirePermission(ctx.actor, permission, {
    db,
    ipAddress: ctx.ipAddress,
    entityType: audit?.entityType,
    entityId: audit?.entityId,
    operation: audit?.operation,
  });
}

/**
 * Enforces all specified DB-backed permissions at the domain service boundary.
 */
export async function enforceServiceAllPermissions(
  db: DbClientLike,
  ctx: ServiceContext,
  permissions: readonly PermissionCode[],
  audit?: { entityType?: string; entityId?: string; operation?: string },
): Promise<void> {
  await requireAllPermissions(ctx.actor, permissions, {
    db,
    ipAddress: ctx.ipAddress,
    entityType: audit?.entityType,
    entityId: audit?.entityId,
    operation: audit?.operation,
  });
}

/**
 * Enforces any one of the specified DB-backed permissions at the domain service boundary.
 */
export async function enforceServiceAnyPermission(
  db: DbClientLike,
  ctx: ServiceContext,
  permissions: readonly PermissionCode[],
  audit?: { entityType?: string; entityId?: string; operation?: string },
): Promise<void> {
  await requireAnyPermission(ctx.actor, permissions, {
    db,
    ipAddress: ctx.ipAddress,
    entityType: audit?.entityType,
    entityId: audit?.entityId,
    operation: audit?.operation,
  });
}
