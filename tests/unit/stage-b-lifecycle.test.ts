import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  assignProjectMemberSchema,
  calculateWeightedProjectProgress,
  createScopeChangeSchema,
  isCanonicalTaskStatusCode,
  isValidDeliverableReviewDecision,
  isValidProjectStatusTransition,
  launchProjectSchema,
  recordClientApprovalSchema,
  TASK_STATUS_PROGRESS_MAP,
  validateTaskContributionShares,
  validateTaskStatusTransition,
} from "@/modules/projects";
import { createMilestoneSchema } from "@/modules/milestones";
import { assignTaskDevelopersSchema, createTaskSchema, transitionTaskStatusSchema } from "@/modules/tasks";
import { reviewDeliverableSchema, submitDeliverableSchema } from "@/modules/deliverables";

describe("Stage B Project Launch, Assignment & Execution Lifecycle", () => {
  it("matches approved task status progress percentages and excludes parent tasks from weighted progress", () => {
    expect(TASK_STATUS_PROGRESS_MAP).toEqual({
      TODO: 0,
      IN_PROGRESS: 50,
      SUBMITTED_UNDER_REVIEW: 80,
      REVISION_REQUIRED: 50,
      APPROVED_COMPLETED: 100,
      BLOCKED: 0,
    });
    expect(isCanonicalTaskStatusCode("SUBMITTED_UNDER_REVIEW")).toBe(true);
    expect(isCanonicalTaskStatusCode("DONE")).toBe(false);

    // Parent task p1 has children c1 & c2 -> p1 MUST be excluded to prevent double-counting.
    // Remaining leaf tasks: c1 (w=3, p=100 -> 300), c2 (w=2, p=50 -> 100), s1 (w=5, p=80 -> 400)
    // Total weight = 10; weighted sum = 800; progress = 80%
    const progress = calculateWeightedProjectProgress([
      { id: "p1", parentTaskId: null, weight: 10, progressPercent: 99 },
      { id: "c1", parentTaskId: "p1", weight: 3, progressPercent: 100 },
      { id: "c2", parentTaskId: "p1", weight: 2, progressPercent: 50 },
      { id: "s1", parentTaskId: null, weight: 5, progressPercent: 80 },
    ]);
    expect(progress).toBe(80);
    expect(calculateWeightedProjectProgress([])).toBe(0);
  });

  it("enforces dynamic task developer contribution share rules (total 100%, positive, no duplicates)", () => {
    const dev1 = randomUUID();
    const dev2 = randomUUID();
    const dev3 = randomUUID();

    // Unassigned allowed
    expect(validateTaskContributionShares([])).toEqual({ valid: true, totalPercent: 0 });

    // Single developer 100%
    expect(
      validateTaskContributionShares([{ employeeId: dev1, contributionShare: 100 }]),
    ).toEqual({ valid: true, totalPercent: 100 });

    // Dynamic 70 / 30 and 33.33 / 33.33 / 33.34 splits
    expect(
      validateTaskContributionShares([
        { employeeId: dev1, contributionShare: 70 },
        { employeeId: dev2, contributionShare: 30 },
      ]),
    ).toEqual({ valid: true, totalPercent: 100 });

    expect(
      validateTaskContributionShares([
        { employeeId: dev1, contributionShare: 33.33 },
        { employeeId: dev2, contributionShare: 33.33 },
        { employeeId: dev3, contributionShare: 33.34 },
      ]),
    ).toEqual({ valid: true, totalPercent: 100 });

    // Rejects under-allocation (99%), over-allocation (101%), 0%, negative, duplicates, and >2 decimal precision
    expect(
      validateTaskContributionShares([
        { employeeId: dev1, contributionShare: 60 },
        { employeeId: dev2, contributionShare: 39 },
      ]).valid,
    ).toBe(false);

    expect(
      validateTaskContributionShares([
        { employeeId: dev1, contributionShare: 60 },
        { employeeId: dev2, contributionShare: 41 },
      ]).valid,
    ).toBe(false);

    expect(
      validateTaskContributionShares([{ employeeId: dev1, contributionShare: 0 }]).valid,
    ).toBe(false);

    expect(
      validateTaskContributionShares([
        { employeeId: dev1, contributionShare: 50 },
        { employeeId: dev1, contributionShare: 50 },
      ]).valid,
    ).toBe(false);

    expect(
      validateTaskContributionShares([
        { employeeId: dev1, contributionShare: 50.125 },
        { employeeId: dev2, contributionShare: 49.875 },
      ]).valid,
    ).toBe(false);
  });

  it("separates developer vs PM task transition permissions and validates project/deliverable lifecycles", () => {
    // Developer can move TODO -> IN_PROGRESS -> SUBMITTED_UNDER_REVIEW, cannot approve or demand revision
    expect(
      validateTaskStatusTransition({
        fromStatus: "TODO",
        toStatus: "IN_PROGRESS",
        canManageTasks: false,
      }).allowed,
    ).toBe(true);
    expect(
      validateTaskStatusTransition({
        fromStatus: "SUBMITTED_UNDER_REVIEW",
        toStatus: "APPROVED_COMPLETED",
        canManageTasks: false,
      }).allowed,
    ).toBe(false);

    // PM can approve or request revision
    expect(
      validateTaskStatusTransition({
        fromStatus: "SUBMITTED_UNDER_REVIEW",
        toStatus: "APPROVED_COMPLETED",
        canManageTasks: true,
      }).allowed,
    ).toBe(true);
    expect(
      validateTaskStatusTransition({
        fromStatus: "SUBMITTED_UNDER_REVIEW",
        toStatus: "REVISION_REQUIRED",
        canManageTasks: true,
      }).allowed,
    ).toBe(true);

    // Project lifecycle checks
    expect(isValidProjectStatusTransition("LAUNCHED", "ASSIGNED")).toBe(true);
    expect(isValidProjectStatusTransition("DELIVERED", "IN_PROGRESS")).toBe(false);

    // Deliverable reviews
    expect(isValidDeliverableReviewDecision("SUBMITTED", "APPROVED")).toBe(true);
    expect(isValidDeliverableReviewDecision("APPROVED", "REVISION_REQUIRED")).toBe(false);
  });

  it("validates Stage B Zod input schemas cleanly", () => {
    expect(
      launchProjectSchema.safeParse({
        dealId: randomUUID(),
        title: "B2B SaaS Launch",
        description: "End to end web application implementation for client.",
        priority: "HIGH",
        launchDate: "2026-12-13",
        deadline: "2027-01-31",
        projectManagerEmployeeId: randomUUID(),
        salesManagerEmployeeId: randomUUID(),
      }).success,
    ).toBe(true);

    // Rejects deadline before launch date
    expect(
      launchProjectSchema.safeParse({
        dealId: randomUUID(),
        title: "Invalid Dates",
        description: "Deadline before launch date check.",
        priority: "MEDIUM",
        launchDate: "2026-12-20",
        deadline: "2026-12-10",
        projectManagerEmployeeId: randomUUID(),
        salesManagerEmployeeId: randomUUID(),
      }).success,
    ).toBe(false);

    expect(
      assignProjectMemberSchema.safeParse({
        employeeId: randomUUID(),
        assignmentRole: "PRIMARY_DEVELOPER",
      }).success,
    ).toBe(true);

    expect(
      assignTaskDevelopersSchema.safeParse({
        assignments: [
          { employeeId: randomUUID(), contributionShare: 70 },
          { employeeId: randomUUID(), contributionShare: 30 },
        ],
      }).success,
    ).toBe(true);

    expect(
      createMilestoneSchema.safeParse({
        projectId: randomUUID(),
        title: "Phase 1 Foundation",
        startDate: "2026-12-14",
        deadline: "2026-12-24",
      }).success,
    ).toBe(true);

    expect(
      createTaskSchema.safeParse({
        projectId: randomUUID(),
        title: "Implement JWT Auth",
        description: "Build authentication backend service.",
        weight: 5,
        deadline: "2026-12-20",
      }).success,
    ).toBe(true);

    expect(
      transitionTaskStatusSchema.safeParse({
        statusCode: "BLOCKED",
        blockerReason: "Waiting on third-party sandbox credentials",
      }).success,
    ).toBe(true);

    expect(
      submitDeliverableSchema.safeParse({
        taskId: randomUUID(),
        title: "Staging Build v1.0",
        description: "Deployed staging environment and API documentation.",
        deliverableType: "DEPLOYMENT",
        referenceUrl: "https://staging.example.com",
      }).success,
    ).toBe(true);

    expect(
      reviewDeliverableSchema.safeParse({
        decision: "APPROVED",
        reviewType: "INTERNAL_REVIEW",
        feedback: "Meets acceptance criteria.",
      }).success,
    ).toBe(true);

    expect(
      createScopeChangeSchema.safeParse({
        changeSource: "CLIENT_REQUEST",
        changeReason: "Add multi-currency invoicing export",
        items: [
          {
            changeType: "FEATURE_ADDITION",
            oldValue: "USD only",
            proposedValue: "USD + EUR + GBP",
          },
        ],
      }).success,
    ).toBe(true);

    expect(
      recordClientApprovalSchema.safeParse({
        clientContactId: randomUUID(),
        approvalStatus: "APPROVED",
        approvalReference: "EMAIL-2026-12-13",
      }).success,
    ).toBe(true);
  });
});
