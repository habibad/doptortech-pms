import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { RoleCode, type PrismaClient } from "@/generated/prisma/client";
import { requireDatabaseUrl } from "@/lib/env";
import { ConflictError, ForbiddenError } from "@/lib/errors";
import {
  approveCancellation,
  requestProjectCancellation,
  updateResponsibilityAllocations,
} from "@/modules/cancellations/services/cancellation.service";
import { addClientContact, createClient } from "@/modules/clients/services/client.service";
import { assignQuerySalesMember, createQuery } from "@/modules/clients/services/query.service";
import { reviewDeliverable, submitDeliverable } from "@/modules/deliverables/services/deliverable.service";
import { createMilestone } from "@/modules/milestones/services/milestone.service";
import {
  calculateDeveloperKpi,
  createReportingPeriod,
  publishKpiSnapshot,
} from "@/modules/performance/services/developer-kpi.service";
import { assignProjectMember } from "@/modules/projects/services/assignment.service";
import { launchProjectFromDeal } from "@/modules/projects/services/project-launch.service";
import {
  confirmProjectDelivery,
  createSalesBriefVersion,
  recordClientApproval,
  verifySalesBrief,
} from "@/modules/projects/services/project.service";
import { createRefundRequest, transitionRefundStatus } from "@/modules/refunds/services/refund.service";
import {
  getAgencyDashboardSummary,
  getCancellationRefundReport,
  getEmployeePerformanceReport,
  getExecutiveOverviewReport,
  getProjectDeliveryReport,
  getSalesCrmReport,
} from "@/modules/reports/services/report-analytics.service";
import {
  createOrRecalculateMonthlyReport,
  createReportCorrectionVersion,
  exportPersistedReportCsv,
  getPersistedMonthlyReportDetail,
  publishMonthlyReport,
} from "@/modules/reports/services/report-snapshot.service";
import { convertQueryToDeal } from "@/modules/sales/services/deal.service";
import { createProposal } from "@/modules/sales/services/proposal.service";
import { assignTaskDevelopers, createTask, transitionTaskStatus } from "@/modules/tasks/services/task.service";
import { createUserSession, hashPassword, validateSessionToken } from "@/server/auth";
import { createPrismaClient } from "@/server/database/prisma-client";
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
import { GET as exportReportGet } from "@/app/api/reports/[id]/export/route";
import { POST as publishReportPost } from "@/app/api/reports/[id]/publish/route";
import { POST as versionReportPost } from "@/app/api/reports/[id]/versions/route";
import { GET as dashboardGet } from "@/app/api/reports/dashboard/route";
import { POST as monthlyReportPost } from "@/app/api/reports/monthly/route";
import { GET as overviewGet } from "@/app/api/reports/overview/route";
import { GET as performanceGet } from "@/app/api/reports/performance/route";
import { GET as projectsReportGet } from "@/app/api/reports/projects/route";
import { GET as refundsReportGet } from "@/app/api/reports/refunds/route";
import { GET as salesReportGet } from "@/app/api/reports/sales/route";

const TEST_DOMAIN = "stage24f-reports-db.doptortech.local";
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

describe("Stage 2.4F Monthly Reports, Analytics, Versioning & Final RBAC Integration", () => {
  let prisma: PrismaClient;
  const originalSmtpHost = process.env.SMTP_HOST;
  const originalSmtpFrom = process.env.SMTP_FROM;
  const createdUserIds: string[] = [];
  const createdClientIds: string[] = [];
  const createdQueryIds: string[] = [];
  const createdProjectIds: string[] = [];
  const createdPeriodIds: string[] = [];

  async function seedActor(roleCode: RoleCode): Promise<{
    userId: string;
    employeeId: string;
    email: string;
    auth: AuthorizationContext;
  }> {
    const suffix = randomUUID().slice(0, 8);
    const email = `stagef-${roleCode.toLowerCase()}-${suffix}@${TEST_DOMAIN}`;
    const passwordHash = await hashPassword("StageFTestPass123!");
    const role = await prisma.role.findUniqueOrThrow({ where: { code: roleCode } });
    const dept = await prisma.department.findFirstOrThrow({ where: { isActive: true } });

    const created = await prisma.user.create({
      data: {
        name: `StageF ${roleCode} ${suffix}`,
        email,
        passwordHash,
        isActive: true,
        userRoles: { create: { roleId: role.id } },
        employee: {
          create: {
            departmentId: dept.id,
            designation: `${roleCode} Analyst`,
            employmentType: "FULL_TIME",
            joinedAt: new Date("2026-01-01T00:00:00.000Z"),
            isActive: true,
          },
        },
      },
      include: { employee: true },
    });

    createdUserIds.push(created.id);
    const session = await createUserSession(prisma, { userId: created.id });
    const validated = await validateSessionToken(prisma, session.rawToken);
    if (!validated) throw new Error("Failed to validate Stage F test session");
    const auth = await resolveAuthorizationContext(prisma, validated);

    return {
      userId: created.id,
      employeeId: created.employee!.id,
      email,
      auth,
    };
  }

  async function loginViaCookie(email: string) {
    activeCookieJar = {};
    const res = await loginPost(
      new Request(`${ORIGIN}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json", origin: ORIGIN, host: "localhost:3000" },
        body: JSON.stringify({ email, password: "StageFTestPass123!" }),
      }),
    );
    expect(res.status).toBe(200);
    applySetCookie(res);
  }

  async function cleanupStageFTestData() {
    const orphanClients = await prisma.client.findMany({
      where: { companyName: { startsWith: "StageF " } },
      select: { id: true },
    });
    const allClientIds = Array.from(new Set([...createdClientIds, ...orphanClients.map((c) => c.id)]));

    const orphanProjects = allClientIds.length
      ? await prisma.project.findMany({
          where: { clientId: { in: allClientIds } },
          select: { id: true },
        })
      : [];
    const allProjectIds = Array.from(new Set([...createdProjectIds, ...orphanProjects.map((p) => p.id)]));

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
    const allEmployees = allUserIds.length
      ? await prisma.employee.findMany({ where: { userId: { in: allUserIds } }, select: { id: true } })
      : [];
    const allEmployeeIds = allEmployees.map((e) => e.id);

    const orphanPeriods = await prisma.reportingPeriod.findMany({
      where: { periodName: { startsWith: "StageF Period " } },
      select: { id: true },
    });
    const allPeriodIds = Array.from(new Set([...createdPeriodIds, ...orphanPeriods.map((p) => p.id)]));

    const deals = allQueryIds.length
      ? await prisma.deal.findMany({ where: { queryId: { in: allQueryIds } }, select: { id: true } })
      : [];
    const dealIds = deals.map((d) => d.id);

    await prisma.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(`SET LOCAL session_replication_role = 'replica'`);

      if (allPeriodIds.length > 0 || allEmployeeIds.length > 0) {
        const reports = await tx.monthlyReport.findMany({
          where: {
            OR: [
              ...(allPeriodIds.length > 0 ? [{ periodId: { in: allPeriodIds } }] : []),
              ...(allEmployeeIds.length > 0 ? [{ generatedById: { in: allEmployeeIds } }] : []),
            ],
          },
          select: { id: true },
        });
        const reportIds = reports.map((r) => r.id);
        if (reportIds.length > 0) {
          await tx.monthlyEmployeeReport.deleteMany({ where: { reportId: { in: reportIds } } });
          await tx.monthlyReportMetric.deleteMany({ where: { reportId: { in: reportIds } } });
          await tx.monthlyReport.deleteMany({ where: { id: { in: reportIds } } });
        }
      }

      if (allEmployeeIds.length > 0 || allPeriodIds.length > 0) {
        const kpis = await tx.employeeKpiResult.findMany({
          where: {
            OR: [
              ...(allEmployeeIds.length > 0 ? [{ employeeId: { in: allEmployeeIds } }] : []),
              ...(allPeriodIds.length > 0 ? [{ periodId: { in: allPeriodIds } }] : []),
            ],
          },
          select: { id: true },
        });
        const kpiIds = kpis.map((k) => k.id);
        if (kpiIds.length > 0) {
          await tx.employeeKpiMetricResult.deleteMany({ where: { kpiResultId: { in: kpiIds } } });
          await tx.employeeKpiResult.deleteMany({ where: { id: { in: kpiIds } } });
        }
      }

      if (allPeriodIds.length > 0) {
        await tx.reportingPeriod.deleteMany({ where: { id: { in: allPeriodIds } } });
      }

      if (allProjectIds.length > 0) {
        const cancellations = await tx.projectCancellation.findMany({
          where: { projectId: { in: allProjectIds } },
          select: { id: true },
        });
        const cancellationIds = cancellations.map((c) => c.id);
        if (cancellationIds.length > 0) {
          const refunds = await tx.refund.findMany({
            where: { cancellationId: { in: cancellationIds } },
            select: { id: true },
          });
          const refundIds = refunds.map((r) => r.id);
          if (refundIds.length > 0) {
            await tx.refundTransactionEvent.deleteMany({ where: { refundId: { in: refundIds } } });
            await tx.refund.deleteMany({ where: { id: { in: refundIds } } });
          }
          await tx.responsibilityAllocationHistory.deleteMany({
            where: { cancellationId: { in: cancellationIds } },
          });
          await tx.responsibilityAllocation.deleteMany({
            where: { cancellationId: { in: cancellationIds } },
          });
          await tx.projectCancellation.deleteMany({ where: { id: { in: cancellationIds } } });
        }
        await tx.deliverableReview.deleteMany({
          where: { deliverable: { projectId: { in: allProjectIds } } },
        });
        await tx.deliverable.deleteMany({ where: { projectId: { in: allProjectIds } } });
        await tx.taskComment.deleteMany({ where: { task: { projectId: { in: allProjectIds } } } });
        await tx.taskStatusHistory.deleteMany({
          where: { task: { projectId: { in: allProjectIds } } },
        });
        await tx.taskAssignment.deleteMany({ where: { task: { projectId: { in: allProjectIds } } } });
        await tx.task.deleteMany({ where: { projectId: { in: allProjectIds } } });
        await tx.milestone.deleteMany({ where: { projectId: { in: allProjectIds } } });
        await tx.projectActivity.deleteMany({ where: { projectId: { in: allProjectIds } } });
        await tx.projectStatusHistory.deleteMany({ where: { projectId: { in: allProjectIds } } });
        await tx.projectAssignment.deleteMany({ where: { projectId: { in: allProjectIds } } });
        await tx.projectService.deleteMany({ where: { projectId: { in: allProjectIds } } });
        await tx.projectSalesBrief.deleteMany({ where: { projectId: { in: allProjectIds } } });
        await tx.notificationDelivery.deleteMany({
          where: { notification: { projectId: { in: allProjectIds } } },
        });
        await tx.notification.deleteMany({ where: { projectId: { in: allProjectIds } } });
        await tx.project.deleteMany({ where: { id: { in: allProjectIds } } });
      }

      if (allUserIds.length > 0 || allClientIds.length > 0 || allQueryIds.length > 0) {
        await tx.auditLog.deleteMany({
          where: {
            OR: [
              ...(allUserIds.length > 0 ? [{ actorId: { in: allUserIds } }] : []),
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
        await tx.dealService.deleteMany({ where: { dealId: { in: dealIds } } });
        await tx.deal.deleteMany({ where: { id: { in: dealIds } } });
      }
      if (allQueryIds.length > 0) {
        await tx.queryActivity.deleteMany({ where: { queryId: { in: allQueryIds } } });
        await tx.queryAssignment.deleteMany({ where: { queryId: { in: allQueryIds } } });
        await tx.clientInteraction.deleteMany({ where: { queryId: { in: allQueryIds } } });
        await tx.proposal.deleteMany({ where: { queryId: { in: allQueryIds } } });
        await tx.clientQuery.deleteMany({ where: { id: { in: allQueryIds } } });
      }
      if (allClientIds.length > 0) {
        await tx.clientInteraction.deleteMany({ where: { clientId: { in: allClientIds } } });
        await tx.clientContact.deleteMany({ where: { clientId: { in: allClientIds } } });
        await tx.client.deleteMany({ where: { id: { in: allClientIds } } });
      }
      if (allUserIds.length > 0) {
        await tx.notificationDelivery.deleteMany({
          where: { notification: { userId: { in: allUserIds } } },
        });
        await tx.notification.deleteMany({ where: { userId: { in: allUserIds } } });
        await tx.userSession.deleteMany({ where: { userId: { in: allUserIds } } });
        await tx.userRole.deleteMany({ where: { userId: { in: allUserIds } } });
        await tx.employee.deleteMany({ where: { userId: { in: allUserIds } } });
        await tx.user.deleteMany({ where: { id: { in: allUserIds } } });
      }
    });
  }

  beforeAll(async () => {
    delete process.env.SMTP_HOST;
    delete process.env.SMTP_FROM;
    prisma = createPrismaClient(requireDatabaseUrl());
    await cleanupStageFTestData();
  }, 60_000);

  afterAll(async () => {
    if (originalSmtpHost === undefined) delete process.env.SMTP_HOST;
    else process.env.SMTP_HOST = originalSmtpHost;
    if (originalSmtpFrom === undefined) delete process.env.SMTP_FROM;
    else process.env.SMTP_FROM = originalSmtpFrom;
    await cleanupStageFTestData();
    await prisma.$disconnect();
  }, 60_000);

  beforeEach(() => {
    activeCookieJar = {};
  });

  it("enforces operational vs cohort separation, timezone boundaries, cancellation/refund reconciliation, KPI rules, versioning, immutability, concurrency, and RBAC", async () => {
    const admin = await seedActor("ADMIN_CEO");
    const assigner = await seedActor("PROJECT_ASSIGNER");
    const pm = await seedActor("PROJECT_MANAGER");
    const sm = await seedActor("SALES_MANAGER");
    const salesMember = await seedActor("SALES_MEMBER");
    const devA = await seedActor("DEVELOPER");
    const devIdle = await seedActor("DEVELOPER");

    const adminCtx = createServiceContext(admin.auth);
    const assignerCtx = createServiceContext(assigner.auth);
    const pmCtx = createServiceContext(pm.auth);
    const smCtx = createServiceContext(sm.auth);
    const salesCtx = createServiceContext(salesMember.auth);
    const devACtx = createServiceContext(devA.auth);
    const devIdleCtx = createServiceContext(devIdle.auth);

    const leadSource = await prisma.leadSource.findFirstOrThrow({ where: { isActive: true } });
    const service = await prisma.service.findFirstOrThrow({ where: { isActive: true } });
    const cancelReason = await prisma.cancellationReason.findFirstOrThrow({ where: { isActive: true } });

    const client = await createClient(prisma, smCtx, {
      companyName: `StageF Analytics Co ${randomUUID().slice(0, 6)}`,
      country: "Bangladesh",
      clientType: "ENTERPRISE",
      status: "ACTIVE",
    });
    createdClientIds.push(client.id);

    const contact = await addClientContact(prisma, smCtx, client.id, {
      name: "Nadia Rahman",
      email: `nadia-${randomUUID().slice(0, 6)}@stagef.example`,
      designation: "CTO",
      isPrimary: true,
    });

    // Use isolated test historical year/months 2024-06 (prev cohort) & 2024-07 (report month) so existing DB data never skews assertions
    // QueryCohort: received 2024-06-15 -> qualified 2024-07-02 -> confirmed deal 2024-07-05 -> launched 2024-07-06 -> delivered 2024-07-16
    const qCohort = await createQuery(prisma, smCtx, {
      clientId: client.id,
      leadSourceId: leadSource.id,
      subject: "Cohort Query Received June",
      requirements: "CRM and Project Tracking rollout.",
      estimatedBudget: 3000,
      currency: "USD",
      serviceIds: [service.id],
    });
    createdQueryIds.push(qCohort.id);
    await assignQuerySalesMember(prisma, smCtx, qCohort.id, { employeeId: salesMember.employeeId });

    const propCohort = await createProposal(prisma, smCtx, {
      queryId: qCohort.id,
      currency: "USD",
      sendImmediately: true,
      items: [{ serviceId: service.id, scopeDescription: "Core Web Portal", amount: 3000 }],
    });
    const dealCohort = await convertQueryToDeal(prisma, smCtx, {
      queryId: qCohort.id,
      outcome: "CONFIRMED",
      acceptedProposalId: propCohort.id,
      confirmedBudget: 3000,
      currency: "USD",
    });

    // Adjust exact historical timestamps strictly on our isolated test records
    await prisma.clientQuery.update({
      where: { id: qCohort.id },
      data: {
        receivedAt: new Date("2024-06-15T10:00:00.000Z"),
        qualifiedAt: new Date("2024-07-02T10:00:00.000Z"),
      },
    });
    await prisma.deal.update({
      where: { id: dealCohort.id },
      data: { confirmedAt: new Date("2024-07-05T10:00:00.000Z") },
    });

    const projDelivered = await launchProjectFromDeal(prisma, assignerCtx, {
      dealId: dealCohort.id,
      title: "StageF Delivered Project",
      description: "Full delivery lifecycle test.",
      priority: "HIGH",
      launchDate: "2024-07-06",
      deadline: "2024-07-30",
      projectManagerEmployeeId: pm.employeeId,
      salesManagerEmployeeId: sm.employeeId,
    });
    createdProjectIds.push(projDelivered.id);

    await assignProjectMember(prisma, pmCtx, projDelivered.id, {
      employeeId: devA.employeeId,
      assignmentRole: "PRIMARY_DEVELOPER",
    });
    await assignProjectMember(prisma, smCtx, projDelivered.id, {
      employeeId: salesMember.employeeId,
      assignmentRole: "SALES_MEMBER",
    });
    const brief1 = await createSalesBriefVersion(prisma, salesCtx, projDelivered.id, {
      clientRequirements: "Build CRM analytics",
      agreedScope: "Phase 1",
      agreedBudget: "USD 3,000",
      clientCommitments: "Weekly sync",
    });
    await verifySalesBrief(prisma, smCtx, projDelivered.id, brief1.salesBriefs[0]!.id);
    const ms1 = await createMilestone(prisma, pmCtx, {
      projectId: projDelivered.id,
      title: "Delivery MS1",
      startDate: "2024-07-06",
      deadline: "2024-07-20",
    });
    const task1 = await createTask(prisma, pmCtx, {
      projectId: projDelivered.id,
      milestoneId: ms1.id,
      title: "Deliver Analytics Core",
      description: "Build analytics module",
      priority: "HIGH",
      weight: 5,
      deadline: "2024-07-15",
    });
    await assignTaskDevelopers(prisma, pmCtx, task1.id, {
      assignments: [{ employeeId: devA.employeeId, contributionShare: 100 }],
    });
    await transitionTaskStatus(prisma, devACtx, task1.id, { statusCode: "IN_PROGRESS" });
    await transitionTaskStatus(prisma, devACtx, task1.id, { statusCode: "SUBMITTED_UNDER_REVIEW" });
    const del1 = await submitDeliverable(prisma, devACtx, {
      taskId: task1.id,
      deliverableType: "CODE_PR",
      title: "Analytics Release",
      description: "Release v1 analytics",
      referenceUrl: "https://github.com/doptortech/pms/pull/200",
    });
    await reviewDeliverable(prisma, pmCtx, del1.id, {
      decision: "APPROVED",
      reviewType: "INTERNAL_REVIEW",
      feedback: "Approved release",
    });
    await transitionTaskStatus(prisma, pmCtx, task1.id, { statusCode: "APPROVED_COMPLETED" });
    await recordClientApproval(prisma, smCtx, projDelivered.id, {
      clientContactId: contact.id,
      approvalStatus: "APPROVED",
      approvalNotes: "Approved by CTO",
    });
    await confirmProjectDelivery(prisma, pmCtx, projDelivered.id, {
      deliveryNotes: "Delivered to client",
    });
    await prisma.project.update({
      where: { id: projDelivered.id },
      data: { deliveredAt: new Date("2024-07-16T10:00:00.000Z") },
    });

    // QueryBoundary: received at 2024-06-30T18:30:00Z = 2024-07-01T00:30:00+06:00 in Asia/Dhaka!
    // Must appear in 2024-07 under Asia/Dhaka, NOT under UTC!
    const qBoundary = await createQuery(prisma, smCtx, {
      clientId: client.id,
      leadSourceId: leadSource.id,
      subject: "Dhaka Boundary July Start",
      requirements: "Tests Asia/Dhaka midnight boundary.",
      estimatedBudget: 1200,
      currency: "USD",
      serviceIds: [service.id],
    });
    createdQueryIds.push(qBoundary.id);
    await prisma.clientQuery.update({
      where: { id: qBoundary.id },
      data: { receivedAt: new Date("2024-06-30T18:30:00.000Z") },
    });

    // Second project: Tasks 100% completed, NOT delivered yet; plus Cancelled project with refunds
    const qTasks100 = await createQuery(prisma, smCtx, {
      clientId: client.id,
      leadSourceId: leadSource.id,
      subject: "Tasks 100 Not Delivered",
      requirements: "Verify task 100% != delivered.",
      estimatedBudget: 1000,
      currency: "USD",
      serviceIds: [service.id],
    });
    createdQueryIds.push(qTasks100.id);
    await prisma.clientQuery.update({
      where: { id: qTasks100.id },
      data: { receivedAt: new Date("2024-06-20T10:00:00.000Z") },
    });
    const prop2 = await createProposal(prisma, smCtx, {
      queryId: qTasks100.id,
      currency: "USD",
      sendImmediately: true,
      items: [{ serviceId: service.id, scopeDescription: "Tasks 100 Check", amount: 1000 }],
    });
    const deal2 = await convertQueryToDeal(prisma, smCtx, {
      queryId: qTasks100.id,
      outcome: "CONFIRMED",
      acceptedProposalId: prop2.id,
      confirmedBudget: 1000,
      currency: "USD",
    });
    await prisma.deal.update({
      where: { id: deal2.id },
      data: { confirmedAt: new Date("2024-06-22T10:00:00.000Z") },
    });
    const projTasks100 = await launchProjectFromDeal(prisma, assignerCtx, {
      dealId: deal2.id,
      title: "StageF Pending Delivery Project",
      description: "100% tasks done without confirm delivery.",
      priority: "MEDIUM",
      launchDate: "2024-06-25",
      deadline: "2024-07-25",
      projectManagerEmployeeId: pm.employeeId,
      salesManagerEmployeeId: sm.employeeId,
    });
    createdProjectIds.push(projTasks100.id);
    await assignProjectMember(prisma, pmCtx, projTasks100.id, {
      employeeId: devA.employeeId,
      assignmentRole: "PRIMARY_DEVELOPER",
    });
    await assignProjectMember(prisma, smCtx, projTasks100.id, {
      employeeId: salesMember.employeeId,
      assignmentRole: "SALES_MEMBER",
    });
    const brief2 = await createSalesBriefVersion(prisma, salesCtx, projTasks100.id, {
      clientRequirements: "Verify task progress rule",
      agreedScope: "Phase 1",
      agreedBudget: "USD 1,000",
      clientCommitments: "Weekly review",
    });
    await verifySalesBrief(prisma, smCtx, projTasks100.id, brief2.salesBriefs[0]!.id);
    const ms2 = await createMilestone(prisma, pmCtx, {
      projectId: projTasks100.id,
      title: "MS2",
      startDate: "2024-06-25",
      deadline: "2024-07-20",
    });
    const task2 = await createTask(prisma, pmCtx, {
      projectId: projTasks100.id,
      milestoneId: ms2.id,
      title: "Complete Leaf Work",
      description: "100% complete leaf task",
      priority: "MEDIUM",
      weight: 5,
      deadline: "2024-07-10",
    });
    await assignTaskDevelopers(prisma, pmCtx, task2.id, {
      assignments: [{ employeeId: devA.employeeId, contributionShare: 100 }],
    });
    await transitionTaskStatus(prisma, devACtx, task2.id, { statusCode: "IN_PROGRESS" });
    await transitionTaskStatus(prisma, devACtx, task2.id, { statusCode: "SUBMITTED_UNDER_REVIEW" });
    await transitionTaskStatus(prisma, pmCtx, task2.id, { statusCode: "APPROVED_COMPLETED" });

    // Third project: Cancelled 2024-07-18 with $300 processed + $100 FAILED + $100 REJECTED refunds
    const qCancel = await createQuery(prisma, smCtx, {
      clientId: client.id,
      leadSourceId: leadSource.id,
      subject: "Cancelled July Case",
      requirements: "Cancellation report check.",
      estimatedBudget: 1500,
      currency: "USD",
      serviceIds: [service.id],
    });
    createdQueryIds.push(qCancel.id);
    await prisma.clientQuery.update({
      where: { id: qCancel.id },
      data: { receivedAt: new Date("2024-06-10T10:00:00.000Z") },
    });
    const prop3 = await createProposal(prisma, smCtx, {
      queryId: qCancel.id,
      currency: "USD",
      sendImmediately: true,
      items: [{ serviceId: service.id, scopeDescription: "Cancelled scope", amount: 1500 }],
    });
    const deal3 = await convertQueryToDeal(prisma, smCtx, {
      queryId: qCancel.id,
      outcome: "CONFIRMED",
      acceptedProposalId: prop3.id,
      confirmedBudget: 1500,
      currency: "USD",
    });
    await prisma.deal.update({
      where: { id: deal3.id },
      data: { confirmedAt: new Date("2024-06-12T10:00:00.000Z") },
    });
    const projCancel = await launchProjectFromDeal(prisma, assignerCtx, {
      dealId: deal3.id,
      title: "StageF Cancelled July",
      description: "Cancelled in July.",
      priority: "HIGH",
      launchDate: "2024-06-14",
      deadline: "2024-07-28",
      projectManagerEmployeeId: pm.employeeId,
      salesManagerEmployeeId: sm.employeeId,
    });
    createdProjectIds.push(projCancel.id);

    const canCase = await requestProjectCancellation(prisma, pmCtx, {
      projectId: projCancel.id,
      reasonId: cancelReason.id,
      cancellationDetails: "Client halted scope in July.",
      approvedRefundAmount: 500,
    });
    await updateResponsibilityAllocations(prisma, pmCtx, canCase.id, {
      allocations: [
        { employeeId: devA.employeeId, responsibilityShare: 60, justification: "Delayed build." },
        { employeeId: salesMember.employeeId, responsibilityShare: 40, justification: "Scope gap." },
      ],
    });
    await approveCancellation(prisma, adminCtx, canCase.id, { approvedRefundAmount: 500 });
    const cancelledProjectNow = await prisma.project.findUniqueOrThrow({
      where: { id: projCancel.id },
      select: { status: true, cancelledAt: true },
    });
    expect(cancelledProjectNow.status).toBe("CANCELLED");
    expect(cancelledProjectNow.cancelledAt).not.toBeNull();
    await prisma.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(`SET LOCAL session_replication_role = 'replica'`);
      await tx.projectCancellation.update({
        where: { id: canCase.id },
        data: {
          requestedAt: new Date("2024-07-17T10:00:00.000Z"),
          approvedAt: new Date("2024-07-18T10:00:00.000Z"),
          cancelledAt: new Date("2024-07-18T10:00:00.000Z"),
        },
      });
      await tx.project.update({
        where: { id: projCancel.id },
        data: { cancelledAt: new Date("2024-07-18T10:00:00.000Z") },
      });
    });

    const rProc = await createRefundRequest(prisma, adminCtx, {
      cancellationId: canCase.id,
      refundAmount: 300,
      refundReason: "Processed tranche",
      paymentMethod: "WIRE_TRANSFER",
    });
    await transitionRefundStatus(prisma, adminCtx, rProc.id, { action: "APPROVE" });
    await transitionRefundStatus(prisma, adminCtx, rProc.id, {
      action: "PROCESS",
      paymentMethod: "WIRE_TRANSFER",
      paymentReference: "STAGEF-WIRE-300",
    });
    await prisma.refund.update({
      where: { id: rProc.id },
      data: { processedAt: new Date("2024-07-19T10:00:00.000Z") },
    });

    const rFail = await createRefundRequest(prisma, adminCtx, {
      cancellationId: canCase.id,
      refundAmount: 100,
      refundReason: "Failed bank attempt",
      paymentMethod: "BANK_TRANSFER",
    });
    await transitionRefundStatus(prisma, adminCtx, rFail.id, { action: "APPROVE" });
    await transitionRefundStatus(prisma, adminCtx, rFail.id, {
      action: "MARK_FAILED",
      notes: "Account closed",
    });
    await prisma.refund.update({
      where: { id: rFail.id },
      data: { createdAt: new Date("2024-07-20T10:00:00.000Z") },
    });

    const rRej = await createRefundRequest(prisma, adminCtx, {
      cancellationId: canCase.id,
      refundAmount: 100,
      refundReason: "Rejected duplicate claim",
    });
    await transitionRefundStatus(prisma, adminCtx, rRej.id, {
      action: "REJECT",
      notes: "Duplicate invoice",
    });
    await prisma.refund.update({
      where: { id: rRej.id },
      data: { createdAt: new Date("2024-07-21T10:00:00.000Z") },
    });

    // Align test task & deliverable timestamps cleanly to July 2024 for period KPI calculation
    await prisma.taskAssignment.updateMany({
      where: { taskId: { in: [task1.id, task2.id] } },
      data: { assignedAt: new Date("2024-07-07T09:00:00.000Z") },
    });
    await prisma.task.updateMany({
      where: { id: { in: [task1.id, task2.id] } },
      data: {
        createdAt: new Date("2024-07-07T09:00:00.000Z"),
        completedAt: new Date("2024-07-14T10:00:00.000Z"),
      },
    });
    await prisma.deliverable.update({
      where: { id: del1.id },
      data: {
        submittedAt: new Date("2024-07-13T10:00:00.000Z"),
        approvedAt: new Date("2024-07-14T10:00:00.000Z"),
      },
    });
    await prisma.deliverableReview.updateMany({
      where: { deliverableId: del1.id },
      data: { reviewedAt: new Date("2024-07-14T10:00:00.000Z") },
    });

    // Reporting period 2024-07 Monthly + Published Developer KPI + INSUFFICIENT_DATA
    const julyPeriod = await createReportingPeriod(prisma, adminCtx, {
      periodName: `StageF Period 2024-07 ${randomUUID().slice(0, 6)}`,
      startDate: "2024-07-01",
      endDate: "2024-07-31",
      periodType: "MONTHLY",
    });
    createdPeriodIds.push(julyPeriod.id);

    const kpiDevA = await calculateDeveloperKpi(prisma, adminCtx, {
      employeeId: devA.employeeId,
      periodId: julyPeriod.id,
      recalculate: false,
    });
    await publishKpiSnapshot(prisma, adminCtx, kpiDevA.id, { notes: "Official July KPI" });

    const kpiIdle = await calculateDeveloperKpi(prisma, adminCtx, {
      employeeId: devIdle.employeeId,
      periodId: julyPeriod.id,
      recalculate: false,
    });
    expect(kpiIdle.resultStatus).toBe("INSUFFICIENT_DATA");

    // 1. Assert Dhaka vs UTC timezone difference on 2024-07!
    const dhakaJuly = await getExecutiveOverviewReport(prisma, adminCtx, {
      month: "2024-07",
      timezone: "Asia/Dhaka",
    });
    const utcJuly = await getExecutiveOverviewReport(prisma, adminCtx, {
      month: "2024-07",
      timezone: "UTC",
    });
    // Under Asia/Dhaka, qBoundary (2024-06-30T18:30Z) falls INSIDE July! Under UTC, it stays in June!
    expect(dhakaJuly.operational.totalQueriesReceived).toBe(
      utcJuly.operational.totalQueriesReceived + 1,
    );
    expect(dhakaJuly.operational.confirmedDeals).toBeGreaterThanOrEqual(1);
    expect(dhakaJuly.operational.projectsDelivered).toBe(1);
    expect(dhakaJuly.operational.projectsCancelled).toBe(1);
    expect(dhakaJuly.operational.approvedRefundAmount).toBe(500);
    expect(dhakaJuly.operational.processedRefundAmount).toBe(300);

    // 2. Assert June Cohort Conversion differs cleanly from July Operational
    const dhakaJune = await getExecutiveOverviewReport(prisma, adminCtx, {
      month: "2024-06",
      timezone: "Asia/Dhaka",
    });
    expect(dhakaJune.cohortConversion.queriesInCohort).toBeGreaterThanOrEqual(3);
    expect(dhakaJune.cohortConversion.deliveredFromCohort).toBeGreaterThanOrEqual(1);

    // 3. Assert 100% completed tasks != DELIVERED in Project Delivery Report
    const projReport = await getProjectDeliveryReport(prisma, adminCtx, {
      month: "2024-07",
      timezone: "Asia/Dhaka",
    });
    expect(projReport.summary.projectsDeliveredInPeriod).toBe(1);
    expect(projReport.summary.projectsCancelledInPeriod).toBe(1);
    expect(projReport.summary.taskCompletedPendingDeliveryCount).toBeGreaterThanOrEqual(1);
    expect((projReport.byLeadSource ?? []).length).toBeGreaterThanOrEqual(1);
    const julyTrend = projReport.monthlyTrends.find((t) => t.monthKey === "2024-07");
    expect(julyTrend?.cancelledCount).toBe(1);

    // 4. Assert Refund & Cancellation report excludes FAILED & REJECTED from processed total
    const canRefundReport = await getCancellationRefundReport(
      prisma,
      adminCtx,
      { month: "2024-07", timezone: "Asia/Dhaka" },
      true,
    );
    expect(canRefundReport.refundsSummary.processedRefundAmount).toBe(300);
    expect(canRefundReport.refundsSummary.failedRefundCount).toBe(1);
    expect(canRefundReport.refundsSummary.rejectedRefundCount).toBe(1);
    expect(canRefundReport.cancellationsSummary.approvedInPeriod).toBe(1);

    // 5. Assert Employee Performance Report respects 40/25/20/15, INSUFFICIENT_DATA, and NOT_CONFIGURED
    const empPerfReport = await getEmployeePerformanceReport(prisma, adminCtx, {
      periodId: julyPeriod.id,
      timezone: "Asia/Dhaka",
    });
    expect(empPerfReport.approvedDeveloperFormula.metrics.map((m) => m.metricCode)).toEqual([
      "APPROVED_DELIVERABLE_COMPLETION",
      "ONTIME_TASK_COMPLETION",
      "REVISION_REWORK_SCORE",
      "CANCELLATION_IMPACT",
    ]);
    expect(
      empPerfReport.approvedDeveloperFormula.metrics.some((m) => m.metricCode === "QA_PASS_RATE"),
    ).toBe(false);
    expect(empPerfReport.unconfiguredRoleFormulas.every((u) => u.status === "NOT_CONFIGURED")).toBe(
      true,
    );
    expect(
      empPerfReport.developerKpis.some(
        (d) => d.employeeId === devIdle.employeeId && d.resultStatus === "INSUFFICIENT_DATA" && d.finalScore === null,
      ),
    ).toBe(true);

    // 6. Persisted Report Versioning, Publish Immutability, Concurrent Lock & CSV Export
    const draftV1 = await createOrRecalculateMonthlyReport(prisma, adminCtx, {
      periodId: julyPeriod.id,
      reportType: "MONTHLY_EXECUTIVE",
      timezone: "Asia/Dhaka",
      recalculateDraft: true,
      notes: "Initial July executive draft",
    });
    expect(draftV1.reportStatus).toBe("DRAFT");
    expect(draftV1.versionNumber).toBe(1);

    const publishedV1 = await publishMonthlyReport(prisma, adminCtx, draftV1.id, {
      notes: "Approved July release",
    });
    expect(publishedV1.reportStatus).toBe("PUBLISHED");

    // Cannot overwrite or silently recalculate PUBLISHED v1
    await expect(
      createOrRecalculateMonthlyReport(prisma, adminCtx, {
        periodId: julyPeriod.id,
        reportType: "MONTHLY_EXECUTIVE",
        timezone: "Asia/Dhaka",
        recalculateDraft: true,
      }),
    ).rejects.toThrow(ConflictError);

    // PostgreSQL trigger blocks direct DB mutation or deletion on PUBLISHED MonthlyReport & metrics
    await expect(
      prisma.monthlyReport.update({
        where: { id: publishedV1.id },
        data: { notes: "Illegal DB overwrite" },
      }),
    ).rejects.toThrow(/Published monthly reports are immutable/i);

    await expect(
      prisma.monthlyReportMetric.deleteMany({
        where: { reportId: publishedV1.id },
      }),
    ).rejects.toThrow(/immutable/i);

    // Correction creates v2 Draft while preserving v1 immutable
    const draftV2 = await createReportCorrectionVersion(prisma, adminCtx, publishedV1.id, {
      notes: "Post-audit adjustment",
    });
    expect(draftV2.versionNumber).toBe(2);
    expect(draftV2.reportStatus).toBe("DRAFT");

    const v1Check = await getPersistedMonthlyReportDetail(prisma, adminCtx, publishedV1.id);
    expect(v1Check.versionNumber).toBe(1);
    expect(v1Check.reportStatus).toBe("PUBLISHED");
    expect(v1Check.isLatest).toBe(false);

    // Concurrent publication on v2: one wins, second conflicts cleanly via lockReportingPeriodForUpdate
    const [p1, p2] = await Promise.allSettled([
      publishMonthlyReport(prisma, adminCtx, draftV2.id),
      publishMonthlyReport(prisma, adminCtx, draftV2.id),
    ]);
    const fulfilled = [p1, p2].filter((r) => r.status === "fulfilled");
    const rejected = [p1, p2].filter((r) => r.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);

    // CSV export contains exact authorized snapshot values
    const csv = await exportPersistedReportCsv(prisma, adminCtx, publishedV1.id);
    expect(csv.csvContent).toContain("MONTHLY_EXECUTIVE");
    expect(csv.csvContent).toContain("Asia/Dhaka");
    expect(csv.csvContent).toContain("Processed Refund Amount,300");

    // 7. Strict RBAC & Cross-Domain Privacy across Services and HTTP Routes
    // Assigner gets redacted Monthly Overview (no refunds/KPI PII) & Project Report; blocked from Sales/Refunds/Publishing
    const assignerOv = await getExecutiveOverviewReport(prisma, assignerCtx, {
      periodId: julyPeriod.id,
    });
    expect(assignerOv.operational.processedRefundAmount).toBeNull();
    expect(assignerOv.kpiOverview.redacted).toBe(true);
    expect(assignerOv.kpiOverview.publishedDevelopers).toEqual([]);
    await expect(getSalesCrmReport(prisma, assignerCtx)).rejects.toThrow(ForbiddenError);

    // PM sees Developer KPIs on Employee Performance, NOT Sales workload; blocked from Sales Reports
    const pmPerf = await getEmployeePerformanceReport(prisma, pmCtx, { periodId: julyPeriod.id });
    expect(pmPerf.canViewDeveloperKpis).toBe(true);
    expect(pmPerf.canViewSalesWorkload).toBe(false);
    expect(pmPerf.salesWorkload).toEqual([]);
    await expect(getSalesCrmReport(prisma, pmCtx)).rejects.toThrow(ForbiddenError);

    // Sales Manager sees Sales workload on Employee Performance, NOT private Developer KPIs; blocked from Projects Report
    const smPerf = await getEmployeePerformanceReport(prisma, smCtx, { periodId: julyPeriod.id });
    expect(smPerf.canViewDeveloperKpis).toBe(false);
    expect(smPerf.developerKpis).toEqual([]);
    expect(smPerf.canViewSalesWorkload).toBe(true);
    await expect(getProjectDeliveryReport(prisma, smCtx)).rejects.toThrow(ForbiddenError);

    // Developer blocked from ALL /reports/* scopes, while scoped cleanly on Dashboard
    await expect(getExecutiveOverviewReport(prisma, devACtx)).rejects.toThrow(ForbiddenError);
    await expect(getExecutiveOverviewReport(prisma, salesCtx)).rejects.toThrow(ForbiddenError);
    const devDash = await getAgencyDashboardSummary(prisma, devIdleCtx);
    expect(devDash.kpis.activeClientQueries).toBeNull();
    expect(devDash.kpis.totalProjects).toBe(0);

    // HTTP Route Handler security assertions (RBAC 403, CSRF 403, authorized 200)
    await loginViaCookie(devA.email);
    expect(
      (await overviewGet(new Request(`${ORIGIN}/api/reports/overview?month=2024-07`))).status,
    ).toBe(403);
    expect(
      (await salesReportGet(new Request(`${ORIGIN}/api/reports/sales?month=2024-07`))).status,
    ).toBe(403);
    expect(
      (await projectsReportGet(new Request(`${ORIGIN}/api/reports/projects?month=2024-07`))).status,
    ).toBe(403);
    expect(
      (await performanceGet(new Request(`${ORIGIN}/api/reports/performance?month=2024-07`))).status,
    ).toBe(403);
    expect(
      (await refundsReportGet(new Request(`${ORIGIN}/api/reports/refunds?month=2024-07`))).status,
    ).toBe(403);
    expect((await dashboardGet(new Request(`${ORIGIN}/api/reports/dashboard`))).status).toBe(200);

    // Non-publisher PM blocked from creating/publishing/versioning reports; Admin succeeds
    await loginViaCookie(pm.email);
    expect(
      (
        await monthlyReportPost(
          new Request(`${ORIGIN}/api/reports/monthly`, {
            method: "POST",
            headers: { "Content-Type": "application/json", origin: ORIGIN, host: "localhost:3000" },
            body: JSON.stringify({ month: "2024-07" }),
          }),
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await publishReportPost(
          new Request(`${ORIGIN}/api/reports/${publishedV1.id}/publish`, {
            method: "POST",
            headers: { "Content-Type": "application/json", origin: ORIGIN, host: "localhost:3000" },
            body: JSON.stringify({}),
          }),
          { params: Promise.resolve({ id: publishedV1.id }) },
        )
      ).status,
    ).toBe(403);

    // CSRF cross-origin attack blocked even for Admin
    await loginViaCookie(admin.email);
    expect(
      (
        await versionReportPost(
          new Request(`${ORIGIN}/api/reports/${publishedV1.id}/versions`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              origin: "https://evil.example.com",
              host: "localhost:3000",
            },
            body: JSON.stringify({}),
          }),
          { params: Promise.resolve({ id: publishedV1.id }) },
        )
      ).status,
    ).toBe(403);

    const exportHttp = await exportReportGet(
      new Request(`${ORIGIN}/api/reports/${publishedV1.id}/export`),
      { params: Promise.resolve({ id: publishedV1.id }) },
    );
    expect(exportHttp.status).toBe(200);
    expect(exportHttp.headers.get("content-type")).toContain("text/csv");
  }, 60_000);
});
