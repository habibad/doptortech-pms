export interface DeveloperDeliverableEvidence {
  deliverableId: string;
  taskId: string;
  projectId: string;
  status: "SUBMITTED" | "UNDER_REVIEW" | "REVISION_REQUIRED" | "APPROVED";
  submittedAt: Date;
  approvedAt: Date | null;
  reviews: Array<{
    decision: "SUBMITTED" | "UNDER_REVIEW" | "REVISION_REQUIRED" | "APPROVED";
    revisionCause: string | null;
    isDeveloperFault: boolean;
    reviewedAt: Date;
  }>;
}

export interface DeveloperTaskEvidence {
  taskId: string;
  taskCode: string;
  projectId: string;
  deadline: Date;
  statusCode: string;
  completedAt: Date | null;
  isParentTask: boolean;
  hasApprovedScopeChange: boolean;
  assignments: Array<{
    employeeId: string;
    contributionShare: number;
    assignedAt: Date;
    endedAt: Date | null;
  }>;
}

export interface DeveloperCancellationEvidence {
  cancellationId: string;
  cancellationCode: string;
  projectId: string;
  projectCode: string;
  responsibilityShare: number;
  approvedAt: Date;
}

export interface FormulaMetricSpec {
  metricDefinitionId: string;
  metricCode: string;
  metricName: string;
  weight: number;
}

export interface ComputedMetricOutput {
  metricDefinitionId: string;
  metricCode: string;
  metricName: string;
  rawValue: number;
  normalizedScore: number;
  weightSnapshot: number;
  weightedScore: number;
  evidenceSummary: Record<string, unknown>;
}

export interface DeveloperKpiComputationResult {
  resultStatus: "CALCULATED" | "INSUFFICIENT_DATA";
  finalScore: number | null;
  metrics: ComputedMetricOutput[];
  calculationEvidence: Record<string, unknown>;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function clamp100(n: number): number {
  return Math.max(0, Math.min(100, n));
}

function endOfUtcDay(date: Date): Date {
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), 23, 59, 59, 999),
  );
}

/**
 * Pure, deterministic, auditable Developer KPI calculation engine.
 * - Counts approved deliverables once per commitment/deliverable lineage (`SUBMITTED`/`UNDER_REVIEW` never count).
 * - Accounts for TaskAssignment start/end timestamps & contribution shares on leaf tasks.
 * - Excludes approved client scope-change revisions from Revision/Rework penalties.
 * - Applies only Admin-approved Cancellation Responsibility Allocations (never inferred from project assignment).
 * - Returns `INSUFFICIENT_DATA` (`finalScore: null`) when the employee has zero eligible work in the period.
 */
export function computeDeveloperKpiMetrics(input: {
  employeeId: string;
  periodStart: Date;
  periodEnd: Date;
  formulaMetrics: FormulaMetricSpec[];
  tasks: DeveloperTaskEvidence[];
  deliverables: DeveloperDeliverableEvidence[];
  approvedCancellations: DeveloperCancellationEvidence[];
}): DeveloperKpiComputationResult {
  const periodStartMs = input.periodStart.getTime();
  const periodEndMs = endOfUtcDay(input.periodEnd).getTime();

  // 1. Identify eligible leaf tasks overlapping this employee's assignment in the period
  const leafTasks = input.tasks.filter((t) => !t.isParentTask);
  const eligibleTasks: Array<{
    task: DeveloperTaskEvidence;
    effectiveShare: number;
    wasActiveAtCompletion: boolean;
  }> = [];

  for (const task of leafTasks) {
    const devAssignments = task.assignments.filter((a) => a.employeeId === input.employeeId);
    if (devAssignments.length === 0) continue;

    // Select assignment active at completion (if completed), or overlapping the period
    const activeAtCompletion =
      task.completedAt !== null
        ? devAssignments.find((a) => {
            const start = a.assignedAt.getTime();
            const end = a.endedAt ? a.endedAt.getTime() : Number.POSITIVE_INFINITY;
            return start <= task.completedAt!.getTime() && task.completedAt!.getTime() <= end;
          })
        : undefined;

    const overlapping = devAssignments.filter((a) => {
      const start = a.assignedAt.getTime();
      const end = a.endedAt ? a.endedAt.getTime() : Number.POSITIVE_INFINITY;
      return start <= periodEndMs && end >= periodStartMs;
    });

    const targetDeadlineMs = endOfUtcDay(task.deadline).getTime();
    const completedMs = task.completedAt ? task.completedAt.getTime() : null;
    const dueOrCompletedInPeriod =
      (targetDeadlineMs >= periodStartMs && targetDeadlineMs <= periodEndMs) ||
      (completedMs !== null && completedMs >= periodStartMs && completedMs <= periodEndMs);

    if (!dueOrCompletedInPeriod || overlapping.length === 0) {
      continue;
    }

    // If reassigned completely BEFORE completion/deadline and no overlap at completion, skip blaming reassigned developer
    if (completedMs !== null && !activeAtCompletion) {
      continue;
    }

    const latestOverlap = activeAtCompletion ?? overlapping[overlapping.length - 1]!;
    eligibleTasks.push({
      task,
      effectiveShare: latestOverlap.contributionShare,
      wasActiveAtCompletion: Boolean(activeAtCompletion),
    });
  }

  // 2. Deduplicate deliverable evidence (by deliverableId and by task lineage so versions are never double-counted)
  const seenDeliverableIds = new Set<string>();
  const uniqueDeliverables: DeveloperDeliverableEvidence[] = [];
  for (const d of input.deliverables) {
    if (seenDeliverableIds.has(d.deliverableId)) continue;
    seenDeliverableIds.add(d.deliverableId);
    const subMs = d.submittedAt.getTime();
    const appMs = d.approvedAt ? d.approvedAt.getTime() : null;
    const inPeriod =
      (subMs >= periodStartMs && subMs <= periodEndMs) ||
      (appMs !== null && appMs >= periodStartMs && appMs <= periodEndMs);
    if (inPeriod) {
      uniqueDeliverables.push(d);
    }
  }

  // Group deliverables by taskId to evaluate deliverable completion cleanly without double-counting v1+v2
  const deliverablesByTask = new Map<string, DeveloperDeliverableEvidence[]>();
  for (const d of uniqueDeliverables) {
    const arr = deliverablesByTask.get(d.taskId) ?? [];
    arr.push(d);
    deliverablesByTask.set(d.taskId, arr);
  }

  const commitmentTaskIds = new Set<string>([
    ...eligibleTasks.map((et) => et.task.taskId),
    ...Array.from(deliverablesByTask.keys()),
  ]);

  if (commitmentTaskIds.size === 0 && uniqueDeliverables.length === 0) {
    return {
      resultStatus: "INSUFFICIENT_DATA",
      finalScore: null,
      metrics: input.formulaMetrics.map((m) => ({
        metricDefinitionId: m.metricDefinitionId,
        metricCode: m.metricCode,
        metricName: m.metricName,
        rawValue: 0,
        normalizedScore: 0,
        weightSnapshot: m.weight,
        weightedScore: 0,
        evidenceSummary: {
          status: "INSUFFICIENT_DATA",
          reason: "No eligible assigned leaf tasks or deliverables found in reporting period.",
        },
      })),
      calculationEvidence: {
        status: "INSUFFICIENT_DATA",
        eligibleTaskCount: 0,
        deliverableCommitmentsCount: 0,
        approvedDeliverablesCount: 0,
      },
    };
  }

  // Metric A: APPROVED_DELIVERABLE_COMPLETION (40%)
  // A commitment counts as approved ONLY if at least one deliverable for that task has status === 'APPROVED'.
  let approvedCommitments = 0;
  const approvedDeliverableIds: string[] = [];
  const pendingOrUnapprovedDeliverableIds: string[] = [];

  for (const taskId of commitmentTaskIds) {
    const taskDeliverables = deliverablesByTask.get(taskId) ?? [];
    const approvedForTask = taskDeliverables.find((d) => d.status === "APPROVED");
    if (approvedForTask) {
      approvedCommitments += 1;
      approvedDeliverableIds.push(approvedForTask.deliverableId);
    } else {
      for (const pending of taskDeliverables) {
        pendingOrUnapprovedDeliverableIds.push(pending.deliverableId);
      }
    }
  }
  const totalCommitments = commitmentTaskIds.size;
  const deliverableRawRatio = totalCommitments > 0 ? approvedCommitments / totalCommitments : 0;
  const deliverableScore = round2(clamp100(deliverableRawRatio * 100));

  // Metric B: ONTIME_TASK_COMPLETION (25%)
  // Weighted by developer contributionShare across eligible leaf tasks.
  let weightedTaskDenominator = 0;
  let weightedOnTimeNumerator = 0;
  let onTimeTaskCount = 0;
  let lateOrIncompleteTaskCount = 0;

  for (const et of eligibleTasks) {
    const shareWeight = et.effectiveShare > 0 ? et.effectiveShare / 100 : 1;
    weightedTaskDenominator += shareWeight;
    const isApprovedComplete =
      et.task.statusCode === "APPROVED_COMPLETED" && et.task.completedAt !== null;
    const completedOnTime =
      isApprovedComplete && et.task.completedAt!.getTime() <= endOfUtcDay(et.task.deadline).getTime();
    if (completedOnTime) {
      weightedOnTimeNumerator += shareWeight;
      onTimeTaskCount += 1;
    } else {
      lateOrIncompleteTaskCount += 1;
    }
  }
  const onTimeRawRatio =
    weightedTaskDenominator > 0
      ? weightedOnTimeNumerator / weightedTaskDenominator
      : deliverableRawRatio;
  const onTimeScore = round2(clamp100(onTimeRawRatio * 100));

  // Metric C: REVISION_REWORK_SCORE (20%)
  // Excludes revisions marked isDeveloperFault = false or caused by SCOPE_CHANGE / CLIENT_REQUEST
  // or on tasks with an approved scope change.
  const taskScopeFlagById = new Map(
    input.tasks.map((t) => [t.taskId, t.hasApprovedScopeChange]),
  );

  let developerCausedRevisions = 0;
  let scopeExcludedRevisions = 0;
  let reviewedCommitments = 0;

  for (const [, taskDeliverables] of deliverablesByTask) {
    let hadReview = false;
    for (const d of taskDeliverables) {
      const hasApprovedScope = taskScopeFlagById.get(d.taskId) ?? false;
      for (const rev of d.reviews) {
        hadReview = true;
        if (rev.decision !== "REVISION_REQUIRED") continue;
        const excludedByScope =
          !rev.isDeveloperFault ||
          rev.revisionCause === "SCOPE_CHANGE" ||
          rev.revisionCause === "CLIENT_REQUEST" ||
          hasApprovedScope;
        if (excludedByScope) {
          scopeExcludedRevisions += 1;
        } else {
          developerCausedRevisions += 1;
        }
      }
    }
    if (hadReview) reviewedCommitments += 1;
  }

  const reworkDenominator = Math.max(reviewedCommitments, approvedCommitments, 1);
  const reworkPenaltyPercent = (developerCausedRevisions / reworkDenominator) * 50;
  const revisionScore = round2(clamp100(100 - reworkPenaltyPercent));

  // Metric D: CANCELLATION_IMPACT (15%)
  // Uses ONLY Admin-approved cancellation responsibility allocations.
  const totalAllocatedResponsibilityShare = round2(
    input.approvedCancellations.reduce((s, c) => s + c.responsibilityShare, 0),
  );
  const cancellationScore = round2(clamp100(100 - totalAllocatedResponsibilityShare));

  const metricOutputs: ComputedMetricOutput[] = [];
  let totalWeightedScore = 0;

  for (const spec of input.formulaMetrics) {
    let rawValue = 0;
    let normalizedScore = 0;
    let evidenceSummary: Record<string, unknown> = {};

    switch (spec.metricCode) {
      case "APPROVED_DELIVERABLE_COMPLETION": {
        rawValue = round2(deliverableRawRatio * 100);
        normalizedScore = deliverableScore;
        evidenceSummary = {
          approvedCommitments,
          totalCommitments,
          approvedDeliverableIdsCount: approvedDeliverableIds.length,
          unapprovedDeliverableIdsCount: pendingOrUnapprovedDeliverableIds.length,
        };
        break;
      }
      case "ONTIME_TASK_COMPLETION": {
        rawValue = round2(onTimeRawRatio * 100);
        normalizedScore = onTimeScore;
        evidenceSummary = {
          eligibleLeafTasks: eligibleTasks.length,
          onTimeTaskCount,
          lateOrIncompleteTaskCount,
          weightedTaskDenominator: round2(weightedTaskDenominator),
          weightedOnTimeNumerator: round2(weightedOnTimeNumerator),
          fallbackToDeliverableRatio: weightedTaskDenominator === 0,
        };
        break;
      }
      case "REVISION_REWORK_SCORE": {
        rawValue = developerCausedRevisions;
        normalizedScore = revisionScore;
        evidenceSummary = {
          developerCausedRevisions,
          scopeExcludedRevisions,
          reviewedCommitments,
          reworkDenominator,
        };
        break;
      }
      case "CANCELLATION_IMPACT": {
        rawValue = totalAllocatedResponsibilityShare;
        normalizedScore = cancellationScore;
        evidenceSummary = {
          approvedCancellationsCount: input.approvedCancellations.length,
          totalAllocatedResponsibilityShare,
          cancellations: input.approvedCancellations.map((c) => ({
            cancellationCode: c.cancellationCode,
            share: c.responsibilityShare,
          })),
          note: "Analytical KPI attribution only; never a payroll/salary deduction.",
        };
        break;
      }
      default: {
        rawValue = 0;
        normalizedScore = 0;
        evidenceSummary = { note: "Unsupported metric code in Developer KPI formula." };
      }
    }

    const weightedScore = round2((normalizedScore * spec.weight) / 100);
    totalWeightedScore += weightedScore;
    metricOutputs.push({
      metricDefinitionId: spec.metricDefinitionId,
      metricCode: spec.metricCode,
      metricName: spec.metricName,
      rawValue,
      normalizedScore,
      weightSnapshot: spec.weight,
      weightedScore,
      evidenceSummary,
    });
  }

  return {
    resultStatus: "CALCULATED",
    finalScore: round2(clamp100(totalWeightedScore)),
    metrics: metricOutputs,
    calculationEvidence: {
      eligibleTaskCount: eligibleTasks.length,
      deliverableCommitmentsCount: totalCommitments,
      approvedDeliverablesCount: approvedDeliverableIds.length,
      onTimeTaskCount,
      lateOrIncompleteTaskCount,
      developerCausedRevisions,
      scopeExcludedRevisions,
      approvedCancellationCount: input.approvedCancellations.length,
      totalCancellationResponsibilityShare: totalAllocatedResponsibilityShare,
    },
  };
}
