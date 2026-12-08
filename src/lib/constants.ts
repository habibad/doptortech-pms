/**
 * Centralized domain and infrastructure constants.
 * Business behavior and state transitions will be implemented in subsequent phases.
 */

export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 100;

export const APP_ROUTES = {
  home: "/",
  healthApi: "/api/health",
} as const;

export const PROJECT_STATUSES = [
  "DRAFT",
  "PENDING_LAUNCH",
  "ACTIVE",
  "ON_HOLD",
  "COMPLETED",
  "CANCELLED",
] as const;
export type ProjectStatus = (typeof PROJECT_STATUSES)[number];

export const TASK_STATUSES = [
  "TODO",
  "IN_PROGRESS",
  "IN_REVIEW",
  "BLOCKED",
  "DONE",
] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export const MILESTONE_STATUSES = [
  "PLANNED",
  "IN_PROGRESS",
  "SUBMITTED",
  "APPROVED",
  "DELAYED",
] as const;
export type MilestoneStatus = (typeof MILESTONE_STATUSES)[number];

export const PROJECT_PRIORITIES = ["LOW", "MEDIUM", "HIGH", "URGENT"] as const;
export type ProjectPriority = (typeof PROJECT_PRIORITIES)[number];

export const EMPLOYEE_TYPES = [
  "ADMIN",
  "SALES",
  "PROJECT_MANAGER",
  "DEVELOPER",
] as const;
export type EmployeeType = (typeof EMPLOYEE_TYPES)[number];

export const ASSIGNMENT_ROLES = [
  "PROJECT_MANAGER",
  "PRIMARY_DEVELOPER",
  "SECONDARY_DEVELOPER",
  "ADDITIONAL_DEVELOPER",
  "SALES_MEMBER",
] as const;
export type AssignmentRole = (typeof ASSIGNMENT_ROLES)[number];

export const QUERY_STATUSES = [
  "NEW",
  "QUALIFIED",
  "PROPOSAL_SENT",
  "WON",
  "LOST",
] as const;
export type QueryStatus = (typeof QUERY_STATUSES)[number];

export const HANDOVER_STATUSES = ["PENDING", "ACCEPTED", "REJECTED"] as const;
export type HandoverStatus = (typeof HANDOVER_STATUSES)[number];

export const REFUND_STATUSES = [
  "REQUESTED",
  "UNDER_REVIEW",
  "APPROVED",
  "PROCESSED",
  "REJECTED",
] as const;
export type RefundStatus = (typeof REFUND_STATUSES)[number];
