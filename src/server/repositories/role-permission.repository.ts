import "server-only";
import type { RoleCode } from "@/generated/prisma/client";
import type { DbClientLike } from "@/server/repositories/base-repository";
import { CANONICAL_ROLES } from "@/server/security/permissions";

/**
 * Lists strictly the six seeded canonical roles along with their database-linked permissions.
 */
export async function listCanonicalRolesWithPermissions(db: DbClientLike) {
  return db.role.findMany({
    where: {
      code: {
        in: [...CANONICAL_ROLES],
      },
    },
    orderBy: [{ name: "asc" }],
    select: {
      id: true,
      code: true,
      name: true,
      description: true,
      rolePermissions: {
        orderBy: {
          permission: {
            code: "asc",
          },
        },
        select: {
          permission: {
            select: {
              id: true,
              code: true,
              module: true,
              action: true,
            },
          },
        },
      },
    },
  });
}

/**
 * Resolves database Role records matching an approved set of canonical `RoleCode` values.
 */
export async function findCanonicalRolesByCodes(
  db: DbClientLike,
  roleCodes: readonly RoleCode[],
) {
  const uniqueCodes = Array.from(new Set(roleCodes));
  return db.role.findMany({
    where: {
      code: {
        in: uniqueCodes,
      },
    },
    select: {
      id: true,
      code: true,
      name: true,
    },
  });
}

/**
 * Atomically replaces a user's `UserRole` assignments inside an active transaction.
 */
export async function replaceUserRoles(
  db: DbClientLike,
  params: {
    userId: string;
    roleIds: readonly string[];
  },
): Promise<void> {
  await db.userRole.deleteMany({
    where: { userId: params.userId },
  });

  if (params.roleIds.length === 0) {
    return;
  }

  await db.userRole.createMany({
    data: params.roleIds.map((roleId) => ({
      userId: params.userId,
      roleId,
    })),
  });
}

/**
 * Lists active organizational departments for onboarding and profile editing.
 */
export async function listActiveDepartments(db: DbClientLike) {
  return db.department.findMany({
    where: { isActive: true },
    orderBy: [{ name: "asc" }],
    select: {
      id: true,
      name: true,
    },
  });
}

/**
 * Finds an active department by ID.
 */
export async function findActiveDepartmentById(
  db: DbClientLike,
  departmentId: string,
) {
  return db.department.findFirst({
    where: {
      id: departmentId,
      isActive: true,
    },
    select: {
      id: true,
      name: true,
    },
  });
}
