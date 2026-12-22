import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { RoleCode, type PrismaClient } from "@/generated/prisma/client";
import { requireDatabaseUrl } from "@/lib/env";
import { ConflictError, ForbiddenError, ValidationError } from "@/lib/errors";
import { createClient } from "@/modules/clients/services/client.service";
import { createQuery } from "@/modules/clients/services/query.service";
import { reviewDeliverable, submitDeliverable } from "@/modules/deliverables/services/deliverable.service";
import { createMilestone } from "@/modules/milestones/services/milestone.service";
import {
  approveCancellation,
  getCancellationDetail,
  listCancellations,
  rejectCancellation,
  requestProjectCancellation,
  updateResponsibilityAllocations,
} from "@/modules/cancellations/services/cancellation.service";
import {
  calculateDeveloperKpi,
  createReportingPeriod,
  getEmployeeKpiDetail,
  getKpiDashboard,
  listKpiFormulas,
  publishKpiSnapshot,
} from "@/modules/performance/services/developer-kpi.service";
import {
  createRefundRequest,
  getRefundDetail,
  listRefunds,
  transitionRefundStatus,
} from "@/modules/refunds/services/refund.service";
import { assignProjectMember } from "@/modules/projects/services/assignment.service";
import { launchProjectFromDeal } from "@/modules/projects/services/project-launch.service";
import {
  confirmProjectDelivery,
  createSalesBriefVersion,
  verifySalesBrief,
} from "@/modules/projects/services/project.service";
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
import { PUT as allocationsPut } from "@/app/api/cancellations/[id]/allocations/route";
import { POST as approvePost } from "@/app/api/cancellations/[id]/approve/route";
import { POST as cancellationsPost } from "@/app/api/cancellations/route";
import { POST as kpiPublishPost } from "@/app/api/kpis/[id]/publish/route";
import { POST as kpiCalculatePost } from "@/app/api/kpis/calculate/route";
import { GET as employeeKpiGet } from "@/app/api/kpis/employees/[id]/route";
import { POST as refundTransitionPost } from "@/app/api/refunds/[id]/transition/route";
import { POST as refundsPost } from "@/app/api/refunds/route";

const TEST_DOMAIN = "stage24e-gov-db.doptortech.local";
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

describe("Stage 2.4E Cancellation, Responsibility, Refund & Developer KPI Integration", () => {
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
    const email = `stagee-${roleCode.toLowerCase()}-${suffix}@${TEST_DOMAIN}`;
    const passwordHash = await hashPassword("StageETestPass123!");
    const role = await prisma.role.findUniqueOrThrow({ where: { code: roleCode } });
    const dept = await prisma.department.findFirstOrThrow({ where: { isActive: true } });

    const created = await prisma.user.create({
      data: {
        name: `StageE ${roleCode} ${suffix}`,
        email,
        passwordHash,
        isActive: true,
        userRoles: { create: { roleId: role.id } },
        employee: {
          create: {
            departmentId: dept.id,
            designation: `${roleCode} Tester`,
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
    if (!validated) throw new Error("Failed to validate test user session");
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
        body: JSON.stringify({ email, password: "StageETestPass123!" }),
      }),
    );
    expect(res.status).toBe(200);
    applySetCookie(res);
  }

  async function cleanupStageETestData() {
    const orphanClients = await prisma.client.findMany({
      where: { companyName: { startsWith: "StageE " } },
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
      where: { periodName: { startsWith: "StageE Period " } },
      select: { id: true },
    });
    const allPeriodIds = Array.from(new Set([...createdPeriodIds, ...orphanPeriods.map((p) => p.id)]));

    const deals = allQueryIds.length
      ? await prisma.deal.findMany({
          where: { queryId: { in: allQueryIds } },
          select: { id: true },
        })
      : [];
    const dealIds = deals.map((d) => d.id);

    await prisma.$transaction(async (tx) => {
      // Disable immutable triggers ONLY inside this single cleanup transaction for test isolation
      await tx.$executeRawUnsafe(`SET LOCAL session_replication_role = 'replica'`);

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
          await tx.employeeKpiMetricResult.deleteMany({
            where: { kpiResultId: { in: kpiIds } },
          });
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
        await tx.clientInteraction.deleteMany({ where: { queryId: { in: allQueryIds } } });
        await tx.proposal.deleteMany({ where: { queryId: { in: allQueryIds } } });
        await tx.clientQuery.deleteMany({ where: { id: { in: allQueryIds } } });
      }
      if (allClientIds.length > 0) {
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
    await cleanupStageETestData();
  }, 60_000);

  afterAll(async () => {
    if (originalSmtpHost === undefined) delete process.env.SMTP_HOST;
    else process.env.SMTP_HOST = originalSmtpHost;
    if (originalSmtpFrom === undefined) delete process.env.SMTP_FROM;
    else process.env.SMTP_FROM = originalSmtpFrom;
    await cleanupStageETestData();
    await prisma.$disconnect();
  }, 60_000);

  beforeEach(() => {
    activeCookieJar = {};
  });

  it("enforces Project Cancellation lifecycle, 100% Responsibility Allocation, Staged Refunds, PostgreSQL triggers, and Developer KPI Snapshots", async () => {
    const admin = await seedActor("ADMIN_CEO");
    const assigner = await seedActor("PROJECT_ASSIGNER");
    const pm = await seedActor("PROJECT_MANAGER");
    const sm = await seedActor("SALES_MANAGER");
    const salesMember = await seedActor("SALES_MEMBER");
    const devA = await seedActor("DEVELOPER");
    const devB = await seedActor("DEVELOPER");
    const devIdle = await seedActor("DEVELOPER");

    const adminCtx = createServiceContext(admin.auth);
    const assignerCtx = createServiceContext(assigner.auth);
    const pmCtx = createServiceContext(pm.auth);
    const smCtx = createServiceContext(sm.auth);
    const salesCtx = createServiceContext(salesMember.auth);
    const devACtx = createServiceContext(devA.auth);
    const devBCtx = createServiceContext(devB.auth);

    const leadSource = await prisma.leadSource.findFirstOrThrow({ where: { isActive: true } });
    const service = await prisma.service.findFirstOrThrow({ where: { isActive: true } });
    const cancelReason = await prisma.cancellationReason.findFirstOrThrow({ where: { isActive: true } });

    const client = await createClient(prisma, smCtx, {
      companyName: `StageE Governance Corp ${randomUUID().slice(0, 6)}`,
      country: "United States",
      clientType: "ENTERPRISE",
      status: "ACTIVE",
    });
    createdClientIds.push(client.id);

    // Helper to spin up a confirmed + launched project with PM/SM/DevA/DevB/SalesMember
    async function setupLaunchedProject(title: string, budget: number) {
      const query = await createQuery(prisma, smCtx, {
        clientId: client.id,
        leadSourceId: leadSource.id,
        subject: title,
        requirements: `Scope for ${title}`,
        estimatedBudget: budget,
        currency: "USD",
        serviceIds: [service.id],
      });
      createdQueryIds.push(query.id);

      const proposal = await createProposal(prisma, smCtx, {
        queryId: query.id,
        currency: "USD",
        sendImmediately: true,
        items: [{ serviceId: service.id, scopeDescription: title, amount: budget }],
      });

      const deal = await convertQueryToDeal(prisma, smCtx, {
        queryId: query.id,
        outcome: "CONFIRMED",
        acceptedProposalId: proposal.id,
        confirmedBudget: budget,
        currency: "USD",
      });

      const project = await launchProjectFromDeal(prisma, assignerCtx, {
        dealId: deal.id,
        title,
        description: `Execution project for ${title}`,
        priority: "HIGH",
        launchDate: "2026-12-01",
        deadline: "2026-12-30",
        projectManagerEmployeeId: pm.employeeId,
        salesManagerEmployeeId: sm.employeeId,
      });
      createdProjectIds.push(project.id);

      await assignProjectMember(prisma, pmCtx, project.id, {
        employeeId: devA.employeeId,
        assignmentRole: "PRIMARY_DEVELOPER",
      });
      await assignProjectMember(prisma, pmCtx, project.id, {
        employeeId: devB.employeeId,
        assignmentRole: "SECONDARY_DEVELOPER",
      });
      await assignProjectMember(prisma, smCtx, project.id, {
        employeeId: salesMember.employeeId,
        assignmentRole: "SALES_MEMBER",
      });

      return project;
    }

    // Create 3 projects:
    // Project 1 -> Cancellation rejected (must preserve history and let project continue)
    // Project 2 -> Cancellation approved with 60/40 responsibility + $500 refund cap & staged refunds
    // Project 3 -> Active execution with deliverables, tasks, scope-change non-fault revision -> Developer KPI
    const projRejected = await setupLaunchedProject("StageE Alpha Rejected Cancel", 800);
    const projCancelled = await setupLaunchedProject("StageE Beta Approved Cancel", 1000);
    const projExec = await setupLaunchedProject("StageE Gamma KPI Execution", 2000);

    // =========================================================================
    // PART 1: Cancellation Request, Reject, Allocations, Approval & Lock Trigger
    // =========================================================================

    // Developer and Sales Member CANNOT request project cancellation (RBAC block)
    await expect(
      requestProjectCancellation(prisma, devACtx, {
        projectId: projRejected.id,
        reasonId: cancelReason.id,
        cancellationDetails: "Developer trying to cancel project should fail.",
        approvedRefundAmount: 0,
      }),
    ).rejects.toThrow(ForbiddenError);

    await expect(
      requestProjectCancellation(prisma, salesCtx, {
        projectId: projRejected.id,
        reasonId: cancelReason.id,
        cancellationDetails: "Sales member trying to cancel project should fail.",
        approvedRefundAmount: 0,
      }),
    ).rejects.toThrow(ForbiddenError);

    // PM requests cancellation on projRejected -> Admin rejects -> project stays non-cancelled
    const canRejected = await requestProjectCancellation(prisma, pmCtx, {
      projectId: projRejected.id,
      reasonId: cancelReason.id,
      cancellationDetails: "Client asked to pause temporarily.",
      evidenceReference: "SLACK-THREAD-101",
      approvedRefundAmount: 200,
    });
    expect(canRejected.approvalStatus).toBe("PENDING_ADMIN_APPROVAL");

    // Non-admin cannot approve or reject cancellation
    await expect(
      rejectCancellation(prisma, pmCtx, canRejected.id, {
        rejectionReason: "PM cannot reject own request.",
      }),
    ).rejects.toThrow(ForbiddenError);

    const afterReject = await rejectCancellation(prisma, adminCtx, canRejected.id, {
      rejectionReason: "Client agreed to resume milestone instead of cancelling.",
    });
    expect(afterReject.approvalStatus).toBe("REJECTED");
    expect(afterReject.rejectionReason).toContain("agreed to resume");

    // Allocations on REJECTED cancellation are locked by PostgreSQL trigger & service
    await expect(
      prisma.responsibilityAllocation.create({
        data: {
          cancellationId: canRejected.id,
          employeeId: devA.employeeId,
          responsibilityShare: 100,
          justification: "Should fail because cancellation is rejected.",
        },
      }),
    ).rejects.toThrow(/Cannot modify responsibility allocations after cancellation is REJECTED/i);

    // Now test Project 2 cancellation with partial allocation -> duplicate check -> valid 60/40 -> Approve
    const canBeta = await requestProjectCancellation(prisma, pmCtx, {
      projectId: projCancelled.id,
      reasonId: cancelReason.id,
      cancellationDetails: "Scope mismatch and delivery timeline breach.",
      evidenceReference: "EMAIL-2026-884",
      approvedRefundAmount: 500,
    });

    // Duplicate active cancellation request on same project MUST be rejected
    await expect(
      requestProjectCancellation(prisma, adminCtx, {
        projectId: projCancelled.id,
        reasonId: cancelReason.id,
        cancellationDetails: "Duplicate active cancellation request.",
        approvedRefundAmount: 500,
      }),
    ).rejects.toThrow(ConflictError);

    // Cannot approve BEFORE responsibility allocations total 100%
    await expect(
      approveCancellation(prisma, adminCtx, canBeta.id, { approvedRefundAmount: 500 }),
    ).rejects.toThrow(ConflictError);

    // Even direct DB bypass without 100% allocations fails via fn_validate_cancellation_approval
    await expect(
      prisma.projectCancellation.update({
        where: { id: canBeta.id },
        data: {
          approvalStatus: "APPROVED",
          approvedById: admin.employeeId,
          approvedAt: new Date(),
          cancelledAt: new Date(),
        },
      }),
    ).rejects.toThrow(/100/i);

    // Reject non-100% allocation draft
    await expect(
      updateResponsibilityAllocations(prisma, pmCtx, canBeta.id, {
        allocations: [
          {
            employeeId: devA.employeeId,
            responsibilityShare: 60,
            justification: "Late core module integration.",
          },
          {
            employeeId: salesMember.employeeId,
            responsibilityShare: 30,
            justification: "Incomplete expectation setting.",
          },
        ],
      }),
    ).rejects.toThrow(ValidationError);

    // Draft v1: 50% DevA + 50% SalesMember (tests allocation history replacement)
    const draftV1 = await updateResponsibilityAllocations(prisma, pmCtx, canBeta.id, {
      allocations: [
        {
          employeeId: devA.employeeId,
          responsibilityShare: 50,
          justification: "Initial draft share for developer.",
        },
        {
          employeeId: salesMember.employeeId,
          responsibilityShare: 50,
          justification: "Initial draft share for sales.",
        },
      ],
    });
    expect(draftV1.totalResponsibilityShare).toBe("100.00");

    // Draft v2: 60% DevA + 40% SalesMember (history records both versions!)
    const draftV2 = await updateResponsibilityAllocations(prisma, adminCtx, canBeta.id, {
      allocations: [
        {
          employeeId: devA.employeeId,
          responsibilityShare: 60,
          justification: "Adjusted developer share after code timeline review.",
        },
        {
          employeeId: salesMember.employeeId,
          responsibilityShare: 40,
          justification: "Misaligned client launch commitment.",
        },
      ],
    });
    expect(draftV2.allocationHistory.length).toBeGreaterThanOrEqual(4);

    // Non-admin cannot approve cancellation
    await expect(
      approveCancellation(prisma, assignerCtx, canBeta.id, { approvedRefundAmount: 500 }),
    ).rejects.toThrow(ForbiddenError);

    // Admin approves cancellation atomically -> Project becomes CANCELLED, allocations lock
    const approvedCan = await approveCancellation(prisma, adminCtx, canBeta.id, {
      approvedRefundAmount: 500,
      notes: "Approved 60/40 responsibility and $500 refund cap.",
    });
    expect(approvedCan.approvalStatus).toBe("APPROVED");
    expect(approvedCan.projectStatus).toBe("CANCELLED");

    // Cancelled project CANNOT become DELIVERED
    await expect(confirmProjectDelivery(prisma, pmCtx, projCancelled.id)).rejects.toThrow(ConflictError);

    // Allocations cannot be modified after approval (service + DB lock trigger)
    await expect(
      updateResponsibilityAllocations(prisma, adminCtx, canBeta.id, {
        allocations: [
          {
            employeeId: devA.employeeId,
            responsibilityShare: 100,
            justification: "Should fail post approval.",
          },
        ],
      }),
    ).rejects.toThrow(ConflictError);

    await expect(
      prisma.responsibilityAllocation.updateMany({
        where: { cancellationId: canBeta.id },
        data: { responsibilityShare: 99 },
      }),
    ).rejects.toThrow(/Cannot modify responsibility allocations after cancellation is APPROVED/i);

    // =========================================================================
    // PART 2: Staged & Partial Refunds, Failure/Reject Exclusion, Over-Refund Lock
    // =========================================================================

    // Non-admin / PM without refunds:process blocked
    await expect(
      createRefundRequest(prisma, pmCtx, {
        cancellationId: canBeta.id,
        refundAmount: 100,
        refundReason: "PM trying to process refund.",
      }),
    ).rejects.toThrow(ForbiddenError);

    // Cannot create refund on REJECTED cancellation
    await expect(
      createRefundRequest(prisma, adminCtx, {
        cancellationId: canRejected.id,
        refundAmount: 100,
        refundReason: "Invalid refund on rejected cancellation.",
      }),
    ).rejects.toThrow(ConflictError);

    // Staged Refund #1: $200 PROCESSED
    const ref1 = await createRefundRequest(prisma, adminCtx, {
      cancellationId: canBeta.id,
      refundAmount: 200,
      refundReason: "Tranche 1 settlement refund.",
      paymentMethod: "WIRE_TRANSFER",
    });
    expect(ref1.status).toBe("PENDING");
    await transitionRefundStatus(prisma, adminCtx, ref1.id, {
      action: "APPROVE",
      notes: "Finance reviewed tranche 1.",
    });
    const ref1Processed = await transitionRefundStatus(prisma, adminCtx, ref1.id, {
      action: "PROCESS",
      paymentMethod: "WIRE_TRANSFER",
      paymentReference: "WIRE-STAGE-001",
      notes: "Wire cleared.",
    });
    expect(ref1Processed.status).toBe("PROCESSED");
    expect(ref1Processed.events).toHaveLength(3); // CREATED, UNDER_REVIEW, PROCESSED

    // Failed attempt ($300 -> UNDER_REVIEW -> MARK_FAILED) MUST NOT consume the remaining $300 cap!
    const refFailed = await createRefundRequest(prisma, adminCtx, {
      cancellationId: canBeta.id,
      refundAmount: 300,
      refundReason: "Tranche 2 initial wire attempt.",
      paymentMethod: "WIRE_TRANSFER",
    });
    await transitionRefundStatus(prisma, adminCtx, refFailed.id, { action: "APPROVE" });
    const refFailedDone = await transitionRefundStatus(prisma, adminCtx, refFailed.id, {
      action: "MARK_FAILED",
      notes: "Beneficiary IBAN mismatch returned by bank.",
    });
    expect(refFailedDone.status).toBe("FAILED");

    // Because failed attempt excluded from active cap, $150 + $150 = $300 remaining succeeds!
    const ref2 = await createRefundRequest(prisma, adminCtx, {
      cancellationId: canBeta.id,
      refundAmount: 150,
      refundReason: "Tranche 2 corrected wire.",
      paymentMethod: "BANK_TRANSFER",
    });
    await transitionRefundStatus(prisma, adminCtx, ref2.id, { action: "APPROVE" });
    await transitionRefundStatus(prisma, adminCtx, ref2.id, {
      action: "PROCESS",
      paymentMethod: "BANK_TRANSFER",
      paymentReference: "ACH-STAGE-002",
    });

    const ref3 = await createRefundRequest(prisma, adminCtx, {
      cancellationId: canBeta.id,
      refundAmount: 150,
      refundReason: "Tranche 3 final settlement.",
      paymentMethod: "WISE",
    });
    await transitionRefundStatus(prisma, adminCtx, ref3.id, { action: "APPROVE" });
    await transitionRefundStatus(prisma, adminCtx, ref3.id, {
      action: "PROCESS",
      paymentMethod: "WISE",
      paymentReference: "WISE-STAGE-003",
    });

    // Cumulative active/processed is now $200 + $150 + $150 = $500 == approvedRefundAmount!
    // Creating even $0.01 more MUST fail at both service and DB trigger level!
    await expect(
      createRefundRequest(prisma, adminCtx, {
        cancellationId: canBeta.id,
        refundAmount: 1,
        refundReason: "Over-refund violation attempt.",
      }),
    ).rejects.toThrow(ConflictError);

    await expect(
      prisma.refund.create({
        data: {
          refundCode: `REF-DBTEST-${randomUUID().slice(0, 6)}`,
          cancellationId: canBeta.id,
          refundAmount: 1,
          refundPercentage: 0.1,
          refundReason: "Direct SQL over-refund bypass check",
          status: "PENDING",
          requestedById: admin.employeeId,
        },
      }),
    ).rejects.toThrow(/exceed approved refund amount/i);

    const detailAfterRefunds = await getCancellationDetail(prisma, adminCtx, canBeta.id);
    expect(detailAfterRefunds.totalProcessedRefund).toBe("500.00");
    expect(detailAfterRefunds.remainingRefundableAmount).toBe("0.00");
    expect(detailAfterRefunds.refunds).toHaveLength(4); // ref1, refFailed, ref2, ref3

    // =========================================================================
    // PART 3: Developer KPI Engine, Scope Revisions, Insufficient Data & Snapshot Lock
    // =========================================================================

    // Prepare verified Sales Brief + Milestone + 2 Tasks for projExec
    const briefRes = await createSalesBriefVersion(prisma, salesCtx, projExec.id, {
      clientRequirements: "Build core dashboard module",
      agreedScope: "Auth, API & Analytics components",
      agreedBudget: "USD 2,000",
      clientCommitments: "Weekly Friday review",
    });
    await verifySalesBrief(prisma, smCtx, projExec.id, briefRes.salesBriefs[0]!.id);

    const milestone = await createMilestone(prisma, pmCtx, {
      projectId: projExec.id,
      title: "Delivery Milestone 1",
      startDate: "2026-12-01",
      deadline: "2026-12-20",
    });

    // Task 1: DevA 70% + DevB 30%, completed ON-TIME, Deliverable approved AFTER 1 scope-change revision (non-fault!)
    const t1 = await createTask(prisma, pmCtx, {
      projectId: projExec.id,
      milestoneId: milestone.id,
      title: "Build Payment Ledger",
      description: "Implement double-entry accounting views.",
      priority: "HIGH",
      weight: 5,
      deadline: "2026-12-28",
    });
    await assignTaskDevelopers(prisma, pmCtx, t1.id, {
      assignments: [
        { employeeId: devA.employeeId, contributionShare: 70 },
        { employeeId: devB.employeeId, contributionShare: 30 },
      ],
    });
    await transitionTaskStatus(prisma, devACtx, t1.id, { statusCode: "IN_PROGRESS" });
    await transitionTaskStatus(prisma, devACtx, t1.id, { statusCode: "SUBMITTED_UNDER_REVIEW" });

    // Submit v1 -> PM requests revision caused by CLIENT_REQUEST (must NOT penalize DevA!)
    const deliv1 = await submitDeliverable(prisma, devACtx, {
      taskId: t1.id,
      deliverableType: "CODE_PR",
      title: "Payment Ledger PR v1",
      description: "Initial ledger implementation awaiting review.",
      referenceUrl: "https://github.com/doptortech/pms/pull/101",
    });
    await reviewDeliverable(prisma, pmCtx, deliv1.id, {
      decision: "REVISION_REQUIRED",
      reviewType: "INTERNAL_REVIEW",
      revisionCause: "CLIENT_REQUEST",
      feedback: "Client requested additional CSV column.",
    });

    // Submit v2 -> PM approves
    const deliv2 = await submitDeliverable(prisma, devACtx, {
      taskId: t1.id,
      deliverableType: "CODE_PR",
      title: "Payment Ledger PR v2",
      description: "Added CSV column requested by client.",
      referenceUrl: "https://github.com/doptortech/pms/pull/102",
    });
    await reviewDeliverable(prisma, pmCtx, deliv2.id, {
      decision: "APPROVED",
      reviewType: "INTERNAL_REVIEW",
      feedback: "Clean implementation, approved.",
    });
    await transitionTaskStatus(prisma, pmCtx, t1.id, { statusCode: "APPROVED_COMPLETED" });

    // Task 2: DevA 100%, deliverable still SUBMITTED (not approved!) -> exercises unapproved deliverable exclusion
    const t2 = await createTask(prisma, pmCtx, {
      projectId: projExec.id,
      milestoneId: milestone.id,
      title: "Audit Log Export UI",
      description: "Build export modal and preview.",
      priority: "MEDIUM",
      weight: 5,
      deadline: "2026-12-25",
    });
    await assignTaskDevelopers(prisma, pmCtx, t2.id, {
      assignments: [{ employeeId: devA.employeeId, contributionShare: 100 }],
    });
    await transitionTaskStatus(prisma, devACtx, t2.id, { statusCode: "IN_PROGRESS" });
    await submitDeliverable(prisma, devACtx, {
      taskId: t2.id,
      deliverableType: "CODE_PR",
      title: "Audit Export Draft",
      description: "Audit log export UI draft pending PM review.",
    });

    // Ensure assigned dates fall cleanly inside test reporting period
    const period = await createReportingPeriod(prisma, adminCtx, {
      periodName: `StageE Period ${randomUUID().slice(0, 6)}`,
      startDate: "2026-01-01",
      endDate: "2027-12-31",
      periodType: "MONTHLY",
    });
    createdPeriodIds.push(period.id);

    // Check formula governance: DEVELOPER is ACTIVE, PM/SM/Sales remain NOT_CONFIGURED
    const formulas = await listKpiFormulas(prisma, adminCtx);
    const devFormula = formulas.find(
      (f) => f.status === "ACTIVE" && f.metrics.some((m) => m.roleCode === "DEVELOPER"),
    );
    expect(devFormula?.status).toBe("ACTIVE");
    expect(devFormula?.metrics.some((m) => m.metricCode === "QA_PASS_RATE")).toBe(false);
    expect(
      formulas
        .filter((f) => f.metrics.some((m) => m.roleCode !== "DEVELOPER"))
        .every((f) => f.status !== "ACTIVE"),
    ).toBe(true);

    // Attempting to compute KPI for a PM or Sales Member must fail cleanly
    await expect(
      calculateDeveloperKpi(prisma, adminCtx, {
        employeeId: pm.employeeId,
        periodId: period.id,
        recalculate: false,
      }),
    ).rejects.toThrow(ConflictError);

    // Calculate KPI for DevA:
    // - Commitments: t1 (APPROVED), t2 (SUBMITTED -> not counted as approved!) => 1/2 = 50% (weight 40 => 20)
    // - On-time: t1 completed on-time (weight 0.7), t2 incomplete (weight 1.0) => 0.7 / 1.7 = 41.18% (weight 25 => 10.30)
    // - Revision/Rework: t1 had CLIENT_REQUEST revision (non-fault -> excluded!) => 100% (weight 20 => 20)
    // - Cancellation Impact: 60% responsibility on approved projCancelled => 100 - 60 = 40% (weight 15 => 6)
    const devAKpi = await calculateDeveloperKpi(prisma, adminCtx, {
      employeeId: devA.employeeId,
      periodId: period.id,
      recalculate: false,
    });
    expect(devAKpi.resultStatus).toBe("CALCULATED");
    expect(devAKpi.calculationVersion).toBe(1);
    const devAMetricDeliverable = devAKpi.metrics.find(
      (m) => m.metricCode === "APPROVED_DELIVERABLE_COMPLETION",
    );
    const devAMetricRework = devAKpi.metrics.find((m) => m.metricCode === "REVISION_REWORK_SCORE");
    const devAMetricCancel = devAKpi.metrics.find((m) => m.metricCode === "CANCELLATION_IMPACT");
    expect(Number(devAMetricDeliverable?.normalizedScore)).toBe(50);
    expect(Number(devAMetricRework?.normalizedScore)).toBe(100);
    expect(Number(devAMetricCancel?.normalizedScore)).toBe(40);
    expect(Number(devAKpi.finalScore)).toBeCloseTo(56.3, 1);

    // Duplicate calculation without recalculate: true fails cleanly
    await expect(
      calculateDeveloperKpi(prisma, adminCtx, {
        employeeId: devA.employeeId,
        periodId: period.id,
        recalculate: false,
      }),
    ).rejects.toThrow(ConflictError);

    // Recalculate creates version 2 draft without overwriting v1 history
    const devAKpiV2 = await calculateDeveloperKpi(prisma, adminCtx, {
      employeeId: devA.employeeId,
      periodId: period.id,
      recalculate: true,
      notes: "Recalculation snapshot v2.",
    });
    expect(devAKpiV2.calculationVersion).toBe(2);

    // Publish v2 -> immutable snapshot!
    const devAPublished = await publishKpiSnapshot(prisma, adminCtx, devAKpiV2.id, {
      notes: "Approved quarterly KPI publication.",
    });
    expect(devAPublished.resultStatus).toBe("PUBLISHED");

    // Recalculate AFTER PUBLISHED must be blocked cleanly (history preserved!)
    await expect(
      calculateDeveloperKpi(prisma, adminCtx, {
        employeeId: devA.employeeId,
        periodId: period.id,
        recalculate: true,
      }),
    ).rejects.toThrow(ConflictError);

    // Direct SQL overwrite attempt on PUBLISHED KPI MUST be blocked by trg_protect_published_kpi_snapshot!
    await expect(
      prisma.employeeKpiResult.update({
        where: { id: devAPublished.id },
        data: { finalScore: 99 },
      }),
    ).rejects.toThrow(/Published KPI snapshots are immutable/i);

    // Idle Developer gets INSUFFICIENT_DATA with null finalScore
    const devIdleKpi = await calculateDeveloperKpi(prisma, adminCtx, {
      employeeId: devIdle.employeeId,
      periodId: period.id,
      recalculate: false,
    });
    expect(devIdleKpi.resultStatus).toBe("INSUFFICIENT_DATA");
    expect(devIdleKpi.finalScore).toBeNull();

    // Cross-employee Developer KPI privacy check: DevB cannot view DevA's KPI
    await expect(getEmployeeKpiDetail(prisma, devBCtx, devA.employeeId)).rejects.toThrow(ForbiddenError);
    const devAOwnDetail = await getEmployeeKpiDetail(prisma, devACtx, devA.employeeId);
    expect(devAOwnDetail.snapshots.some((r) => r.resultStatus === "PUBLISHED")).toBe(true);

    // Dashboard scopes DevA strictly to DevA's own rows
    const devADash = await getKpiDashboard(prisma, devACtx, { periodId: period.id });
    expect(devADash.snapshots.every((r) => r.employeeId === devA.employeeId)).toBe(true);

    // =========================================================================
    // PART 4: HTTP Route Handlers, RBAC & CSRF Origin Protection
    // =========================================================================

    // Cross-site Origin on POST fails CSRF protection with 403
    await loginViaCookie(admin.email);
    const csrfBlocked = await cancellationsPost(
      new Request(`${ORIGIN}/api/cancellations`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          origin: "https://evil.example.com",
          host: "localhost:3000",
        },
        body: JSON.stringify({}),
      }),
    );
    expect(csrfBlocked.status).toBe(403);

    // DevB cookie hitting /api/kpis/employees/[devA] gets 403 Forbidden
    await loginViaCookie(devB.email);
    const idorKpiRes = await employeeKpiGet(
      new Request(`${ORIGIN}/api/kpis/employees/${devA.employeeId}`, {
        method: "GET",
      }),
      { params: Promise.resolve({ id: devA.employeeId }) },
    );
    expect(idorKpiRes.status).toBe(403);

    // DevA cookie hitting own /api/kpis/employees/[devA] succeeds with 200
    await loginViaCookie(devA.email);
    const ownKpiRes = await employeeKpiGet(
      new Request(`${ORIGIN}/api/kpis/employees/${devA.employeeId}`, {
        method: "GET",
      }),
      { params: Promise.resolve({ id: devA.employeeId }) },
    );
    expect(ownKpiRes.status).toBe(200);

    // Admin cookie tests HTTP route calculation + publish on DevB + allocations/approve/refund guards
    await loginViaCookie(admin.email);
    const calcRouteRes = await kpiCalculatePost(
      new Request(`${ORIGIN}/api/kpis/calculate`, {
        method: "POST",
        headers: { "Content-Type": "application/json", origin: ORIGIN, host: "localhost:3000" },
        body: JSON.stringify({
          employeeId: devB.employeeId,
          periodId: period.id,
          recalculate: false,
        }),
      }),
    );
    expect(calcRouteRes.status).toBe(201);
    const calcBody = (await calcRouteRes.json()) as { data: { id: string } };

    const pubRouteRes = await kpiPublishPost(
      new Request(`${ORIGIN}/api/kpis/${calcBody.data.id}/publish`, {
        method: "POST",
        headers: { "Content-Type": "application/json", origin: ORIGIN, host: "localhost:3000" },
        body: JSON.stringify({ notes: "Published via HTTP API" }),
      }),
      { params: Promise.resolve({ id: calcBody.data.id }) },
    );
    expect(pubRouteRes.status).toBe(200);

    // PM cannot call approve or refund routes via HTTP
    await loginViaCookie(pm.email);
    const pmApproveHttp = await approvePost(
      new Request(`${ORIGIN}/api/cancellations/${canBeta.id}/approve`, {
        method: "POST",
        headers: { "Content-Type": "application/json", origin: ORIGIN, host: "localhost:3000" },
        body: JSON.stringify({ approvedRefundAmount: 500 }),
      }),
      { params: Promise.resolve({ id: canBeta.id }) },
    );
    expect(pmApproveHttp.status).toBe(403);

    const pmRefundHttp = await refundsPost(
      new Request(`${ORIGIN}/api/refunds`, {
        method: "POST",
        headers: { "Content-Type": "application/json", origin: ORIGIN, host: "localhost:3000" },
        body: JSON.stringify({
          cancellationId: canBeta.id,
          refundAmount: 10,
          refundReason: "Unauthorized PM refund",
        }),
      }),
    );
    expect(pmRefundHttp.status).toBe(403);

    // Verify list endpoints work cleanly
    const cancelList = await listCancellations(prisma, adminCtx, { page: 1, pageSize: 20 });
    expect(cancelList.items.some((c) => c.id === canBeta.id)).toBe(true);
    const refundList = await listRefunds(prisma, adminCtx, { page: 1, pageSize: 20 });
    expect(refundList.items.some((r) => r.id === ref1.id)).toBe(true);
    const refDetail = await getRefundDetail(prisma, adminCtx, ref1.id);
    expect(refDetail.paymentReference).toBe("WIRE-STAGE-001");

    // Touch unused imports cleanly via trivial negative check on allocationsPut & refundTransitionPost
    const badAllocPut = await allocationsPut(
      new Request(`${ORIGIN}/api/cancellations/${canBeta.id}/allocations`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", origin: ORIGIN, host: "localhost:3000" },
        body: JSON.stringify({ allocations: [] }),
      }),
      { params: Promise.resolve({ id: canBeta.id }) },
    );
    expect(badAllocPut.status).toBe(422);

    const forbiddenTransition = await refundTransitionPost(
      new Request(`${ORIGIN}/api/refunds/${ref1.id}/transition`, {
        method: "POST",
        headers: { "Content-Type": "application/json", origin: ORIGIN, host: "localhost:3000" },
        body: JSON.stringify({ action: "APPROVE" }),
      }),
      { params: Promise.resolve({ id: ref1.id }) },
    );
    expect(forbiddenTransition.status).toBe(403);
  }, 60_000);
});
