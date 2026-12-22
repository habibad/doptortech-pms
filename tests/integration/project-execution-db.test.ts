import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { RoleCode, type PrismaClient } from "@/generated/prisma/client";
import { requireDatabaseUrl } from "@/lib/env";
import { BadRequestError, ConflictError, ForbiddenError } from "@/lib/errors";
import { addClientContact, createClient } from "@/modules/clients/services/client.service";
import { createQuery } from "@/modules/clients/services/query.service";
import { reviewDeliverable, submitDeliverable } from "@/modules/deliverables/services/deliverable.service";
import { createMilestone, reorderMilestones } from "@/modules/milestones/services/milestone.service";
import { assignProjectMember } from "@/modules/projects/services/assignment.service";
import {
  getProjectLaunchQueue,
  launchProjectFromDeal,
} from "@/modules/projects/services/project-launch.service";
import {
  confirmProjectDelivery,
  createProjectUpdate,
  createSalesBriefVersion,
  getProjectDetail,
  listProjects,
  recordClientApproval,
  verifySalesBrief,
} from "@/modules/projects/services/project.service";
import {
  createScopeChangeRequest,
  reviewScopeChangeRequest,
} from "@/modules/projects/services/scope-change.service";
import { convertQueryToDeal } from "@/modules/sales/services/deal.service";
import { createProposal } from "@/modules/sales/services/proposal.service";
import {
  assignTaskDevelopers,
  createTask,
  getTaskDetail,
  transitionTaskStatus,
} from "@/modules/tasks/services/task.service";
import { createUserSession, hashPassword, validateSessionToken } from "@/server/auth";
import { createPrismaClient } from "@/server/database/prisma-client";
import { resolveAuthorizationContext, type AuthorizationContext } from "@/server/security";
import { createServiceContext } from "@/server/services/base-service";

const TEST_DOMAIN = "stage24b-execution-db.doptortech.local";

describe("Stage 2.4B PostgreSQL Project Launch, Assignment & Execution Integration", () => {
  let prisma: PrismaClient;
  const originalSmtpHost = process.env.SMTP_HOST;
  const originalSmtpFrom = process.env.SMTP_FROM;
  const createdUserIds: string[] = [];
  const createdClientIds: string[] = [];
  const createdQueryIds: string[] = [];
  const createdProjectIds: string[] = [];

  async function seedActor(roleCode: RoleCode): Promise<{
    userId: string;
    employeeId: string;
    auth: AuthorizationContext;
  }> {
    const suffix = randomUUID().slice(0, 8);
    const email = `exec-${roleCode.toLowerCase()}-${suffix}@${TEST_DOMAIN}`;
    const passwordHash = await hashPassword("ExecTestPass123!");
    const role = await prisma.role.findUniqueOrThrow({ where: { code: roleCode } });
    const dept = await prisma.department.findFirstOrThrow({ where: { isActive: true } });

    const created = await prisma.user.create({
      data: {
        name: `Exec ${roleCode} ${suffix}`,
        email,
        passwordHash,
        isActive: true,
        userRoles: { create: { roleId: role.id } },
        employee: {
          create: {
            departmentId: dept.id,
            designation: `${roleCode} Tester`,
            employmentType: "FULL_TIME",
            joinedAt: new Date(),
            isActive: true,
          },
        },
      },
      include: { employee: true },
    });

    createdUserIds.push(created.id);
    const session = await createUserSession(prisma, { userId: created.id });
    const validated = await validateSessionToken(prisma, session.rawToken);
    if (!validated) throw new Error("Expected valid session for test actor.");
    const auth = await resolveAuthorizationContext(prisma, validated);

    return { userId: created.id, employeeId: created.employee!.id, auth };
  }

  async function cleanupExecutionTestData(
    projectIds: string[],
    clientIds: string[],
    queryIds: string[],
    userIds: string[],
  ) {
    const staleProjects = await prisma.project.findMany({
      where: { client: { companyName: { startsWith: "StageB Tech" } } },
      select: { id: true },
    });
    const allProjectIds = Array.from(new Set([...projectIds, ...staleProjects.map((p) => p.id)]));

    const staleClients = await prisma.client.findMany({
      where: { companyName: { startsWith: "StageB Tech" } },
      select: { id: true },
    });
    const allClientIds = Array.from(new Set([...clientIds, ...staleClients.map((c) => c.id)]));

    const staleUsers = await prisma.user.findMany({
      where: { email: { endsWith: TEST_DOMAIN } },
      select: { id: true },
    });
    const allUserIds = Array.from(new Set([...userIds, ...staleUsers.map((u) => u.id)]));

    const staleQueries = allClientIds.length
      ? await prisma.clientQuery.findMany({
          where: { clientId: { in: allClientIds } },
          select: { id: true },
        })
      : [];
    const allQueryIds = Array.from(new Set([...queryIds, ...staleQueries.map((q) => q.id)]));

    const dealRows = allQueryIds.length
      ? await prisma.deal.findMany({
          where: { queryId: { in: allQueryIds } },
          select: { id: true },
        })
      : [];
    const dealIds = dealRows.map((d) => d.id);

    if (allProjectIds.length > 0) {
      await prisma.project.updateMany({
        where: { id: { in: allProjectIds } },
        data: { verifiedSalesBriefId: null },
      });
      await prisma.deliverableReview.deleteMany({
        where: { deliverable: { projectId: { in: allProjectIds } } },
      });
      await prisma.deliverable.deleteMany({
        where: { projectId: { in: allProjectIds } },
      });
      await prisma.taskComment.deleteMany({
        where: { task: { projectId: { in: allProjectIds } } },
      });
      await prisma.taskStatusHistory.deleteMany({
        where: { task: { projectId: { in: allProjectIds } } },
      });
      await prisma.taskAssignment.deleteMany({
        where: { task: { projectId: { in: allProjectIds } } },
      });
      await prisma.projectUpdate.deleteMany({
        where: { projectId: { in: allProjectIds } },
      });
      await prisma.task.deleteMany({
        where: { projectId: { in: allProjectIds } },
      });
      await prisma.milestone.deleteMany({
        where: { projectId: { in: allProjectIds } },
      });
      await prisma.projectScopeItem.deleteMany({
        where: { scopeVersion: { projectId: { in: allProjectIds } } },
      });
      await prisma.projectScopeVersion.deleteMany({
        where: { projectId: { in: allProjectIds } },
      });
      await prisma.scopeChangeItem.deleteMany({
        where: { changeRequest: { projectId: { in: allProjectIds } } },
      });
      await prisma.scopeChangeRequest.deleteMany({
        where: { projectId: { in: allProjectIds } },
      });
      await prisma.projectActivity.deleteMany({
        where: { projectId: { in: allProjectIds } },
      });
      await prisma.projectStatusHistory.deleteMany({
        where: { projectId: { in: allProjectIds } },
      });
      await prisma.projectAssignment.deleteMany({
        where: { projectId: { in: allProjectIds } },
      });
      await prisma.projectService.deleteMany({
        where: { projectId: { in: allProjectIds } },
      });
      await prisma.projectSalesBrief.deleteMany({
        where: { projectId: { in: allProjectIds } },
      });
      await prisma.notification.deleteMany({
        where: { projectId: { in: allProjectIds } },
      });
      await prisma.project.deleteMany({
        where: { id: { in: allProjectIds } },
      });
    }

    if (allUserIds.length > 0 || allClientIds.length > 0 || allQueryIds.length > 0) {
      await prisma.auditLog.deleteMany({
        where: {
          OR: [
            { actorId: { in: allUserIds } },
            {
              entityId: {
                in: [...allClientIds, ...allQueryIds, ...dealIds, ...allProjectIds],
              },
            },
          ],
        },
      });
    }

    if (dealIds.length > 0) {
      await prisma.dealService.deleteMany({ where: { dealId: { in: dealIds } } });
      await prisma.deal.deleteMany({ where: { id: { in: dealIds } } });
    }
    if (allQueryIds.length > 0) {
      await prisma.clientInteraction.deleteMany({ where: { queryId: { in: allQueryIds } } });
      await prisma.proposal.deleteMany({ where: { queryId: { in: allQueryIds } } });
      await prisma.clientQuery.deleteMany({ where: { id: { in: allQueryIds } } });
    }
    if (allClientIds.length > 0) {
      await prisma.clientInteraction.deleteMany({ where: { clientId: { in: allClientIds } } });
      await prisma.clientContact.deleteMany({ where: { clientId: { in: allClientIds } } });
      await prisma.client.deleteMany({ where: { id: { in: allClientIds } } });
    }
    if (allUserIds.length > 0) {
      await prisma.notification.deleteMany({ where: { userId: { in: allUserIds } } });
      await prisma.userSession.deleteMany({ where: { userId: { in: allUserIds } } });
      await prisma.employee.deleteMany({ where: { userId: { in: allUserIds } } });
      await prisma.user.deleteMany({ where: { id: { in: allUserIds } } });
    }
  }

  beforeAll(async () => {
    delete process.env.SMTP_HOST;
    delete process.env.SMTP_FROM;
    prisma = createPrismaClient(requireDatabaseUrl());
    await cleanupExecutionTestData([], [], [], []);
  });

  afterAll(async () => {
    if (originalSmtpHost === undefined) delete process.env.SMTP_HOST;
    else process.env.SMTP_HOST = originalSmtpHost;
    if (originalSmtpFrom === undefined) delete process.env.SMTP_FROM;
    else process.env.SMTP_FROM = originalSmtpFrom;
    await cleanupExecutionTestData(
      createdProjectIds,
      createdClientIds,
      createdQueryIds,
      createdUserIds,
    );
    await prisma.$disconnect();
  });

  it(
    "enforces full Stage B workflow, dynamic task contribution splits, RBAC boundaries, and DB triggers",
    async () => {
    const assigner = await seedActor("PROJECT_ASSIGNER");
    const pm = await seedActor("PROJECT_MANAGER");
    const sm = await seedActor("SALES_MANAGER");
    const salesMember = await seedActor("SALES_MEMBER");
    const dev1 = await seedActor("DEVELOPER");
    const dev2 = await seedActor("DEVELOPER");
    const dev3 = await seedActor("DEVELOPER");
    const dev4 = await seedActor("DEVELOPER");

    const assignerCtx = createServiceContext(assigner.auth);
    const pmCtx = createServiceContext(pm.auth);
    const smCtx = createServiceContext(sm.auth);
    const salesCtx = createServiceContext(salesMember.auth);
    const dev1Ctx = createServiceContext(dev1.auth);
    const dev3Ctx = createServiceContext(dev3.auth);

    // 1. Seed CRM Pipeline -> Confirmed Deal + Lost Deal
    const leadSource = await prisma.leadSource.findFirstOrThrow({ where: { isActive: true } });
    const service = await prisma.service.findFirstOrThrow({ where: { isActive: true } });

    const client = await createClient(prisma, smCtx, {
      companyName: `StageB Tech ${randomUUID().slice(0, 6)}`,
      country: "United States",
      clientType: "ENTERPRISE",
      status: "ACTIVE",
    });
    createdClientIds.push(client.id);

    const contact = await addClientContact(prisma, smCtx, client.id, {
      name: "Jordan Patel",
      email: `jordan-${randomUUID().slice(0, 6)}@stagebtech.example`,
      designation: "VP Engineering",
      isPrimary: true,
    });

    const queryWon = await createQuery(prisma, smCtx, {
      clientId: client.id,
      leadSourceId: leadSource.id,
      subject: "Core FinTech Platform",
      requirements: "Multi-tenant portal with audit and milestone tracking.",
      estimatedBudget: 28000,
      currency: "USD",
      serviceIds: [service.id],
    });
    createdQueryIds.push(queryWon.id);

    const proposal = await createProposal(prisma, smCtx, {
      queryId: queryWon.id,
      currency: "USD",
      sendImmediately: true,
      items: [
        {
          serviceId: service.id,
          scopeDescription: "Full stack platform & QA staging",
          amount: 28000,
        },
      ],
    });

    const confirmedDeal = await convertQueryToDeal(prisma, smCtx, {
      queryId: queryWon.id,
      outcome: "CONFIRMED",
      acceptedProposalId: proposal.id,
      confirmedBudget: 28000,
      currency: "USD",
    });

    const queryLost = await createQuery(prisma, smCtx, {
      clientId: client.id,
      leadSourceId: leadSource.id,
      subject: "Lost Deal Opportunity",
      requirements: "Out of budget scope.",
      estimatedBudget: 5000,
      currency: "USD",
      serviceIds: [service.id],
    });
    createdQueryIds.push(queryLost.id);

    const lostDeal = await convertQueryToDeal(prisma, smCtx, {
      queryId: queryLost.id,
      outcome: "LOST",
      lossReason: "Client paused project",
    });

    // 2. Launch Queue & Strict Launch Validation
    await expect(getProjectLaunchQueue(prisma, dev1Ctx)).rejects.toThrow(ForbiddenError);
    await expect(
      launchProjectFromDeal(prisma, pmCtx, {
        dealId: confirmedDeal.id,
        title: "Unauthorized PM Launch",
        description: "PM should not launch a deal.",
        priority: "MEDIUM",
        launchDate: "2026-12-13",
        deadline: "2027-02-28",
        projectManagerEmployeeId: pm.employeeId,
        salesManagerEmployeeId: sm.employeeId,
      }),
    ).rejects.toThrow(ForbiddenError);

    // Lost Deal rejected
    await expect(
      launchProjectFromDeal(prisma, assignerCtx, {
        dealId: lostDeal.id,
        title: "Cannot Launch Lost Deal",
        description: "Lost deal must fail launch check.",
        priority: "MEDIUM",
        launchDate: "2026-12-13",
        deadline: "2027-02-28",
        projectManagerEmployeeId: pm.employeeId,
        salesManagerEmployeeId: sm.employeeId,
      }),
    ).rejects.toThrow(ConflictError);

    // Project Assigner launches Confirmed Deal atomically with PM + SM
    const project = await launchProjectFromDeal(prisma, assignerCtx, {
      dealId: confirmedDeal.id,
      title: "Core FinTech Platform Delivery",
      description: "Full production web build with RBAC & audit logging.",
      priority: "HIGH",
      launchDate: "2026-12-13",
      deadline: "2027-02-28",
      projectManagerEmployeeId: pm.employeeId,
      salesManagerEmployeeId: sm.employeeId,
    });
    createdProjectIds.push(project.id);
    expect(project.status).toBe("LAUNCHED");
    expect(project.assignments.filter((a) => !a.endedAt)).toHaveLength(2);

    // Duplicate launch from same Confirmed Deal strictly rejected
    await expect(
      launchProjectFromDeal(prisma, assignerCtx, {
        dealId: confirmedDeal.id,
        title: "Duplicate Launch Attempt",
        description: "Must be rejected by unique deal index.",
        priority: "HIGH",
        launchDate: "2026-12-13",
        deadline: "2027-02-28",
        projectManagerEmployeeId: pm.employeeId,
        salesManagerEmployeeId: sm.employeeId,
      }),
    ).rejects.toThrow(ConflictError);

    // 3. Project Assignments & Authority Boundaries
    // Assigner & Developer CANNOT assign Developers
    await expect(
      assignProjectMember(prisma, assignerCtx, project.id, {
        employeeId: dev1.employeeId,
        assignmentRole: "PRIMARY_DEVELOPER",
      }),
    ).rejects.toThrow(ForbiddenError);
    await expect(
      assignProjectMember(prisma, dev1Ctx, project.id, {
        employeeId: dev2.employeeId,
        assignmentRole: "SECONDARY_DEVELOPER",
      }),
    ).rejects.toThrow(ForbiddenError);

    // PM assigns Primary, Secondary, and Additional Developers (and preserves replacement history)
    await assignProjectMember(prisma, pmCtx, project.id, {
      employeeId: dev1.employeeId,
      assignmentRole: "PRIMARY_DEVELOPER",
    });
    await assignProjectMember(prisma, pmCtx, project.id, {
      employeeId: dev2.employeeId,
      assignmentRole: "SECONDARY_DEVELOPER",
    });
    const afterAddDev = await assignProjectMember(prisma, pmCtx, project.id, {
      employeeId: dev3.employeeId,
      assignmentRole: "ADDITIONAL_DEVELOPER",
    });
    expect(afterAddDev.assignments.filter((a) => !a.endedAt).length).toBeGreaterThanOrEqual(5);

    // Reassign Secondary Developer to verify historical record is preserved with endedAt != null
    const reassigned = await assignProjectMember(prisma, pmCtx, project.id, {
      employeeId: dev4.employeeId,
      assignmentRole: "SECONDARY_DEVELOPER",
      assignmentReason: "Confirmed secondary pairing",
    });
    const endedSecondary = reassigned.assignments.filter(
      (a) => a.assignmentRole === "SECONDARY_DEVELOPER" && a.endedAt !== null,
    );
    expect(endedSecondary.length).toBeGreaterThanOrEqual(1);

    // Sales Manager assigns Sales Member
    await assignProjectMember(prisma, smCtx, project.id, {
      employeeId: salesMember.employeeId,
      assignmentRole: "SALES_MEMBER",
    });

    // Sales Member can list ALL agency projects; Developer scoped only to assigned projects
    const salesAll = await listProjects(prisma, salesCtx, { scope: "all" });
    expect(salesAll.items.some((p) => p.id === project.id)).toBe(true);
    await expect(listProjects(prisma, dev3Ctx, { scope: "all" })).rejects.toThrow(ForbiddenError);

    // 4. Versioned Initial Client Sales Brief & PostgreSQL Auto-Invalidation Trigger
    const withBriefV1 = await createSalesBriefVersion(prisma, salesCtx, project.id, {
      clientRequirements: "Build multi-tenant portal with audit exports.",
      agreedScope: "Auth, Projects, Deliverables & Reports",
      agreedBudget: "USD 28,000",
      clientCommitments: "Weekly Tuesday client check-in.",
      expectedDeliverables: "Production Next.js build & DB scripts",
    });
    const briefV1 = withBriefV1.salesBriefs[0]!;
    expect(briefV1.versionNumber).toBe(1);

    // Sales Member cannot verify their own/brief without `projects:verify_sales_brief`
    await expect(
      verifySalesBrief(prisma, salesCtx, project.id, briefV1.id),
    ).rejects.toThrow(ForbiddenError);

    const verifiedV1 = await verifySalesBrief(prisma, smCtx, project.id, briefV1.id);
    expect(verifiedV1.verifiedSalesBriefId).toBe(briefV1.id);
    expect(verifiedV1.verifiedBriefVersion).toBe(1);

    // Creating v2 automatically invalidates previous verification via PostgreSQL trigger!
    const withBriefV2 = await createSalesBriefVersion(prisma, salesCtx, project.id, {
      clientRequirements: "Build multi-tenant portal with audit exports + CSV download.",
      agreedScope: "Auth, Projects, Deliverables & CSV Exports",
      agreedBudget: "USD 28,000",
      clientCommitments: "Weekly Tuesday client check-in.",
    });
    expect(withBriefV2.verifiedSalesBriefId).toBeNull();
    const briefV2 = withBriefV2.salesBriefs.find((b) => b.versionNumber === 2)!;

    // 5. Milestones & Leaf-Task Weighted Progress + Sales Brief Gate
    const ms1 = await createMilestone(prisma, pmCtx, {
      projectId: project.id,
      title: "Phase 1 Core Backend",
      startDate: "2026-12-14",
      deadline: "2027-01-10",
    });
    const ms2 = await createMilestone(prisma, pmCtx, {
      projectId: project.id,
      title: "Phase 2 QA Staging",
      startDate: "2027-01-11",
      deadline: "2027-02-20",
    });
    const reordered = await reorderMilestones(prisma, pmCtx, {
      projectId: project.id,
      orderedMilestoneIds: [ms2.id, ms1.id],
    });
    expect(reordered.find((m) => m.id === ms2.id)?.displayOrder).toBe(1);
    expect(reordered.find((m) => m.id === ms1.id)?.displayOrder).toBe(2);

    // Parent task (weight 10) + 2 Leaf tasks (weights 4 and 6) -> Parent excluded from progress!
    const parentTask = await createTask(prisma, pmCtx, {
      projectId: project.id,
      milestoneId: ms1.id,
      title: "Architecture Epic",
      description: "Parent wrapper task that must not double count.",
      weight: 10,
      deadline: "2027-01-08",
    });
    const taskA = await createTask(prisma, pmCtx, {
      projectId: project.id,
      milestoneId: ms1.id,
      parentTaskId: parentTask.id,
      title: "Implement Database Schema",
      description: "Schema and SQL constraints",
      weight: 4,
      deadline: "2026-12-28",
      assignments: [
        { employeeId: dev1.employeeId, contributionShare: 70 },
        { employeeId: dev2.employeeId, contributionShare: 30 },
      ],
    });
    const taskB = await createTask(prisma, pmCtx, {
      projectId: project.id,
      milestoneId: ms1.id,
      parentTaskId: parentTask.id,
      title: "Implement API Endpoints",
      description: "Route handlers & Zod schemas",
      weight: 6,
      deadline: "2027-01-05",
      assignments: [{ employeeId: dev1.employeeId, contributionShare: 100 }],
    });

    // Dynamic Developer Contribution Share Rebalancing by PM
    const rebalancedTaskA = await assignTaskDevelopers(prisma, pmCtx, taskA.id, {
      assignments: [
        { employeeId: dev1.employeeId, contributionShare: 55.5 },
        { employeeId: dev2.employeeId, contributionShare: 44.5 },
      ],
    });
    expect(rebalancedTaskA.assignees).toHaveLength(2);
    expect(rebalancedTaskA.assignmentHistory.filter((a) => a.endedAt !== null)).toHaveLength(2);

    // Developer CANNOT rebalance/assign developers; Invalid sum rejected
    await expect(
      assignTaskDevelopers(prisma, dev1Ctx, taskA.id, {
        assignments: [{ employeeId: dev1.employeeId, contributionShare: 100 }],
      }),
    ).rejects.toThrow(ForbiddenError);
    await expect(
      assignTaskDevelopers(prisma, pmCtx, taskA.id, {
        assignments: [
          { employeeId: dev1.employeeId, contributionShare: 60 },
          { employeeId: dev2.employeeId, contributionShare: 30 },
        ],
      }),
    ).rejects.toThrow(BadRequestError);

    // Verify PostgreSQL deferred constraint trigger rejects broken SUM(contribution_share) != 100% directly!
    await expect(
      prisma.$transaction(async (tx) => {
        await tx.$executeRaw`UPDATE task_assignments SET contribution_share = 50 WHERE task_id = ${taskA.id}::uuid AND employee_id = ${dev1.employeeId}::uuid AND ended_at IS NULL`;
      }),
    ).rejects.toThrow(/100/);

    // Verify starting work BEFORE Sales Brief v2 is verified fails!
    await expect(
      transitionTaskStatus(prisma, dev1Ctx, taskA.id, { statusCode: "IN_PROGRESS" }),
    ).rejects.toThrow(ConflictError);

    // Verify Brief v2 -> now Developer can start work!
    const verifiedV2 = await verifySalesBrief(prisma, smCtx, project.id, briefV2.id);
    expect(verifiedV2.verifiedSalesBriefId).toBe(briefV2.id);

    // Task progress: IN_PROGRESS (50%) -> BLOCKED (preserves previousProgressPercent=50) -> IN_PROGRESS -> SUBMITTED_UNDER_REVIEW (80%)
    const startedTaskA = await transitionTaskStatus(prisma, dev1Ctx, taskA.id, {
      statusCode: "IN_PROGRESS",
    });
    expect(Number(startedTaskA.progressPercent)).toBe(50);

    const blockedTaskA = await transitionTaskStatus(prisma, dev1Ctx, taskA.id, {
      statusCode: "BLOCKED",
      blockerReason: "Waiting on test key",
    });
    expect(Number(blockedTaskA.progressPercent)).toBe(0);
    expect(Number(blockedTaskA.previousProgressPercent)).toBe(50);

    const resumedTaskA = await transitionTaskStatus(prisma, dev1Ctx, taskA.id, {
      statusCode: "IN_PROGRESS",
    });
    expect(Number(resumedTaskA.progressPercent)).toBe(50);

    // Submit deliverables (Developer submits -> PM reviews; self-approval blocked)
    const deliverableA = await submitDeliverable(prisma, dev1Ctx, {
      taskId: taskA.id,
      deliverableType: "CODE_PR",
      title: "DB Schema Migration PR",
      description: "PostgreSQL triggers and initial tables implemented.",
      referenceUrl: "https://github.com/doptortech/example/pull/1",
    });
    expect(deliverableA.status).toBe("SUBMITTED");

    await expect(
      reviewDeliverable(prisma, dev1Ctx, deliverableA.id, {
        decision: "APPROVED",
        reviewType: "INTERNAL_REVIEW",
        feedback: "Developer self review attempt",
      }),
    ).rejects.toThrow(ForbiddenError);

    const approvedDeliverableA = await reviewDeliverable(prisma, pmCtx, deliverableA.id, {
      decision: "APPROVED",
      reviewType: "INTERNAL_REVIEW",
      feedback: "Approved clean migration.",
    });
    expect(approvedDeliverableA.status).toBe("APPROVED");

    await transitionTaskStatus(prisma, pmCtx, taskA.id, { statusCode: "APPROVED_COMPLETED" });
    const loadedTaskA = await getTaskDetail(prisma, pmCtx, taskA.id);
    expect(loadedTaskA.statusCode).toBe("APPROVED_COMPLETED");
    expect(Number(loadedTaskA.progressPercent)).toBe(100);

    // Check weighted project progress: leaf taskA (w=4, p=100) + leaf taskB (w=6, p=0) -> 400 / 10 = 40%
    const midProject = await getProjectDetail(prisma, pmCtx, project.id);
    expect(Number(midProject.progressPercent)).toBe(40);

    // Start + Submit Deliverable + Approve Task B too -> Project reaches 100%, MUST NOT automatically become DELIVERED!
    await transitionTaskStatus(prisma, dev1Ctx, taskB.id, { statusCode: "IN_PROGRESS" });
    const deliverableB = await submitDeliverable(prisma, dev1Ctx, {
      taskId: taskB.id,
      deliverableType: "DEPLOYMENT",
      title: "API Staging Link",
      description: "Live API staging deployment.",
      referenceUrl: "https://staging.example.com",
    });
    await reviewDeliverable(prisma, pmCtx, deliverableB.id, {
      decision: "APPROVED",
      reviewType: "INTERNAL_REVIEW",
      feedback: "Verified API endpoints.",
    });
    await transitionTaskStatus(prisma, pmCtx, taskB.id, { statusCode: "APPROVED_COMPLETED" });
    const fullProgressProject = await getProjectDetail(prisma, pmCtx, project.id);
    expect(Number(fullProgressProject.progressPercent)).toBe(100);
    expect(fullProgressProject.status).not.toBe("DELIVERED");

    // 6. Controlled Scope Change Request + Weight Adjustment
    const withPendingScope = await createScopeChangeRequest(prisma, salesCtx, project.id, {
      changeSource: "CLIENT_REQUEST",
      changeReason: "Client added SSO login requirement",
      items: [
        {
          changeType: "FEATURE_ADDITION",
          oldValue: "Email/Password only",
          proposedValue: "Email/Password + Google OAuth",
        },
      ],
      taskWeightAdjustments: [{ taskId: taskA.id, newWeight: 14 }],
    });
    const pendingChange = withPendingScope.scopeChanges[0]!;
    expect(pendingChange.status).toBe("PENDING_REVIEW");
    // Unapproved scope change did NOT silently mutate task weight
    expect(Number((await getTaskDetail(prisma, pmCtx, taskA.id)).weight)).toBe(4);

    // PM approves scope change -> scopeVersion bumps & task weight updates atomically
    const afterScopeApprove = await reviewScopeChangeRequest(
      prisma,
      pmCtx,
      project.id,
      pendingChange.id,
      {
        decision: "APPROVED",
        reviewNotes: "Approved with weight adjustment",
        scopeItems: [
          {
            itemTitle: "Google OAuth Integration",
            itemDescription: "OAuth SSO support for enterprise accounts.",
          },
        ],
        taskWeightAdjustments: [{ taskId: taskA.id, newWeight: 14 }],
      },
    );
    expect(afterScopeApprove.scopeVersions.length).toBeGreaterThanOrEqual(1);
    expect(Number((await getTaskDetail(prisma, pmCtx, taskA.id)).weight)).toBe(14);

    // 7. Project Updates (Developer + Sales)
    const devUpdate = await createProjectUpdate(prisma, dev1Ctx, project.id, {
      updateType: "DEVELOPER_UPDATE",
      visibility: "INTERNAL",
      taskId: taskA.id,
      title: "Staging deployment ready",
      content: "All migrations and endpoints deployed cleanly.",
      hasBlocker: false,
    });
    expect(devUpdate.updateType).toBe("DEVELOPER_UPDATE");

    const salesUpdate = await createProjectUpdate(prisma, salesCtx, project.id, {
      updateType: "SALES_UPDATE",
      visibility: "INTERNAL",
      title: "Client UAT Walkthrough",
      content: "Reviewed staging portal with VP Engineering.",
      nextFollowUpAt: "2026-12-20",
    });
    expect(salesUpdate.updateType).toBe("SALES_UPDATE");

    // 8. Separate Client Approval (`ClientContact`) vs Final Delivery Confirmation
    const clientApprovedProject = await recordClientApproval(prisma, salesCtx, project.id, {
      clientContactId: contact.id,
      approvalStatus: "APPROVED",
      approvalReference: "CLIENT-EMAIL-884",
      approvalNotes: "Client signed off on staging build.",
    });
    expect(clientApprovedProject.clientApprovalStatus).toBe("APPROVED");
    expect(clientApprovedProject.status).toBe("CLIENT_REVIEW");
    expect(clientApprovedProject.deliveryConfirmedAt).toBeNull();

    // Developer CANNOT confirm final delivery
    await expect(
      confirmProjectDelivery(prisma, dev1Ctx, project.id, {
        deliveryNotes: "Dev cannot confirm delivery",
      }),
    ).rejects.toThrow(ForbiddenError);

    // PM confirms final delivery -> transitions to DELIVERED
    const deliveredProject = await confirmProjectDelivery(prisma, pmCtx, project.id, {
      deliveryNotes: "Handed over production assets and documentation.",
    });
    expect(deliveredProject.status).toBe("DELIVERED");
    expect(deliveredProject.deliveryConfirmedAt).not.toBeNull();
    expect(deliveredProject.deliveredAt).not.toBeNull();

    // Notifications and Audit logs recorded in DB
    const notifCount = await prisma.notification.count({
      where: { projectId: project.id },
    });
    expect(notifCount).toBeGreaterThanOrEqual(4);
    const auditCount = await prisma.auditLog.count({
      where: { entityId: project.id },
    });
    expect(auditCount).toBeGreaterThanOrEqual(3);
    },
    30_000,
  );
});
