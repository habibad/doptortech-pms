import "server-only";
import { getReportingEnv, getSmtpEnv } from "@/lib/env.server";
import { listCanonicalRolesWithPermissions, type DbClientLike } from "@/server/repositories";
import { PERMISSION_CODES } from "@/server/security";
import { enforceServicePermission, type ServiceContext } from "@/server/services/base-service";
import type { SystemAdministrationOverviewDto } from "../types/user-management.types";

/**
 * Loads read-only PostgreSQL canonical roles, 19 seeded permissions, and safe runtime summary
 * strictly for authorized `system:manage` administrators. Never exposes secrets or mock records.
 */
export async function getSystemAdministrationOverview(
  db: DbClientLike,
  ctx: ServiceContext,
): Promise<SystemAdministrationOverviewDto> {
  await enforceServicePermission(db, ctx, PERMISSION_CODES.SYSTEM_MANAGE, {
    entityType: "SYSTEM",
    operation: "read_system_rbac_overview",
  });

  const [roles, permissions, roleUserCounts, activeEmployeeCount, departmentCount, teamCount] =
    await Promise.all([
      listCanonicalRolesWithPermissions(db),
      db.permission.findMany({
        orderBy: [{ module: "asc" }, { code: "asc" }],
        select: { id: true, code: true, module: true, action: true },
      }),
      db.userRole.groupBy({
        by: ["roleId"],
        where: {
          user: {
            isActive: true,
            OR: [{ employee: null }, { employee: { isActive: true } }],
          },
        },
        _count: { roleId: true },
      }),
      db.employee.count({ where: { isActive: true, user: { isActive: true } } }),
      db.department.count({ where: { isActive: true } }),
      db.team.count({ where: { isActive: true } }),
    ]);

  const countByRoleId = new Map(roleUserCounts.map((r) => [r.roleId, r._count.roleId]));
  const reporting = getReportingEnv();
  const smtp = getSmtpEnv();

  return {
    roles: roles.map((role) => ({
      id: role.id,
      code: role.code,
      name: role.name,
      description: role.description,
      assignedUserCount: countByRoleId.get(role.id) ?? 0,
      permissions: role.rolePermissions.map((rp) => ({
        id: rp.permission.id,
        code: rp.permission.code,
        module: rp.permission.module,
        action: rp.permission.action,
      })),
    })),
    permissions,
    summary: {
      activeEmployeeCount,
      departmentCount,
      teamCount,
      reportingTimezone: reporting.reportingTimezone,
      defaultCurrency: reporting.defaultCurrency,
      smtpConfigured: smtp.configured,
    },
  };
}
