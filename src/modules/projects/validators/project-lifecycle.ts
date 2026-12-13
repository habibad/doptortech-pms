import type { DeliverableStatus, ProjectStatus } from "@/generated/prisma/enums";

export const CANONICAL_TASK_STATUS_CODES = [
  "TODO",
  "IN_PROGRESS",
  "SUBMITTED_UNDER_REVIEW",
  "REVISION_REQUIRED",
  "APPROVED_COMPLETED",
  "BLOCKED",
] as const;

export type CanonicalTaskStatusCode = (typeof CANONICAL_TASK_STATUS_CODES)[number];

/**
 * Approved Stage B task progress percentages.
 */
export const TASK_STATUS_PROGRESS_MAP: Record<CanonicalTaskStatusCode, number> = {
  TODO: 0,
  IN_PROGRESS: 50,
  SUBMITTED_UNDER_REVIEW: 80,
  REVISION_REQUIRED: 50,
  APPROVED_COMPLETED: 100,
  BLOCKED: 0,
};

export function isCanonicalTaskStatusCode(code: string): code is CanonicalTaskStatusCode {
  return (CANONICAL_TASK_STATUS_CODES as readonly string[]).includes(code);
}

export interface ProgressCalculableTask {
  id: string;
  parentTaskId: string | null;
  weight: number | string;
  progressPercent: number | string;
}

/**
 * Approved weighted leaf-task project progress calculation:
 * Project Progress = SUM(Leaf Task Weight * Leaf Task Progress) / SUM(Leaf Task Weight).
 * Parent tasks that have child tasks are excluded so they are never double-counted.
 */
export function calculateWeightedProjectProgress(tasks: ProgressCalculableTask[]): number {
  if (tasks.length === 0) return 0;

  const parentIds = new Set<string>();
  for (const task of tasks) {
    if (task.parentTaskId) {
      parentIds.add(task.parentTaskId);
    }
  }

  const leafTasks = tasks.filter((task) => !parentIds.has(task.id));
  if (leafTasks.length === 0) return 0;

  let totalWeight = 0;
  let weightedProgressSum = 0;

  for (const task of leafTasks) {
    const weight = Number(task.weight);
    const progress = Number(task.progressPercent);
    if (!Number.isFinite(weight) || weight <= 0) continue;
    const clampedProgress = Number.isFinite(progress)
      ? Math.min(100, Math.max(0, progress))
      : 0;
    totalWeight += weight;
    weightedProgressSum += weight * clampedProgress;
  }

  if (totalWeight <= 0) return 0;
  return Math.round((weightedProgressSum / totalWeight) * 100) / 100;
}

export interface TaskShareAllocationInput {
  employeeId: string;
  contributionShare: number;
}

export interface ContributionShareValidationResult {
  valid: boolean;
  totalPercent: number;
  error?: string;
}

/**
 * Validates dynamic developer contribution shares on a task.
 * Rules:
 * - No duplicate active employees on the same task.
 * - Every share must satisfy `0 < contributionShare <= 100` (max 2 decimals).
 * - When >= 1 developer is assigned, total share MUST equal exactly `100.00%`.
 */
export function validateTaskContributionShares(
  assignments: TaskShareAllocationInput[],
): ContributionShareValidationResult {
  if (assignments.length === 0) {
    return { valid: true, totalPercent: 0 };
  }

  const seenEmployees = new Set<string>();
  let totalBasisPoints = 0;

  for (const item of assignments) {
    if (seenEmployees.has(item.employeeId)) {
      return {
        valid: false,
        totalPercent: 0,
        error: "Duplicate developer assignment on the same task is not allowed.",
      };
    }
    seenEmployees.add(item.employeeId);

    const share = Number(item.contributionShare);
    if (!Number.isFinite(share) || share <= 0 || share > 100) {
      return {
        valid: false,
        totalPercent: 0,
        error: "Each developer contribution share must be greater than 0% and at most 100%.",
      };
    }

    const scaled = share * 100;
    if (Math.abs(scaled - Math.round(scaled)) > 1e-6) {
      return {
        valid: false,
        totalPercent: 0,
        error: "Contribution shares support at most 2 decimal places.",
      };
    }

    totalBasisPoints += Math.round(scaled);
  }

  const totalPercent = Math.round(totalBasisPoints) / 100;
  if (totalBasisPoints !== 10_000) {
    return {
      valid: false,
      totalPercent,
      error: `Active developer contribution shares must total exactly 100% (currently ${totalPercent}%).`,
    };
  }

  return { valid: true, totalPercent: 100 };
}

const DEVELOPER_TASK_TRANSITIONS: Record<
  CanonicalTaskStatusCode,
  readonly CanonicalTaskStatusCode[]
> = {
  TODO: ["IN_PROGRESS", "BLOCKED"],
  IN_PROGRESS: ["SUBMITTED_UNDER_REVIEW", "BLOCKED", "TODO"],
  SUBMITTED_UNDER_REVIEW: ["BLOCKED"],
  REVISION_REQUIRED: ["IN_PROGRESS", "SUBMITTED_UNDER_REVIEW", "BLOCKED"],
  APPROVED_COMPLETED: [],
  BLOCKED: ["TODO", "IN_PROGRESS", "REVISION_REQUIRED"],
};

const MANAGER_TASK_TRANSITIONS: Record<
  CanonicalTaskStatusCode,
  readonly CanonicalTaskStatusCode[]
> = {
  TODO: ["IN_PROGRESS", "SUBMITTED_UNDER_REVIEW", "BLOCKED"],
  IN_PROGRESS: ["TODO", "SUBMITTED_UNDER_REVIEW", "BLOCKED", "APPROVED_COMPLETED"],
  SUBMITTED_UNDER_REVIEW: ["APPROVED_COMPLETED", "REVISION_REQUIRED", "IN_PROGRESS", "BLOCKED"],
  REVISION_REQUIRED: ["IN_PROGRESS", "SUBMITTED_UNDER_REVIEW", "BLOCKED", "TODO"],
  APPROVED_COMPLETED: ["REVISION_REQUIRED"],
  BLOCKED: ["TODO", "IN_PROGRESS", "REVISION_REQUIRED"],
};

export function validateTaskStatusTransition(params: {
  fromStatus: CanonicalTaskStatusCode;
  toStatus: CanonicalTaskStatusCode;
  canManageTasks: boolean;
}): { allowed: boolean; reason?: string } {
  const { fromStatus, toStatus, canManageTasks } = params;
  if (fromStatus === toStatus) {
    return { allowed: false, reason: `Task is already in status ${toStatus}.` };
  }

  if (!canManageTasks) {
    if (toStatus === "APPROVED_COMPLETED" || toStatus === "REVISION_REQUIRED") {
      return {
        allowed: false,
        reason: "Only an authorized Project Manager may approve or request task revisions.",
      };
    }
    const allowed = DEVELOPER_TASK_TRANSITIONS[fromStatus].includes(toStatus);
    if (!allowed) {
      return {
        allowed: false,
        reason: `Assigned developer cannot transition task from ${fromStatus} to ${toStatus}.`,
      };
    }
    return { allowed: true };
  }

  const allowed = MANAGER_TASK_TRANSITIONS[fromStatus].includes(toStatus);
  if (!allowed) {
    return {
      allowed: false,
      reason: `Task cannot transition from ${fromStatus} to ${toStatus}.`,
    };
  }
  return { allowed: true };
}

const PROJECT_STATUS_TRANSITIONS: Record<ProjectStatus, readonly ProjectStatus[]> = {
  DRAFT: ["LAUNCHED", "ASSIGNED"],
  LAUNCHED: ["ASSIGNED", "IN_PROGRESS", "ON_HOLD"],
  ASSIGNED: ["IN_PROGRESS", "ON_HOLD", "INTERNAL_REVIEW"],
  IN_PROGRESS: ["ON_HOLD", "INTERNAL_REVIEW", "CLIENT_REVIEW", "REVISION_REQUIRED"],
  ON_HOLD: ["ASSIGNED", "IN_PROGRESS", "INTERNAL_REVIEW"],
  INTERNAL_REVIEW: ["IN_PROGRESS", "CLIENT_REVIEW", "REVISION_REQUIRED", "DELIVERED"],
  CLIENT_REVIEW: ["REVISION_REQUIRED", "INTERNAL_REVIEW", "DELIVERED"],
  REVISION_REQUIRED: ["IN_PROGRESS", "INTERNAL_REVIEW", "CLIENT_REVIEW"],
  DELIVERED: [],
  CANCELLED: [],
};

export function isValidProjectStatusTransition(from: ProjectStatus, to: ProjectStatus): boolean {
  if (from === to) return false;
  return PROJECT_STATUS_TRANSITIONS[from].includes(to);
}

const DELIVERABLE_REVIEW_TRANSITIONS: Record<
  DeliverableStatus,
  readonly DeliverableStatus[]
> = {
  SUBMITTED: ["UNDER_REVIEW", "APPROVED", "REVISION_REQUIRED"],
  UNDER_REVIEW: ["APPROVED", "REVISION_REQUIRED"],
  REVISION_REQUIRED: [],
  APPROVED: [],
};

export function isValidDeliverableReviewDecision(
  from: DeliverableStatus,
  to: DeliverableStatus,
): boolean {
  if (from === to) return false;
  return DELIVERABLE_REVIEW_TRANSITIONS[from].includes(to);
}
