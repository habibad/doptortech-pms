import type { RoleCode } from "@/generated/prisma/enums";

/**
 * Strictly six canonical agency roles matching PostgreSQL `RoleCode` and seeded `roles` rows.
 * Never add `DEVELOPER_MANAGER`, a seventh role, or a Client Login role.
 */
export const CANONICAL_ROLES: readonly RoleCode[] = [
  "ADMIN_CEO",
  "PROJECT_ASSIGNER",
  "PROJECT_MANAGER",
  "SALES_MANAGER",
  "SALES_MEMBER",
  "DEVELOPER",
] as const;

const CANONICAL_ROLE_SET = new Set<string>(CANONICAL_ROLES);

export function isCanonicalRole(value: string): value is RoleCode {
  return CANONICAL_ROLE_SET.has(value);
}

/**
 * Exact 19 permission codes seeded in `prisma/seed.ts` (`permissions` table).
 * Database `permissions` + `role_permissions` records remain the sole source of truth for runtime grants.
 */
export const PERMISSION_CODES = {
  QUERIES_CREATE: "queries:create",
  QUERIES_READ: "queries:read",
  QUERIES_ASSIGN: "queries:assign",
  PROJECTS_LAUNCH: "projects:launch",
  PROJECTS_READ_ALL: "projects:read_all",
  PROJECTS_ASSIGN_MANAGERS: "projects:assign_managers",
  PROJECTS_ASSIGN_DEVELOPERS: "projects:assign_developers",
  PROJECTS_ASSIGN_SALES_MEMBER: "projects:assign_sales_member",
  PROJECTS_VERIFY_SALES_BRIEF: "projects:verify_sales_brief",
  PROJECTS_CONFIRM_DELIVERY: "projects:confirm_delivery",
  TASKS_MANAGE: "tasks:manage",
  DELIVERABLES_SUBMIT: "deliverables:submit",
  DELIVERABLES_REVIEW: "deliverables:review",
  HANDOVERS_SUBMIT: "handovers:submit",
  CANCELLATIONS_APPROVE: "cancellations:approve",
  REFUNDS_PROCESS: "refunds:process",
  REPORTS_PUBLISH: "reports:publish",
  AUDIT_READ: "audit:read",
  SYSTEM_MANAGE: "system:manage",
} as const;

export type PermissionCode = (typeof PERMISSION_CODES)[keyof typeof PERMISSION_CODES];

const PERMISSION_CODE_SET = new Set<string>(Object.values(PERMISSION_CODES));

export function isCanonicalPermissionCode(value: string): value is PermissionCode {
  return PERMISSION_CODE_SET.has(value);
}
