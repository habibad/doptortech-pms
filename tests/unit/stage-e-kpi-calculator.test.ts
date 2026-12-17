import { describe, expect, it } from "vitest";
import {
  computeDeveloperKpiMetrics,
  type FormulaMetricSpec,
} from "@/modules/performance/services/developer-kpi-calculator";
import { upsertResponsibilityAllocationsSchema } from "@/modules/cancellations/validators/cancellation.validators";
import { transitionRefundSchema } from "@/modules/refunds/validators/refund.validators";

const DEVELOPER_FORMULA_METRICS: FormulaMetricSpec[] = [
  {
    metricDefinitionId: "00000000-0000-0000-0000-000000000001",
    metricCode: "APPROVED_DELIVERABLE_COMPLETION",
    metricName: "Approved Deliverable Completion",
    weight: 40,
  },
  {
    metricDefinitionId: "00000000-0000-0000-0000-000000000002",
    metricCode: "ONTIME_TASK_COMPLETION",
    metricName: "On-time Task Completion",
    weight: 25,
  },
  {
    metricDefinitionId: "00000000-0000-0000-0000-000000000003",
    metricCode: "REVISION_REWORK_SCORE",
    metricName: "Revision / Rework Score",
    weight: 20,
  },
  {
    metricDefinitionId: "00000000-0000-0000-0000-000000000004",
    metricCode: "CANCELLATION_IMPACT",
    metricName: "Responsibility-Based Cancellation Impact",
    weight: 15,
  },
];

const PERIOD_START = new Date("2026-11-01T00:00:00.000Z");
const PERIOD_END = new Date("2026-11-30T00:00:00.000Z");
const DEV_ID = "11111111-1111-4111-8111-111111111111";

describe("Stage E Unit Tests — Developer KPI Calculator & Validators", () => {
  it("computes weighted 40/25/20/15 Developer KPI without a separate QA Pass Rate metric", () => {
    const result = computeDeveloperKpiMetrics({
      employeeId: DEV_ID,
      periodStart: PERIOD_START,
      periodEnd: PERIOD_END,
      formulaMetrics: DEVELOPER_FORMULA_METRICS,
      tasks: [
        // Parent task should NOT be double-counted alongside leaf task
        {
          taskId: "t-parent",
          taskCode: "TSK-P",
          projectId: "p-1",
          deadline: new Date("2026-11-10T00:00:00.000Z"),
          statusCode: "IN_PROGRESS",
          completedAt: null,
          isParentTask: true,
          hasApprovedScopeChange: false,
          assignments: [
            {
              employeeId: DEV_ID,
              contributionShare: 100,
              assignedAt: new Date("2026-11-02T00:00:00.000Z"),
              endedAt: null,
            },
          ],
        },
        // Leaf task 1: on-time, 60% share, approved deliverable
        {
          taskId: "t-1",
          taskCode: "TSK-1",
          projectId: "p-1",
          deadline: new Date("2026-11-15T00:00:00.000Z"),
          statusCode: "APPROVED_COMPLETED",
          completedAt: new Date("2026-11-14T10:00:00.000Z"),
          isParentTask: false,
          hasApprovedScopeChange: false,
          assignments: [
            {
              employeeId: DEV_ID,
              contributionShare: 60,
              assignedAt: new Date("2026-11-02T00:00:00.000Z"),
              endedAt: null,
            },
          ],
        },
        // Leaf task 2: late, 40% share, deliverable still UNDER_REVIEW (not approved)
        {
          taskId: "t-2",
          taskCode: "TSK-2",
          projectId: "p-1",
          deadline: new Date("2026-11-20T00:00:00.000Z"),
          statusCode: "APPROVED_COMPLETED",
          completedAt: new Date("2026-11-22T10:00:00.000Z"),
          isParentTask: false,
          hasApprovedScopeChange: false,
          assignments: [
            {
              employeeId: DEV_ID,
              contributionShare: 40,
              assignedAt: new Date("2026-11-02T00:00:00.000Z"),
              endedAt: null,
            },
          ],
        },
      ],
      deliverables: [
        // Two deliverables on t-1 where only one is APPROVED — deduplicated per task commitment
        {
          deliverableId: "d-1a",
          taskId: "t-1",
          projectId: "p-1",
          status: "REVISION_REQUIRED",
          submittedAt: new Date("2026-11-10T00:00:00.000Z"),
          approvedAt: null,
          reviews: [
            {
              decision: "REVISION_REQUIRED",
              revisionCause: "DEVELOPER_DEFECT",
              isDeveloperFault: true,
              reviewedAt: new Date("2026-11-11T00:00:00.000Z"),
            },
          ],
        },
        {
          deliverableId: "d-1b",
          taskId: "t-1",
          projectId: "p-1",
          status: "APPROVED",
          submittedAt: new Date("2026-11-13T00:00:00.000Z"),
          approvedAt: new Date("2026-11-14T00:00:00.000Z"),
          reviews: [
            {
              decision: "APPROVED",
              revisionCause: null,
              isDeveloperFault: false,
              reviewedAt: new Date("2026-11-14T00:00:00.000Z"),
            },
          ],
        },
        // Deliverable on t-2 is UNDER_REVIEW -> MUST NOT count as approved
        {
          deliverableId: "d-2a",
          taskId: "t-2",
          projectId: "p-1",
          status: "UNDER_REVIEW",
          submittedAt: new Date("2026-11-19T00:00:00.000Z"),
          approvedAt: null,
          reviews: [
            {
              decision: "REVISION_REQUIRED",
              revisionCause: "SCOPE_CHANGE",
              isDeveloperFault: false,
              reviewedAt: new Date("2026-11-19T12:00:00.000Z"),
            },
          ],
        },
      ],
      approvedCancellations: [
        {
          cancellationId: "c-1",
          cancellationCode: "CAN-2026-TEST01",
          projectId: "p-2",
          projectCode: "PRJ-2026-TEST02",
          responsibilityShare: 40,
          approvedAt: new Date("2026-11-25T00:00:00.000Z"),
        },
      ],
    });

    expect(result.resultStatus).toBe("CALCULATED");
    expect(result.metrics.map((m) => m.metricCode)).toEqual([
      "APPROVED_DELIVERABLE_COMPLETION",
      "ONTIME_TASK_COMPLETION",
      "REVISION_REWORK_SCORE",
      "CANCELLATION_IMPACT",
    ]);
    expect(result.metrics.find((m) => m.metricCode === "QA_PASS_RATE")).toBeUndefined();

    // Deliverables: 1 approved commitment / 2 task commitments = 50% -> weight 40% => 20.00
    const deliv = result.metrics[0]!;
    expect(deliv.normalizedScore).toBe(50);
    expect(deliv.weightedScore).toBe(20);

    // On-time weighted by contributionShare: 0.6 / (0.6 + 0.4) = 60% -> weight 25% => 15.00
    const ontime = result.metrics[1]!;
    expect(ontime.normalizedScore).toBe(60);
    expect(ontime.weightedScore).toBe(15);

    // Rework: 1 developer-fault revision across 2 reviewed commitments -> 100 - (1/2 * 50) = 75 -> weight 20% => 15.00
    // (SCOPE_CHANGE revision on d-2a is properly excluded!)
    const rework = result.metrics[2]!;
    expect(rework.rawValue).toBe(1);
    expect(rework.normalizedScore).toBe(75);
    expect(rework.weightedScore).toBe(15);

    // Cancellation impact: 100 - 40 = 60 -> weight 15% => 9.00
    const cancel = result.metrics[3]!;
    expect(cancel.normalizedScore).toBe(60);
    expect(cancel.weightedScore).toBe(9);

    expect(result.finalScore).toBe(59);
  });

  it("does not penalize a developer who was unassigned before task completion, and returns INSUFFICIENT_DATA when empty", () => {
    const emptyResult = computeDeveloperKpiMetrics({
      employeeId: DEV_ID,
      periodStart: PERIOD_START,
      periodEnd: PERIOD_END,
      formulaMetrics: DEVELOPER_FORMULA_METRICS,
      tasks: [
        // Developer assignment ended Nov 5, task completed late Nov 25 by someone else -> excluded
        {
          taskId: "t-reassigned",
          taskCode: "TSK-R1",
          projectId: "p-1",
          deadline: new Date("2026-11-20T00:00:00.000Z"),
          statusCode: "APPROVED_COMPLETED",
          completedAt: new Date("2026-11-25T00:00:00.000Z"),
          isParentTask: false,
          hasApprovedScopeChange: false,
          assignments: [
            {
              employeeId: DEV_ID,
              contributionShare: 100,
              assignedAt: new Date("2026-11-01T00:00:00.000Z"),
              endedAt: new Date("2026-11-05T00:00:00.000Z"),
            },
          ],
        },
      ],
      deliverables: [],
      approvedCancellations: [],
    });

    expect(emptyResult.resultStatus).toBe("INSUFFICIENT_DATA");
    expect(emptyResult.finalScore).toBeNull();
  });

  it("enforces responsibility allocation rules (0 < share <= 100, 2 decimals, unique employee, exact 100.00%)", () => {
    const empA = "11111111-1111-4111-8111-111111111111";
    const empB = "22222222-2222-4222-8222-222222222222";
    const empC = "33333333-3333-4333-8333-333333333333";

    expect(
      upsertResponsibilityAllocationsSchema.safeParse({
        allocations: [
          { employeeId: empA, responsibilityShare: 33.33, justification: "Primary missed integration milestone." },
          { employeeId: empB, responsibilityShare: 33.33, justification: "Delayed dependency handoff." },
          { employeeId: empC, responsibilityShare: 33.34, justification: "Incomplete client scope alignment." },
        ],
      }).success,
    ).toBe(true);

    expect(
      upsertResponsibilityAllocationsSchema.safeParse({
        allocations: [
          { employeeId: empA, responsibilityShare: 60, justification: "Primary owner." },
          { employeeId: empB, responsibilityShare: 30, justification: "Secondary owner." },
        ],
      }).success,
    ).toBe(false);

    expect(
      upsertResponsibilityAllocationsSchema.safeParse({
        allocations: [
          { employeeId: empA, responsibilityShare: 50, justification: "First entry." },
          { employeeId: empA, responsibilityShare: 50, justification: "Duplicate employee." },
        ],
      }).success,
    ).toBe(false);

    expect(
      upsertResponsibilityAllocationsSchema.safeParse({
        allocations: [
          { employeeId: empA, responsibilityShare: 50.123, justification: "Too many decimals." },
          { employeeId: empB, responsibilityShare: 49.877, justification: "Too many decimals." },
        ],
      }).success,
    ).toBe(false);
  });

  it("validates refund transition requirements (payment reference on PROCESS, notes on FAILED/REJECT)", () => {
    expect(
      transitionRefundSchema.safeParse({
        action: "PROCESS",
        paymentMethod: "WIRE_TRANSFER",
        paymentReference: "WIRE-99881",
      }).success,
    ).toBe(true);

    expect(
      transitionRefundSchema.safeParse({
        action: "PROCESS",
        paymentMethod: "WIRE_TRANSFER",
        paymentReference: "",
      }).success,
    ).toBe(false);

    expect(
      transitionRefundSchema.safeParse({
        action: "MARK_FAILED",
        notes: "No",
      }).success,
    ).toBe(false);
  });
});
