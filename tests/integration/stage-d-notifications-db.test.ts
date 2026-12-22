import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { RoleCode, type PrismaClient } from "@/generated/prisma/client";
import { requireDatabaseUrl } from "@/lib/env";
import { ConflictError } from "@/lib/errors";
import { createClient } from "@/modules/clients/services/client.service";
import { assignQuerySalesMember, createQuery } from "@/modules/clients/services/query.service";
import {
  createClientCommunication,
  createInternalCommunicationNote,
  getProjectCommunicationTimeline,
} from "@/modules/communications/services/communication.service";
import { reviewDeliverable, submitDeliverable } from "@/modules/deliverables/services/deliverable.service";
import { acknowledgeHandover, createHandover } from "@/modules/handovers/services/handover.service";
import {
  dispatchQueuedEmailsSafely,
  emitNotificationEvents,
  processPendingEmailDeliveries,
  retryEmailDelivery,
  scanUpcomingTaskDeadlines,
} from "@/modules/notifications/services/notification-dispatcher.service";
import { resolveEligibleRecipients } from "@/modules/notifications/services/notification-recipients.service";
import {
  listMyNotifications,
  markMyNotificationsRead,
  updateMyNotificationPreferences,
} from "@/modules/notifications/services/notification.service";
import { assignProjectMember, endProjectAssignment } from "@/modules/projects/services/assignment.service";
import { launchProjectFromDeal } from "@/modules/projects/services/project-launch.service";
import {
  addProjectUpdateComment,
  confirmProjectDelivery,
  createProjectUpdate,
  createSalesBriefVersion,
  listProjectUpdates,
  recordClientApproval,
  updateProjectDetails,
  verifySalesBrief,
} from "@/modules/projects/services/project.service";
import {
  createScopeChangeRequest,
  reviewScopeChangeRequest,
} from "@/modules/projects/services/scope-change.service";
import { convertQueryToDeal } from "@/modules/sales/services/deal.service";
import { createProposal } from "@/modules/sales/services/proposal.service";
import {
  addTaskComment,
  assignTaskDevelopers,
  createTask,
  transitionTaskStatus,
} from "@/modules/tasks/services/task.service";
import { createUserSession, hashPassword, validateSessionToken } from "@/server/auth";
import { createPrismaClient } from "@/server/database/prisma-client";
import * as emailService from "@/server/email/email.service";
import { resolveAuthorizationContext, type AuthorizationContext } from "@/server/security";
import { createServiceContext } from "@/server/services/base-service";

let activeCookieJar: Record<string, string> = {};

vi.mock("next/server", async () => {
  const actual = await vi.importActual<typeof import("next/server")>("next/server");
  return {
    ...actual,
    connection: vi.fn().mockResolvedValue(undefined),
  };
});

vi.mock("next/headers", () => ({
  cookies: vi.fn(async () => ({
    get: (name: string) => {
      const value = activeCookieJar[name];
      return value ? { name, value } : undefined;
    },
  })),
}));

import { POST as loginPost } from "@/app/api/auth/login/route";
import { GET as deliveriesGet } from "@/app/api/notifications/deliveries/route";
import { POST as deliveriesRetryPost } from "@/app/api/notifications/deliveries/retry/route";
import { GET as prefsGet, PUT as prefsPut } from "@/app/api/notifications/preferences/route";
import { POST as readPost } from "@/app/api/notifications/read/route";
import { GET as notificationsGet } from "@/app/api/notifications/route";
import { GET as summaryGet } from "@/app/api/notifications/summary/route";
import { POST as projectUpdateCommentsPost } from "@/app/api/project-updates/[id]/comments/route";

const TEST_DOMAIN = "stage24d-notif-db.doptortech.local";
const ORIGIN = "http://localhost:3000";

function applySetCookie(response: Response) {
  const rawSetCookie = response.headers.get("set-cookie");
  if (!rawSetCookie) return;
  const firstPair = rawSetCookie.split(";")[0];
  if (!firstPair) return;
  const eqIdx = firstPair.indexOf("=");
  if (eqIdx === -1) return;
  const name = firstPair.slice(0, eqIdx).trim();
  const value = firstPair.slice(eqIdx + 1).trim();
  if (!value || rawSetCookie.toLowerCase().includes("max-age=0")) {
    delete activeCookieJar[name];
  } else {
    activeCookieJar[name] = value;
  }
}

describe("Stage 2.4D Notifications Integration, Reliability & Security", () => {
  let prisma: PrismaClient;
  const originalSmtpHost = process.env.SMTP_HOST;
  const originalSmtpFrom = process.env.SMTP_FROM;
  const createdUserIds: string[] = [];
  const createdClientIds: string[] = [];
  const createdQueryIds: string[] = [];
  const createdProjectIds: string[] = [];

  async function seedActor(
    roleCode: RoleCode,
    opts: { isUserActive?: boolean; isEmpActive?: boolean } = {},
  ): Promise<{
    userId: string;
    employeeId: string;
    email: string;
    auth: AuthorizationContext | null;
  }> {
    const suffix = randomUUID().slice(0, 8);
    const email = `staged-${roleCode.toLowerCase()}-${suffix}@${TEST_DOMAIN}`;
    const passwordHash = await hashPassword("StageDTestPass123!");
    const role = await prisma.role.findUniqueOrThrow({ where: { code: roleCode } });
    const dept = await prisma.department.findFirstOrThrow({ where: { isActive: true } });

    const created = await prisma.user.create({
      data: {
        name: `StageD ${roleCode} ${suffix}`,
        email,
        passwordHash,
        isActive: opts.isUserActive ?? true,
        userRoles: { create: { roleId: role.id } },
        employee: {
          create: {
            departmentId: dept.id,
            designation: `${roleCode} Tester`,
            employmentType: "FULL_TIME",
            joinedAt: new Date(),
            isActive: opts.isEmpActive ?? true,
          },
        },
      },
      include: { employee: true },
    });

    createdUserIds.push(created.id);
    if ((opts.isUserActive ?? true) && (opts.isEmpActive ?? true)) {
      const session = await createUserSession(prisma, { userId: created.id });
      const validated = await validateSessionToken(prisma, session.rawToken);
      const auth = validated ? await resolveAuthorizationContext(prisma, validated) : null;
      return {
        userId: created.id,
        employeeId: created.employee!.id,
        email,
        auth,
      };
    }

    return {
      userId: created.id,
      employeeId: created.employee!.id,
      email,
      auth: null,
    };
  }

  async function cleanupStageDTestData() {
    const orphanClients = await prisma.client.findMany({
      where: { companyName: { startsWith: "StageD " } },
      select: { id: true },
    });
    const allClientIds = Array.from(new Set([...createdClientIds, ...orphanClients.map((c) => c.id)]));

    const orphanProjects = allClientIds.length
      ? await prisma.project.findMany({
          where: { clientId: { in: allClientIds } },
          select: { id: true },
        })
      : [];
    const allProjectIds = Array.from(
      new Set([...createdProjectIds, ...orphanProjects.map((p) => p.id)]),
    );

    const orphanQueries = allClientIds.length
      ? await prisma.clientQuery.findMany({
          where: { clientId: { in: allClientIds } },
          select: { id: true },
        })
      : [];
    const allQueryIds = Array.from(new Set([...createdQueryIds, ...orphanQueries.map((q) => q.id)]));

    const orphanUsers = await prisma.user.findMany({
      where: { email: { endsWith: `@${TEST_DOMAIN}` } },
      select: { id: true },
    });
    const allUserIds = Array.from(new Set([...createdUserIds, ...orphanUsers.map((u) => u.id)]));

    if (allProjectIds.length > 0) {
      await prisma.project.updateMany({
        where: { id: { in: allProjectIds } },
        data: { verifiedSalesBriefId: null },
      });
      await prisma.salesHandoverNote.updateMany({
        where: { projectId: { in: allProjectIds } },
        data: { supersedesHandoverId: null },
      });
      await prisma.salesHandoverNote.deleteMany({ where: { projectId: { in: allProjectIds } } });
      await prisma.clientInteraction.deleteMany({ where: { projectId: { in: allProjectIds } } });
      await prisma.deliverableReview.deleteMany({
        where: { deliverable: { projectId: { in: allProjectIds } } },
      });
      await prisma.deliverable.deleteMany({ where: { projectId: { in: allProjectIds } } });
      await prisma.taskComment.deleteMany({
        where: { task: { projectId: { in: allProjectIds } } },
      });
      await prisma.taskStatusHistory.deleteMany({
        where: { task: { projectId: { in: allProjectIds } } },
      });
      await prisma.taskAssignment.deleteMany({
        where: { task: { projectId: { in: allProjectIds } } },
      });
      await prisma.projectUpdate.deleteMany({ where: { projectId: { in: allProjectIds } } });
      await prisma.task.deleteMany({ where: { projectId: { in: allProjectIds } } });
      await prisma.milestone.deleteMany({ where: { projectId: { in: allProjectIds } } });
      await prisma.projectScopeItem.deleteMany({
        where: { scopeVersion: { projectId: { in: allProjectIds } } },
      });
      await prisma.projectScopeVersion.deleteMany({ where: { projectId: { in: allProjectIds } } });
      await prisma.scopeChangeItem.deleteMany({
        where: { changeRequest: { projectId: { in: allProjectIds } } },
      });
      await prisma.scopeChangeRequest.deleteMany({ where: { projectId: { in: allProjectIds } } });
      await prisma.projectActivity.deleteMany({ where: { projectId: { in: allProjectIds } } });
      await prisma.projectStatusHistory.deleteMany({ where: { projectId: { in: allProjectIds } } });
      await prisma.projectHighPriorityCase.deleteMany({
        where: { projectId: { in: allProjectIds } },
      });
      await prisma.projectPriorityHistory.deleteMany({ where: { projectId: { in: allProjectIds } } });
      await prisma.projectDeadlineHistory.deleteMany({ where: { projectId: { in: allProjectIds } } });
      await prisma.projectAssignment.deleteMany({ where: { projectId: { in: allProjectIds } } });
      await prisma.projectService.deleteMany({ where: { projectId: { in: allProjectIds } } });
      await prisma.projectSalesBrief.deleteMany({ where: { projectId: { in: allProjectIds } } });
      await prisma.notification.deleteMany({ where: { projectId: { in: allProjectIds } } });
      await prisma.project.deleteMany({ where: { id: { in: allProjectIds } } });
    }
    if (allQueryIds.length > 0) {
      await prisma.dealService.deleteMany({
        where: { deal: { queryId: { in: allQueryIds } } },
      });
      await prisma.deal.deleteMany({ where: { queryId: { in: allQueryIds } } });
      await prisma.proposalItem.deleteMany({
        where: { proposal: { queryId: { in: allQueryIds } } },
      });
      await prisma.proposal.deleteMany({ where: { queryId: { in: allQueryIds } } });
      await prisma.queryActivity.deleteMany({ where: { queryId: { in: allQueryIds } } });
      await prisma.queryAssignment.deleteMany({ where: { queryId: { in: allQueryIds } } });
      await prisma.clientInteraction.deleteMany({ where: { queryId: { in: allQueryIds } } });
      await prisma.clientQuery.deleteMany({ where: { id: { in: allQueryIds } } });
    }
    if (allClientIds.length > 0) {
      await prisma.clientInteraction.deleteMany({ where: { clientId: { in: allClientIds } } });
      await prisma.clientContact.deleteMany({ where: { clientId: { in: allClientIds } } });
      await prisma.client.deleteMany({ where: { id: { in: allClientIds } } });
    }
    if (allUserIds.length > 0) {
      await prisma.auditLog.deleteMany({ where: { actorId: { in: allUserIds } } });
      await prisma.notificationPreference.deleteMany({ where: { userId: { in: allUserIds } } });
      await prisma.notification.deleteMany({ where: { userId: { in: allUserIds } } });
      await prisma.userSession.deleteMany({ where: { userId: { in: allUserIds } } });
      await prisma.employee.deleteMany({ where: { userId: { in: allUserIds } } });
      await prisma.userRole.deleteMany({ where: { userId: { in: allUserIds } } });
      await prisma.user.deleteMany({ where: { id: { in: allUserIds } } });
    }
  }

  beforeAll(async () => {
    // Isolate integration tests from live developer SMTP credentials in .env
    delete process.env.SMTP_HOST;
    delete process.env.SMTP_FROM;
    prisma = createPrismaClient(requireDatabaseUrl());
    await cleanupStageDTestData();
  });

  beforeEach(() => {
    activeCookieJar = {};
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    if (originalSmtpHost === undefined) delete process.env.SMTP_HOST;
    else process.env.SMTP_HOST = originalSmtpHost;
    if (originalSmtpFrom === undefined) delete process.env.SMTP_FROM;
    else process.env.SMTP_FROM = originalSmtpFrom;
    await cleanupStageDTestData();
    await prisma.$disconnect();
  });

  it("enforces recipient resolution, actor exclusion, inactive exclusion, idempotency, retries, and failure capping", async () => {
    const admin = await seedActor("ADMIN_CEO");
    const activeDev = await seedActor("DEVELOPER");
    const inactiveUser = await seedActor("DEVELOPER", { isUserActive: false });
    const inactiveEmp = await seedActor("DEVELOPER", { isEmpActive: false });

    // 1. Recipient resolution excludes actor, inactive user, inactive employee, and deduplicates
    const resolved = await resolveEligibleRecipients(prisma, {
      candidateUserIds: [
        admin.userId,
        activeDev.userId,
        activeDev.userId,
        inactiveUser.userId,
        inactiveEmp.userId,
      ],
      actorUserId: admin.userId,
      excludeActor: true,
    });
    expect(resolved).toHaveLength(1);
    expect(resolved[0]!.userId).toBe(activeDev.userId);

    // 2. Idempotency prevents duplicate notifications & duplicate email outbox records
    const entityId = randomUUID();
    const first = await emitNotificationEvents(prisma, [
      {
        recipientUserIds: [activeDev.userId, activeDev.userId],
        actorUserId: admin.userId,
        eventType: "NEW_TASK_ASSIGNMENT",
        title: "Idempotent Test Task",
        message: "Assigned task TSK-IDEM-1.",
        entityType: "TASK",
        entityId,
        actionUrl: `/tasks/${entityId}`,
        dedupeKey: "idem-key-1",
      },
    ]);
    expect(first.notificationIds).toHaveLength(1);
    expect(first.emailDeliveryIds).toHaveLength(1);

    const second = await emitNotificationEvents(prisma, [
      {
        recipientUserIds: [activeDev.userId],
        actorUserId: admin.userId,
        eventType: "NEW_TASK_ASSIGNMENT",
        title: "Idempotent Test Task",
        message: "Assigned task TSK-IDEM-1.",
        entityType: "TASK",
        entityId,
        actionUrl: `/tasks/${entityId}`,
        dedupeKey: "idem-key-1",
      },
    ]);
    expect(second.notificationIds).toHaveLength(0);
    expect(second.emailDeliveryIds).toHaveLength(0);

    // 3. Unconfigured SMTP marks SKIPPED cleanly without burning attempts
    await dispatchQueuedEmailsSafely(prisma, first.emailDeliveryIds);
    const skippedDelivery = await prisma.notificationDelivery.findUniqueOrThrow({
      where: { id: first.emailDeliveryIds[0]! },
    });
    expect(skippedDelivery.deliveryStatus).toBe("SKIPPED");
    expect(skippedDelivery.attemptCount).toBe(0);

    // 4. Configured SMTP failure increments attemptCount up to maxAttempts and stops infinite retry loop
    const emailSpy = vi
      .spyOn(emailService, "sendTransactionalEmail")
      .mockResolvedValue({
        configured: true,
        delivered: false,
        messageId: null,
        reason: "SMTP timeout with secret password=hiddenpass",
      });

    // Simulate pending outbox item with failure attempts up to maxAttempts=2
    const retryTestId = randomUUID();
    const retryEmitted = await emitNotificationEvents(prisma, [
      {
        recipientUserIds: [activeDev.userId],
        actorUserId: admin.userId,
        eventType: "PROJECT_MANAGER_ASSIGNED",
        title: "Retry Bounded Test",
        message: "Testing retry bounds.",
        entityType: "PROJECT",
        entityId: retryTestId,
        dedupeKey: "retry-bounds",
      },
    ]);
    const deliveryId = retryEmitted.emailDeliveryIds[0]!;
    await prisma.notificationDelivery.update({
      where: { id: deliveryId },
      data: { maxAttempts: 2 },
    });

    // Attempt 1 fails with nextRetryAt set
    await dispatchQueuedEmailsSafely(prisma, [deliveryId]);
    const afterFail1 = await prisma.notificationDelivery.findUniqueOrThrow({ where: { id: deliveryId } });
    expect(afterFail1.deliveryStatus).toBe("FAILED");
    expect(afterFail1.attemptCount).toBe(1);
    expect(afterFail1.nextRetryAt).not.toBeNull();
    expect(afterFail1.failureReason).not.toContain("hiddenpass");

    // Attempt 2 hits maxAttempts=2 -> nextRetryAt cleared (no infinite loop)
    await prisma.notificationDelivery.update({
      where: { id: deliveryId },
      data: { nextRetryAt: new Date(Date.now() - 1000) },
    });
    await processPendingEmailDeliveries(prisma, { limit: 10 });
    const afterFail2 = await prisma.notificationDelivery.findUniqueOrThrow({ where: { id: deliveryId } });
    expect(afterFail2.deliveryStatus).toBe("FAILED");
    expect(afterFail2.attemptCount).toBe(2);
    expect(afterFail2.nextRetryAt).toBeNull();

    // Admin controlled retry bumps maxAttempts once and succeeds when SMTP recovers
    emailSpy.mockResolvedValueOnce({
      configured: true,
      delivered: true,
      messageId: "<smtp-msg-999@doptortech.local>",
    });
    const retrySummary = await retryEmailDelivery(prisma, createServiceContext(admin.auth!), deliveryId);
    expect(retrySummary.sent).toBe(1);
    const afterRecovery = await prisma.notificationDelivery.findUniqueOrThrow({ where: { id: deliveryId } });
    expect(afterRecovery.deliveryStatus).toBe("SENT");
    expect(afterRecovery.providerMessageId).toBe("<smtp-msg-999@doptortech.local>");

    // Hitting retry again on SENT fails cleanly with ConflictError
    await expect(
      retryEmailDelivery(prisma, createServiceContext(admin.auth!), deliveryId),
    ).rejects.toBeInstanceOf(ConflictError);
  });

  it("emits centralized notifications across CRM, Project Launch, Assignments, Tasks, Deliverables, Scope Changes, Client Approval & Handovers", async () => {
    const admin = await seedActor("ADMIN_CEO");
    const assigner = await seedActor("PROJECT_ASSIGNER");
    const pm = await seedActor("PROJECT_MANAGER");
    const sm = await seedActor("SALES_MANAGER");
    const salesA = await seedActor("SALES_MEMBER");
    const salesB = await seedActor("SALES_MEMBER");
    const dev1 = await seedActor("DEVELOPER");
    const dev2 = await seedActor("DEVELOPER");

    const leadSource = await prisma.leadSource.findFirstOrThrow({ where: { isActive: true } });
    const service = await prisma.service.findFirstOrThrow({ where: { isActive: true } });

    const client = await createClient(prisma, createServiceContext(sm.auth!), {
      companyName: `StageD NotifCo ${randomUUID().slice(0, 6)}`,
      country: "United States",
      clientType: "ENTERPRISE",
      primaryContact: {
        name: "Elena Grant",
        email: `elena-${randomUUID().slice(0, 6)}@${TEST_DOMAIN}`,
        designation: "CTO",
      },
    });
    createdClientIds.push(client.id);

    const query = await createQuery(prisma, createServiceContext(sm.auth!), {
      clientId: client.id,
      clientContactId: client.contacts[0]!.id,
      leadSourceId: leadSource.id,
      subject: "Stage D End-to-End Notifications",
      requirements: "Full event coverage verification.",
      estimatedBudget: 15000,
      currency: "USD",
      serviceIds: [service.id],
    });
    createdQueryIds.push(query.id);

    // CRM Assignment + Reassignment notifications
    await assignQuerySalesMember(prisma, createServiceContext(sm.auth!), query.id, {
      employeeId: salesA.employeeId,
      notes: "Initial assignment",
    });
    await assignQuerySalesMember(prisma, createServiceContext(sm.auth!), query.id, {
      employeeId: salesB.employeeId,
      notes: "Reassigned to Sales B",
    });

    const salesANotifs = await listMyNotifications(prisma, createServiceContext(salesA.auth!), {});
    expect(salesANotifs.items.some((n) => n.eventType === "QUERY_ASSIGNED")).toBe(true);
    expect(salesANotifs.items.some((n) => n.eventType === "QUERY_REASSIGNED")).toBe(true);

    // Proposal + Deal Confirmed notifications
    const proposal = await createProposal(prisma, createServiceContext(salesB.auth!), {
      queryId: query.id,
      currency: "USD",
      sendImmediately: true,
      items: [{ serviceId: service.id, scopeDescription: "Core build", amount: 15000 }],
    });
    const deal = await convertQueryToDeal(prisma, createServiceContext(salesB.auth!), {
      queryId: query.id,
      outcome: "CONFIRMED",
      acceptedProposalId: proposal.id,
      confirmedBudget: 15000,
      currency: "USD",
    });
    const assignerNotifs = await listMyNotifications(prisma, createServiceContext(assigner.auth!), {});
    expect(assignerNotifs.items.some((n) => n.eventType === "DEAL_CONFIRMED")).toBe(true);

    // Project Launch -> PM & SM notifications
    const project = await launchProjectFromDeal(prisma, createServiceContext(assigner.auth!), {
      dealId: deal.id,
      title: "Stage D Notification Project",
      description: "Verifying all lifecycle notifications.",
      launchDate: "2026-12-15",
      deadline: "2027-02-28",
      projectManagerEmployeeId: pm.employeeId,
      salesManagerEmployeeId: sm.employeeId,
    });
    createdProjectIds.push(project.id);

    // Project Member assignments & ending assignment
    await assignProjectMember(prisma, createServiceContext(pm.auth!), project.id, {
      employeeId: dev1.employeeId,
      assignmentRole: "PRIMARY_DEVELOPER",
    });
    await assignProjectMember(prisma, createServiceContext(pm.auth!), project.id, {
      employeeId: dev2.employeeId,
      assignmentRole: "SECONDARY_DEVELOPER",
    });
    await assignProjectMember(prisma, createServiceContext(sm.auth!), project.id, {
      employeeId: salesA.employeeId,
      assignmentRole: "SALES_MEMBER",
    });
    const secAssign = project.assignments;
    expect(secAssign).toBeDefined();

    // Sales Brief v1 -> SM notification -> Verify -> v2 invalidates verification
    await createSalesBriefVersion(prisma, createServiceContext(salesA.auth!), project.id, {
      clientRequirements: "Build portal",
      agreedScope: "Phase 1",
      agreedBudget: "15000",
      clientCommitments: "Weekly syncs",
    });
    const brief1 = await prisma.projectSalesBrief.findFirstOrThrow({
      where: { projectId: project.id, versionNumber: 1 },
    });
    await verifySalesBrief(prisma, createServiceContext(sm.auth!), project.id, brief1.id, {});
    await createSalesBriefVersion(prisma, createServiceContext(salesA.auth!), project.id, {
      clientRequirements: "Updated requirements v2",
      agreedScope: "Phase 1 + SSO",
      agreedBudget: "15000",
      clientCommitments: "Weekly syncs",
    });
    const brief2 = await prisma.projectSalesBrief.findFirstOrThrow({
      where: { projectId: project.id, versionNumber: 2 },
    });
    await verifySalesBrief(prisma, createServiceContext(sm.auth!), project.id, brief2.id, {});

    // Task creation, allocation update, comment, submission, revision, approval, deadline scan
    const tomorrow = new Date(Date.now() + 24 * 3_600_000).toISOString().slice(0, 10);
    const task = await createTask(prisma, createServiceContext(pm.auth!), {
      projectId: project.id,
      title: "Build Auth & Notifications",
      description: "Implement core flow",
      acceptanceCriteria: ["All checks green"],
      priority: "HIGH",
      weight: 10,
      deadline: tomorrow,
      assignments: [{ employeeId: dev1.employeeId, contributionShare: 100 }],
    });

    await assignTaskDevelopers(prisma, createServiceContext(pm.auth!), task.id, {
      assignments: [
        { employeeId: dev1.employeeId, contributionShare: 60 },
        { employeeId: dev2.employeeId, contributionShare: 40 },
      ],
    });
    await addTaskComment(prisma, createServiceContext(pm.auth!), task.id, {
      comment: "Please prioritize unit tests before review.",
    });
    await transitionTaskStatus(prisma, createServiceContext(dev1.auth!), task.id, {
      statusCode: "IN_PROGRESS",
    });
    await transitionTaskStatus(prisma, createServiceContext(dev1.auth!), task.id, {
      statusCode: "SUBMITTED_UNDER_REVIEW",
    });
    await transitionTaskStatus(prisma, createServiceContext(pm.auth!), task.id, {
      statusCode: "REVISION_REQUIRED",
      remarks: "Add edge case test.",
    });

    // Deadline scan creates TASK_DEADLINE_APPROACHING idempotently
    const scan1 = await scanUpcomingTaskDeadlines(prisma, { hoursAhead: 48 });
    expect(scan1.notificationsCreated).toBeGreaterThanOrEqual(1);
    const scan2 = await scanUpcomingTaskDeadlines(prisma, { hoursAhead: 48 });
    expect(scan2.notificationsCreated).toBe(0);

    // Deliverable submission & approval
    const deliverable = await submitDeliverable(prisma, createServiceContext(dev1.auth!), {
      taskId: task.id,
      deliverableType: "CODE_PR",
      title: "Auth PR v1",
      description: "Completed module.",
      referenceUrl: "https://github.com/doptortech/pms/pull/42",
    });
    await reviewDeliverable(prisma, createServiceContext(pm.auth!), deliverable.id, {
      decision: "APPROVED",
      reviewType: "INTERNAL_REVIEW",
      feedback: "Looks solid!",
    });

    // Scope Change request & approval
    await createScopeChangeRequest(prisma, createServiceContext(sm.auth!), project.id, {
      changeSource: "CLIENT_REQUEST",
      changeReason: "Add CSV export",
      impactSummary: "+1 day",
      items: [{ changeType: "FEATURE_ADD", oldValue: "None", proposedValue: "CSV Export" }],
    });
    const scReq = await prisma.scopeChangeRequest.findFirstOrThrow({
      where: { projectId: project.id },
    });
    await reviewScopeChangeRequest(prisma, createServiceContext(pm.auth!), project.id, scReq.id, {
      decision: "APPROVED",
      reviewNotes: "Approved with PM sign-off",
    });

    // Client Approval & Final Delivery
    await recordClientApproval(prisma, createServiceContext(sm.auth!), project.id, {
      clientContactId: client.contacts[0]!.id,
      approvalStatus: "APPROVED",
      approvalNotes: "Client signed off",
    });
    await confirmProjectDelivery(prisma, createServiceContext(admin.auth!), project.id, {
      deliveryNotes: "Delivered to production",
    });

    // Re-check assignment end notification on a fresh non-delivered project? Check PM & Dev1 feeds first:
    const pmFeed = await listMyNotifications(prisma, createServiceContext(pm.auth!), { pageSize: 50 });
    const pmTypes = new Set(pmFeed.items.map((i) => i.eventType));
    expect(pmTypes.has("PROJECT_MANAGER_ASSIGNED")).toBe(true);
    expect(pmTypes.has("SALES_BRIEF_INVALIDATED")).toBe(true);
    expect(pmTypes.has("TASK_SUBMITTED")).toBe(true);
    expect(pmTypes.has("DELIVERABLE_SUBMITTED")).toBe(true);
    expect(pmTypes.has("SCOPE_CHANGE_REQUESTED")).toBe(true);
    expect(pmTypes.has("CLIENT_APPROVAL_RECORDED")).toBe(true);
    expect(pmTypes.has("FINAL_DELIVERY_CONFIRMED")).toBe(true);

    const dev1Feed = await listMyNotifications(prisma, createServiceContext(dev1.auth!), { pageSize: 50 });
    const dev1Types = new Set(dev1Feed.items.map((i) => i.eventType));
    expect(dev1Types.has("PRIMARY_DEVELOPER_ASSIGNED")).toBe(true);
    expect(dev1Types.has("NEW_TASK_ASSIGNMENT")).toBe(true);
    expect(dev1Types.has("TASK_COMMENT_ADDED")).toBe(true);
    expect(dev1Types.has("TASK_REVISION_REQUIRED")).toBe(true);
    expect(dev1Types.has("TASK_DEADLINE_APPROACHING")).toBe(true);
    expect(dev1Types.has("DELIVERABLE_APPROVED")).toBe(true);
    expect(dev1Types.has("SCOPE_CHANGE_APPROVED")).toBe(true);

    // Shift Handover submission & acknowledgement -> single notification & single EMAIL delivery (no duplicates)
    const handover = await createHandover(prisma, createServiceContext(salesA.auth!), {
      projectId: project.id,
      incomingEmployeeId: salesB.employeeId,
      lastCommunication: "Final delivery message sent to Elena.",
      conversationStatus: "Completed",
      latestRequirements: "Post-launch maintenance check",
      pendingActions: "Send post-delivery feedback survey.",
      nextFollowUpAt: tomorrow,
      submitImmediately: true,
    });
    const handoverEmailDeliveries = await prisma.notificationDelivery.count({
      where: {
        channel: "EMAIL",
        notification: { entityId: handover.id, eventType: "HANDOVER_SUBMITTED" },
      },
    });
    expect(handoverEmailDeliveries).toBe(1);

    await acknowledgeHandover(prisma, createServiceContext(salesB.auth!), handover.id, {
      acknowledgementNote: "Acknowledged post-delivery check.",
    });
    const salesAUpdated = await listMyNotifications(prisma, createServiceContext(salesA.auth!), {
      pageSize: 50,
    });
    expect(salesAUpdated.items.some((i) => i.eventType === "HANDOVER_ACKNOWLEDGED")).toBe(true);

    // Verify endProjectAssignment notification on a fresh launched project
    const q2 = await createQuery(prisma, createServiceContext(sm.auth!), {
      clientId: client.id,
      clientContactId: client.contacts[0]!.id,
      leadSourceId: leadSource.id,
      subject: "Follow-on Support",
      requirements: "Support retainer.",
      estimatedBudget: 3000,
      currency: "USD",
      serviceIds: [service.id],
    });
    createdQueryIds.push(q2.id);
    const p2 = await createProposal(prisma, createServiceContext(sm.auth!), {
      queryId: q2.id,
      currency: "USD",
      sendImmediately: true,
      items: [{ serviceId: service.id, scopeDescription: "Retainer", amount: 3000 }],
    });
    const d2 = await convertQueryToDeal(prisma, createServiceContext(sm.auth!), {
      queryId: q2.id,
      outcome: "CONFIRMED",
      acceptedProposalId: p2.id,
      confirmedBudget: 3000,
      currency: "USD",
    });
    const prj2 = await launchProjectFromDeal(prisma, createServiceContext(assigner.auth!), {
      dealId: d2.id,
      title: "Support Retainer Project",
      description: "Test ending assignment notification",
      launchDate: "2026-12-15",
      deadline: "2027-02-28",
      projectManagerEmployeeId: pm.employeeId,
      salesManagerEmployeeId: sm.employeeId,
    });
    createdProjectIds.push(prj2.id);
    const afterAssignDev2 = await assignProjectMember(prisma, createServiceContext(pm.auth!), prj2.id, {
      employeeId: dev2.employeeId,
      assignmentRole: "ADDITIONAL_DEVELOPER",
    });
    const dev2AssignId = afterAssignDev2.assignments.find(
      (a) => a.employee.id === dev2.employeeId && !a.endedAt,
    )!.id;
    await endProjectAssignment(prisma, createServiceContext(pm.auth!), prj2.id, dev2AssignId);
    const dev2Notifs = await listMyNotifications(prisma, createServiceContext(dev2.auth!), {});
    expect(dev2Notifs.items.some((n) => n.eventType === "PROJECT_ASSIGNMENT_ENDED")).toBe(true);
  }, 30_000);

  it("enforces IDOR protection, preference updates, CSRF origin validation, and admin RBAC on notification routes", async () => {
    const admin = await seedActor("ADMIN_CEO");
    const devA = await seedActor("DEVELOPER");
    const devB = await seedActor("DEVELOPER");

    const emitted = await emitNotificationEvents(prisma, [
      {
        recipientUserIds: [devA.userId],
        actorUserId: admin.userId,
        eventType: "NEW_TASK_ASSIGNMENT",
        title: "Private Task Alert for Dev A",
        message: "Only Dev A should see this.",
        entityType: "TASK",
        entityId: randomUUID(),
        actionUrl: "/tasks",
        dedupeKey: "idor-1",
      },
    ]);
    const devANotifId = emitted.notificationIds[0]!;

    // 1. Unauthenticated requests blocked with 401
    expect((await notificationsGet(new Request(`${ORIGIN}/api/notifications`))).status).toBe(401);
    expect((await summaryGet(new Request(`${ORIGIN}/api/notifications/summary`))).status).toBe(401);
    expect((await prefsGet(new Request(`${ORIGIN}/api/notifications/preferences`))).status).toBe(401);
    expect((await deliveriesGet(new Request(`${ORIGIN}/api/notifications/deliveries`))).status).toBe(401);

    // 2. Sign in as Dev B
    const loginDevB = await loginPost(
      new Request(`${ORIGIN}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json", origin: ORIGIN, host: "localhost:3000" },
        body: JSON.stringify({ email: devB.email, password: "StageDTestPass123!" }),
      }),
    );
    expect(loginDevB.status).toBe(200);
    applySetCookie(loginDevB);

    // Dev B cannot see Dev A's notifications
    const devBListRes = await notificationsGet(new Request(`${ORIGIN}/api/notifications`));
    expect(devBListRes.status).toBe(200);
    const devBListJson = (await devBListRes.json()) as {
      data: { items: Array<{ id: string }> };
    };
    expect(devBListJson.data.items.some((i) => i.id === devANotifId)).toBe(false);

    // Cross-user IDOR: Dev B trying to mark Dev A's notification read updates 0 rows
    const idorReadRes = await readPost(
      new Request(`${ORIGIN}/api/notifications/read`, {
        method: "POST",
        headers: { "Content-Type": "application/json", origin: ORIGIN, host: "localhost:3000" },
        body: JSON.stringify({ notificationIds: [devANotifId] }),
      }),
    );
    expect(idorReadRes.status).toBe(200);
    const idorJson = (await idorReadRes.json()) as { data: { updatedCount: number } };
    expect(idorJson.data.updatedCount).toBe(0);

    // Dev A's notification remains unread in DB
    const devANotifRow = await prisma.notification.findUniqueOrThrow({ where: { id: devANotifId } });
    expect(devANotifRow.readAt).toBeNull();

    // Malformed payload is rejected with 422 rather than silently marking all read
    const badReadRes = await readPost(
      new Request(`${ORIGIN}/api/notifications/read`, {
        method: "POST",
        headers: { "Content-Type": "application/json", origin: ORIGIN, host: "localhost:3000" },
        body: JSON.stringify({ notificationIds: ["not-a-uuid"] }),
      }),
    );
    expect(badReadRes.status).toBe(422);

    // Non-admin Dev B cannot access delivery queue or retry endpoint (403)
    expect(
      (await deliveriesGet(new Request(`${ORIGIN}/api/notifications/deliveries`))).status,
    ).toBe(403);
    expect(
      (
        await deliveriesRetryPost(
          new Request(`${ORIGIN}/api/notifications/deliveries/retry`, {
            method: "POST",
            headers: { "Content-Type": "application/json", origin: ORIGIN, host: "localhost:3000" },
            body: JSON.stringify({ processPending: true }),
          }),
        )
      ).status,
    ).toBe(403);

    // Forged origin fails CSRF protection (403)
    expect(
      (
        await prefsPut(
          new Request(`${ORIGIN}/api/notifications/preferences`, {
            method: "PUT",
            headers: {
              "Content-Type": "application/json",
              origin: "https://attacker.example.com",
            },
            body: JSON.stringify({
              inAppEnabled: true,
              emailEnabled: false,
              assignmentsEnabled: true,
              tasksDeliverablesEnabled: true,
              handoversEnabled: true,
            }),
          }),
        )
      ).status,
    ).toBe(403);

    // Valid preference update persists & emits audit log
    const validPrefsRes = await prefsPut(
      new Request(`${ORIGIN}/api/notifications/preferences`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", origin: ORIGIN, host: "localhost:3000" },
        body: JSON.stringify({
          inAppEnabled: false,
          emailEnabled: false,
          assignmentsEnabled: true,
          tasksDeliverablesEnabled: true,
          handoversEnabled: true,
        }),
      }),
    );
    expect(validPrefsRes.status).toBe(200);

    // Direct preference test: updating Dev A preferences and checking markAll read scoping
    await updateMyNotificationPreferences(prisma, createServiceContext(devA.auth!), {
      inAppEnabled: true,
      emailEnabled: false,
      assignmentsEnabled: true,
      tasksDeliverablesEnabled: true,
      handoversEnabled: true,
    });
    const markA = await markMyNotificationsRead(prisma, createServiceContext(devA.auth!), [devANotifId]);
    expect(markA.updatedCount).toBe(1);
  });

  it("notifies expected team and admins on project priority changes, developer updates, PM comments on updates (all included developers), and sanitized handover completion", async () => {
    const admin = await seedActor("ADMIN_CEO");
    const assigner = await seedActor("PROJECT_ASSIGNER");
    const pm = await seedActor("PROJECT_MANAGER");
    const sm = await seedActor("SALES_MANAGER");
    const salesA = await seedActor("SALES_MEMBER");
    const salesB = await seedActor("SALES_MEMBER");
    const dev1 = await seedActor("DEVELOPER");
    const dev2 = await seedActor("DEVELOPER");
    const outsiderDev = await seedActor("DEVELOPER");

    const client = await createClient(prisma, createServiceContext(sm.auth!), {
      companyName: `StageD Collaboration ${randomUUID().slice(0, 6)}`,
      clientType: "ENTERPRISE",
      country: "United States",
      primaryContact: {
        name: "Jordan Reed",
        email: `jordan-${randomUUID().slice(0, 5)}@${TEST_DOMAIN}`,
        designation: "VP Engineering",
      },
    });
    createdClientIds.push(client.id);

    const leadSource = await prisma.leadSource.findFirstOrThrow({ where: { isActive: true } });
    const service = await prisma.service.findFirstOrThrow({ where: { isActive: true } });
    const query = await createQuery(prisma, createServiceContext(sm.auth!), {
      clientId: client.id,
      clientContactId: client.contacts[0]!.id,
      leadSourceId: leadSource.id,
      subject: "Collaboration Notification Scope",
      requirements: "Verify priority, update comment & handover notifications.",
      estimatedBudget: 12000,
      currency: "USD",
      serviceIds: [service.id],
    });
    createdQueryIds.push(query.id);

    const proposal = await createProposal(prisma, createServiceContext(sm.auth!), {
      queryId: query.id,
      currency: "USD",
      sendImmediately: true,
      items: [{ serviceId: service.id, scopeDescription: "Core Web App", amount: 12000 }],
    });
    const deal = await convertQueryToDeal(prisma, createServiceContext(sm.auth!), {
      queryId: query.id,
      outcome: "CONFIRMED",
      acceptedProposalId: proposal.id,
      confirmedBudget: 12000,
      currency: "USD",
    });

    const project = await launchProjectFromDeal(prisma, createServiceContext(assigner.auth!), {
      dealId: deal.id,
      title: "Priority & Update Comment Portal",
      description: "Covers priority alerts, dev updates, PM comments & sanitized handover notices.",
      priority: "MEDIUM",
      launchDate: "2026-12-15",
      deadline: "2027-02-28",
      projectManagerEmployeeId: pm.employeeId,
      salesManagerEmployeeId: sm.employeeId,
    });
    createdProjectIds.push(project.id);

    await assignProjectMember(prisma, createServiceContext(sm.auth!), project.id, {
      employeeId: salesA.employeeId,
      assignmentRole: "SALES_MEMBER",
    });
    await assignProjectMember(prisma, createServiceContext(pm.auth!), project.id, {
      employeeId: dev1.employeeId,
      assignmentRole: "PRIMARY_DEVELOPER",
    });
    await assignProjectMember(prisma, createServiceContext(pm.auth!), project.id, {
      employeeId: dev2.employeeId,
      assignmentRole: "ADDITIONAL_DEVELOPER",
    });

    // 1. PM changes Project Priority to HIGH -> Admin, SM, SalesA, Dev1 & Dev2 all notified (PM actor excluded)
    await updateProjectDetails(prisma, createServiceContext(pm.auth!), project.id, {
      priority: "HIGH",
      reason: "Urgent client production launch escalation.",
    });

    const adminAfterPriority = await listMyNotifications(prisma, createServiceContext(admin.auth!), {});
    const dev1AfterPriority = await listMyNotifications(prisma, createServiceContext(dev1.auth!), {});
    const dev2AfterPriority = await listMyNotifications(prisma, createServiceContext(dev2.auth!), {});
    const pmAfterPriority = await listMyNotifications(prisma, createServiceContext(pm.auth!), {});
    expect(adminAfterPriority.items.some((i) => i.eventType === "PROJECT_PRIORITY_CHANGED")).toBe(true);
    expect(dev1AfterPriority.items.some((i) => i.eventType === "PROJECT_PRIORITY_CHANGED")).toBe(true);
    expect(dev2AfterPriority.items.some((i) => i.eventType === "PROJECT_PRIORITY_CHANGED")).toBe(true);
    expect(pmAfterPriority.items.some((i) => i.eventType === "PROJECT_PRIORITY_CHANGED")).toBe(false);

    // 2. Developer 1 posts a regular (non-blocker) Developer Update -> Admin, PM, SM, SalesA & Dev2 notified
    const devUpdate = await createProjectUpdate(prisma, createServiceContext(dev1.auth!), project.id, {
      updateType: "DEVELOPER_UPDATE",
      visibility: "INTERNAL",
      title: "Implemented Auth Middleware",
      content: "Completed cookie session validation and RBAC checks.",
      hasBlocker: false,
    });

    const adminAfterDevUpdate = await listMyNotifications(prisma, createServiceContext(admin.auth!), {});
    const pmAfterDevUpdate = await listMyNotifications(prisma, createServiceContext(pm.auth!), {});
    const dev2AfterDevUpdate = await listMyNotifications(prisma, createServiceContext(dev2.auth!), {});
    const dev1AfterOwnUpdate = await listMyNotifications(prisma, createServiceContext(dev1.auth!), {});
    expect(adminAfterDevUpdate.items.some((i) => i.eventType === "DEVELOPER_UPDATE_POSTED")).toBe(true);
    expect(pmAfterDevUpdate.items.some((i) => i.eventType === "DEVELOPER_UPDATE_POSTED")).toBe(true);
    expect(dev2AfterDevUpdate.items.some((i) => i.eventType === "DEVELOPER_UPDATE_POSTED")).toBe(true);
    expect(dev1AfterOwnUpdate.items.some((i) => i.eventType === "DEVELOPER_UPDATE_POSTED")).toBe(false);

    // 3. PM comments on Developer 1's update -> ALL included developers (Dev1 AND Dev2) get notified
    const comment = await addProjectUpdateComment(prisma, createServiceContext(pm.auth!), devUpdate.id, {
      content: "Looks great! Please make sure edge timeout tests are added too.",
    });
    expect(comment.content).toContain("edge timeout tests");

    const dev1AfterComment = await listMyNotifications(prisma, createServiceContext(dev1.auth!), {});
    const dev2AfterComment = await listMyNotifications(prisma, createServiceContext(dev2.auth!), {});
    const outsiderAfterComment = await listMyNotifications(
      prisma,
      createServiceContext(outsiderDev.auth!),
      {},
    );
    expect(dev1AfterComment.items.some((i) => i.eventType === "PROJECT_UPDATE_COMMENTED")).toBe(true);
    expect(dev2AfterComment.items.some((i) => i.eventType === "PROJECT_UPDATE_COMMENTED")).toBe(true);
    expect(outsiderAfterComment.items.some((i) => i.eventType === "PROJECT_UPDATE_COMMENTED")).toBe(
      false,
    );

    const listedUpdates = await listProjectUpdates(prisma, createServiceContext(dev1.auth!), {
      projectId: project.id,
      updateType: "DEVELOPER_UPDATE",
    });
    expect(listedUpdates.items[0]?.comments?.length).toBe(1);
    expect(listedUpdates.items[0]?.comments?.[0]?.content).toContain("edge timeout tests");

    // Verify route-level security on POST /api/project-updates/[id]/comments (403 for unassigned outsider, 201 for PM)
    const loginOutsider = await loginPost(
      new Request(`${ORIGIN}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json", origin: ORIGIN, host: "localhost:3000" },
        body: JSON.stringify({ email: outsiderDev.email, password: "StageDTestPass123!" }),
      }),
    );
    applySetCookie(loginOutsider);
    const outsiderCommentRes = await projectUpdateCommentsPost(
      new Request(`${ORIGIN}/api/project-updates/${devUpdate.id}/comments`, {
        method: "POST",
        headers: { "Content-Type": "application/json", origin: ORIGIN, host: "localhost:3000" },
        body: JSON.stringify({ content: "Unauthorized comment" }),
      }),
      { params: Promise.resolve({ id: devUpdate.id }) },
    );
    expect(outsiderCommentRes.status).toBe(403);

    // 4. Sales Shift Handover submitted & acknowledged -> Developers receive NO handover notifications,
    //    while PM/SM/Admin get sanitized HANDOVER_COMPLETED and confidential remarks stay masked on timeline
    const tomorrow = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
    const handover = await createHandover(prisma, createServiceContext(salesA.auth!), {
      projectId: project.id,
      incomingEmployeeId: salesB.employeeId,
      lastCommunication: "CONFIDENTIAL-PRICING-TALK: Discussed internal discount margin.",
      conversationStatus: "Waiting on confirmation",
      latestRequirements: "Standard staging review",
      pendingActions: "CONFIDENTIAL-PENDING: Call CFO tomorrow.",
      nextFollowUpAt: tomorrow,
      submitImmediately: true,
    });
    await acknowledgeHandover(prisma, createServiceContext(salesB.auth!), handover.id, {
      acknowledgementNote: "Received and taking over client follow-ups.",
    });

    const dev1AfterHandover = await listMyNotifications(prisma, createServiceContext(dev1.auth!), {});
    const dev2AfterHandover = await listMyNotifications(prisma, createServiceContext(dev2.auth!), {});
    const pmAfterHandover = await listMyNotifications(prisma, createServiceContext(pm.auth!), {});
    expect(dev1AfterHandover.items.some((i) => i.eventType.startsWith("HANDOVER"))).toBe(false);
    expect(dev2AfterHandover.items.some((i) => i.eventType.startsWith("HANDOVER"))).toBe(false);
    expect(pmAfterHandover.items.some((i) => i.eventType === "HANDOVER_COMPLETED")).toBe(true);

    const devTimeline = await getProjectCommunicationTimeline(
      prisma,
      createServiceContext(dev1.auth!),
      project.id,
    );
    const devHandoverTimelineItem = devTimeline.items.find((i) => i.kind === "SHIFT_HANDOVER");
    expect(devHandoverTimelineItem).toBeTruthy();
    expect(devHandoverTimelineItem!.body).not.toContain("CONFIDENTIAL-PRICING-TALK");
    expect(devHandoverTimelineItem!.body).not.toContain("CONFIDENTIAL-PENDING");

    // 5. Client Interaction & Internal Communication Note on project -> Developers + PM + Admin get real-time notifications
    await createClientCommunication(prisma, createServiceContext(salesA.auth!), {
      projectId: project.id,
      channel: "MEETING",
      direction: "INBOUND",
      subject: "Client Sprint Review Call",
      summary: "Client confirmed UI theme and requested minor footer adjustment.",
    });
    await createInternalCommunicationNote(prisma, createServiceContext(salesA.auth!), {
      projectId: project.id,
      title: "Delivery Note for Team",
      content: "Client wants staging demo at 4 PM tomorrow.",
    });

    const dev1AfterComms = await listMyNotifications(prisma, createServiceContext(dev1.auth!), {});
    const dev2AfterComms = await listMyNotifications(prisma, createServiceContext(dev2.auth!), {});
    const pmAfterComms = await listMyNotifications(prisma, createServiceContext(pm.auth!), {});
    const adminAfterComms = await listMyNotifications(prisma, createServiceContext(admin.auth!), {});
    expect(dev1AfterComms.items.some((i) => i.eventType === "CLIENT_INTERACTION_RECORDED")).toBe(true);
    expect(dev2AfterComms.items.some((i) => i.eventType === "CLIENT_INTERACTION_RECORDED")).toBe(true);
    expect(dev1AfterComms.items.some((i) => i.eventType === "INTERNAL_NOTE_ADDED")).toBe(true);
    expect(pmAfterComms.items.some((i) => i.eventType === "CLIENT_INTERACTION_RECORDED")).toBe(true);
    expect(adminAfterComms.items.some((i) => i.eventType === "CLIENT_INTERACTION_RECORDED")).toBe(true);
  }, 30_000);
});
