import type { EmployeeType } from "@/lib/constants";
import { ForbiddenError, UnauthorizedError } from "@/lib/errors";

/**
 * Placeholder permission identifiers prepared for future RBAC and audit logging phases.
 * Authentication and runtime session enforcement are intentionally deferred to later phases.
 */
export const PERMISSIONS = {
  CLIENTS_READ: "clients:read",
  CLIENTS_WRITE: "clients:write",
  SALES_READ: "sales:read",
  SALES_WRITE: "sales:write",
  PROJECTS_READ: "projects:read",
  PROJECTS_WRITE: "projects:write",
  TASKS_READ: "tasks:read",
  TASKS_WRITE: "tasks:write",
  REPORTS_READ: "reports:read",
  AUDIT_READ: "audit:read",
} as const;

export type Permission = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

export interface ActorIdentity {
  userId: string;
  role: EmployeeType;
}

/**
 * Guards server operations that require an authenticated actor once auth is wired in Phase 2+.
 */
export function assertAuthenticated(actor: ActorIdentity | null | undefined): ActorIdentity {
  if (!actor) {
    throw new UnauthorizedError("Authentication is required for this operation.");
  }

  return actor;
}

/**
 * Guards server operations against unauthorized roles.
 */
export function assertRole(
  actor: ActorIdentity | null | undefined,
  allowedRoles: readonly EmployeeType[],
): ActorIdentity {
  const authenticated = assertAuthenticated(actor);

  if (!allowedRoles.includes(authenticated.role)) {
    throw new ForbiddenError("Your role is not permitted to perform this action.");
  }

  return authenticated;
}
