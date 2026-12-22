import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { RoleCode, type PrismaClient } from "@/generated/prisma/client";
import { requireDatabaseUrl } from "@/lib/env";
import { createClient } from "@/modules/clients/services/client.service";
import { createQuery } from "@/modules/clients/services/query.service";
import { scanTimelineDeadlineReminders } from "@/modules/notifications/services/notification-dispatcher.service";
import { listMyNotifications } from "@/modules/notifications/services/notification.service";
import { assignProjectMember } from "@/modules/projects/services/assignment.service";
import { launchProjectFromDeal } from "@/modules/projects/services/project-launch.service";
import { getAgencyDashboardSummary } from "@/modules/reports/services/report-analytics.service";
import { convertQueryToDeal } from "@/modules/sales/services/deal.service";
import { createProposal } from "@/modules/sales/services/proposal.service";
import { createUserSession, hashPassword, validateSessionToken } from "@/server/auth";
import { createPrismaClient } from "@/server/database/prisma-client";
import { resolveAuthorizationContext, type AuthorizationContext } from "@/server/security";
import { createServiceContext } from "@/server/services/base-service";

vi.mock("next/server", async () => {
  const actual = await vi.importActual<typeof import("next/server")>("next/server");
  return {
    ...actual,
    connection: vi.fn().mockResolvedValue(undefined),
  };
});

const TEST_DOMAIN = "timeline-overdue-db.doptortech.local";

describe("Milestone & Task Timeline Approaching and Overdue Reminders (DB Integration)", () => {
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
    const email = `tl-${roleCode.toLowerCase()}-${suffix}@${TEST_DOMAIN}`;
    const role = await prisma.role.findUniqueOrThrow({ where: { code: roleCode } });
    const dept = await prisma.department.findFirstOrThrow({ where: { isActive: true } });

    const user = await prisma.user.create({
      data: {
        name: `TL ${roleCode} ${suffix}`,
        email,
        passwordHash: await hashPassword("TimelinePass123!"),
        isActive: true,
        userRoles: { create: { roleId: role.id } },
        employee: {
          create: {
            departmentId: dept.id,
            designation: roleCode,
            joinedAt: new Date(),
            isActive: true,
          },
        },
      },
      include: { employee: true },
    });
    createdUserIds.push(user.id);
    const session = await createUserSession(prisma, { userId: user.id });
    const validated = await validateSessionToken(prisma, session.rawToken);
    if (!validated) throw new Error("Expected valid session.");
    const auth = await resolveAuthorizationContext(prisma, validated);
    return {
      userId: user.id,
      employeeId: user.employee!.id,
      auth,
    };
  }

  async function cleanup() {
    const orphanClients = await prisma.client.findMany({
      where: { companyName: { startsWith: "TimelineTestCo " } },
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

    if (allProjectIds.length > 0) {
      await prisma.taskStatusHistory.deleteMany({
        where: { task: { projectId: { in: allProjectIds } } },
      });
      await prisma.taskAssignment.deleteMany({
        where: { task: { projectId: { in: allProjectIds } } },
      });
      await prisma.task.deleteMany({ where: { projectId: { in: allProjectIds } } });
      await prisma.milestone.deleteMany({ where: { projectId: { in: allProjectIds } } });
      await prisma.projectHighPriorityCase.deleteMany({
        where: { projectId: { in: allProjectIds } },
      });
      await prisma.projectPriorityHistory.deleteMany({
        where: { projectId: { in: allProjectIds } },
      });
      await prisma.projectStatusHistory.deleteMany({
        where: { projectId: { in: allProjectIds } },
      });
      await prisma.projectScopeItem.deleteMany({
        where: { scopeVersion: { projectId: { in: allProjectIds } } },
      });
      await prisma.projectScopeVersion.deleteMany({
        where: { projectId: { in: allProjectIds } },
      });
      await prisma.projectActivity.deleteMany({ where: { projectId: { in: allProjectIds } } });
      await prisma.projectAssignment.deleteMany({ where: { projectId: { in: allProjectIds } } });
      await prisma.projectService.deleteMany({ where: { projectId: { in: allProjectIds } } });
      await prisma.notification.deleteMany({ where: { projectId: { in: allProjectIds } } });
      await prisma.project.deleteMany({ where: { id: { in: allProjectIds } } });
    }
    if (allQueryIds.length > 0) {
      await prisma.dealService.deleteMany({ where: { deal: { queryId: { in: allQueryIds } } } });
      await prisma.deal.deleteMany({ where: { queryId: { in: allQueryIds } } });
      await prisma.proposalItem.deleteMany({ where: { proposal: { queryId: { in: allQueryIds } } } });
      await prisma.proposal.deleteMany({ where: { queryId: { in: allQueryIds } } });
      await prisma.queryActivity.deleteMany({ where: { queryId: { in: allQueryIds } } });
      await prisma.clientQuery.deleteMany({ where: { id: { in: allQueryIds } } });
    }
    if (allClientIds.length > 0) {
      await prisma.clientContact.deleteMany({ where: { clientId: { in: allClientIds } } });
      await prisma.client.deleteMany({ where: { id: { in: allClientIds } } });
    }
    if (allUserIds.length > 0) {
      await prisma.auditLog.deleteMany({ where: { actorId: { in: allUserIds } } });
      await prisma.notification.deleteMany({ where: { userId: { in: allUserIds } } });
      await prisma.userSession.deleteMany({ where: { userId: { in: allUserIds } } });
      await prisma.employee.deleteMany({ where: { userId: { in: allUserIds } } });
      await prisma.userRole.deleteMany({ where: { userId: { in: allUserIds } } });
      await prisma.user.deleteMany({ where: { id: { in: allUserIds } } });
    }
  }

  beforeAll(async () => {
    delete process.env.SMTP_HOST;
    delete process.env.SMTP_FROM;
    prisma = createPrismaClient(requireDatabaseUrl());
    await cleanup();
  });

  afterAll(async () => {
    if (originalSmtpHost === undefined) delete process.env.SMTP_HOST;
    else process.env.SMTP_HOST = originalSmtpHost;
    if (originalSmtpFrom === undefined) delete process.env.SMTP_FROM;
    else process.env.SMTP_FROM = originalSmtpFrom;
    await cleanup();
    await prisma.$disconnect();
  });

  it("alerts developers and PM before deadlines and sends daily overdue notifications for both milestones and tasks until completed", async () => {
    const [assigner, pm, sm, activeDev, removedDev] = await Promise.all([
      seedActor("PROJECT_ASSIGNER"),
      seedActor("PROJECT_MANAGER"),
      seedActor("SALES_MANAGER"),
      seedActor("DEVELOPER"),
      seedActor("DEVELOPER"),
    ]);

    const leadSource = await prisma.leadSource.findFirstOrThrow({ where: { isActive: true } });
    const service = await prisma.service.findFirstOrThrow({ where: { isActive: true } });
    const todoStatus = await prisma.taskStatus.findUniqueOrThrow({ where: { code: "TODO" } });
    const approvedStatus = await prisma.taskStatus.findUniqueOrThrow({
      where: { code: "APPROVED_COMPLETED" },
    });

    const client = await createClient(prisma, createServiceContext(sm.auth), {
      companyName: `TimelineTestCo ${randomUUID().slice(0, 6)}`,
      clientType: "ENTERPRISE",
      country: "United States",
      primaryContact: {
        name: "Jordan Reed",
        email: `jordan-${randomUUID().slice(0, 5)}@${TEST_DOMAIN}`,
        designation: "Product Lead",
      },
    });
    createdClientIds.push(client.id);

    const query = await createQuery(prisma, createServiceContext(sm.auth), {
      clientId: client.id,
      leadSourceId: leadSource.id,
      subject: "Timeline Alert Integration Build",
      requirements: "Full milestone and task deadline alerting",
      estimatedBudget: 4000,
      currency: "USD",
      serviceIds: [service.id],
    });
    createdQueryIds.push(query.id);

    const proposal = await createProposal(prisma, createServiceContext(sm.auth), {
      queryId: query.id,
      currency: "USD",
      sendImmediately: true,
      items: [{ serviceId: service.id, scopeDescription: "Core Platform", amount: 4000 }],
    });

    const deal = await convertQueryToDeal(prisma, createServiceContext(sm.auth), {
      queryId: query.id,
      outcome: "CONFIRMED",
      acceptedProposalId: proposal.id,
      confirmedBudget: 4000,
      currency: "USD",
    });

    const project = await launchProjectFromDeal(prisma, createServiceContext(assigner.auth), {
      dealId: deal.id,
      title: "Timeline Overdue Test Project",
      description: "Verifies milestone and task timeline approaching and overdue alerts.",
      launchDate: "2026-12-01",
      deadline: "2026-12-30",
      priority: "MEDIUM",
      projectManagerEmployeeId: pm.employeeId,
      salesManagerEmployeeId: sm.employeeId,
    });
    createdProjectIds.push(project.id);

    await assignProjectMember(prisma, createServiceContext(pm.auth), project.id, {
      employeeId: activeDev.employeeId,
      assignmentRole: "PRIMARY_DEVELOPER",
    });

    // Milestone & Task both due on 2026-12-20
    const milestone = await prisma.milestone.create({
      data: {
        projectId: project.id,
        title: "Phase 1 API Architecture",
        startDate: new Date("2026-12-10T00:00:00.000Z"),
        deadline: new Date("2026-12-20T00:00:00.000Z"),
        status: "IN_PROGRESS",
      },
    });

    const task = await prisma.task.create({
      data: {
        taskCode: `TSK-TL-${randomUUID().slice(0, 6).toUpperCase()}`,
        projectId: project.id,
        milestoneId: milestone.id,
        statusId: todoStatus.id,
        title: "Implement OAuth callback",
        description: "Finish callback validation",
        deadline: new Date("2026-12-20T00:00:00.000Z"),
        weight: 10,
      },
    });

    await prisma.taskAssignment.createMany({
      data: [
        {
          taskId: task.id,
          employeeId: activeDev.employeeId,
          assignedById: pm.employeeId,
          contributionShare: 100,
          endedAt: null,
        },
        {
          taskId: task.id,
          employeeId: removedDev.employeeId,
          assignedById: pm.employeeId,
          contributionShare: 50,
          endedAt: new Date("2026-12-15T00:00:00.000Z"),
        },
      ],
    });

    // 1. Approaching check: 2026-12-19 (1 day before due date 2026-12-20) -> approaching notifications
    const approaching = await scanTimelineDeadlineReminders(prisma, {
      projectId: project.id,
      hoursAhead: 48,
      now: new Date("2026-12-19T10:00:00.000Z"),
    });
    expect(approaching.notificationsCreated).toBeGreaterThanOrEqual(4); // activeDev + PM for task & milestone

    const devAppFeed = await listMyNotifications(prisma, createServiceContext(activeDev.auth), {
      pageSize: 20,
    });
    const devAppTypes = new Set(devAppFeed.items.map((n) => n.eventType));
    expect(devAppTypes.has("TASK_DEADLINE_APPROACHING")).toBe(true);
    expect(devAppTypes.has("MILESTONE_DEADLINE_APPROACHING")).toBe(true);

    // 2. Day 1 overdue: 2026-12-21 -> emits TASK_OVERDUE & MILESTONE_OVERDUE ("1 day overdue")
    const day1 = await scanTimelineDeadlineReminders(prisma, {
      projectId: project.id,
      now: new Date("2026-12-21T09:00:00.000Z"),
    });
    expect(day1.notificationsCreated).toBe(4); // activeDev & PM x (task + milestone)

    // Re-running on Day 1 creates 0 duplicates
    const day1Repeat = await scanTimelineDeadlineReminders(prisma, {
      projectId: project.id,
      now: new Date("2026-12-21T16:00:00.000Z"),
    });
    expect(day1Repeat.notificationsCreated).toBe(0);

    // Removed dev never got any overdue notification
    const removedFeed = await listMyNotifications(prisma, createServiceContext(removedDev.auth), {
      pageSize: 20,
    });
    expect(removedFeed.items.length).toBe(0);

    const devOverdueDay1 = await listMyNotifications(prisma, createServiceContext(activeDev.auth), {
      eventType: "TASK_OVERDUE",
      pageSize: 10,
    });
    expect(devOverdueDay1.items[0]?.message).toContain("1 day overdue");

    const msOverdueDay1 = await listMyNotifications(prisma, createServiceContext(activeDev.auth), {
      eventType: "MILESTONE_OVERDUE",
      pageSize: 10,
    });
    expect(msOverdueDay1.items[0]?.message).toContain("1 day overdue");

    // 3. Day 2 overdue: 2026-12-22 -> sends Day 2 reminder
    const day2 = await scanTimelineDeadlineReminders(prisma, {
      projectId: project.id,
      now: new Date("2026-12-22T09:00:00.000Z"),
    });
    expect(day2.notificationsCreated).toBe(4);

    // 4. Dashboard summary includes overdue milestones and overdue tasks when overdue
    const dashboard = await getAgencyDashboardSummary(prisma, createServiceContext(activeDev.auth));
    expect(dashboard.kpis.overdueTasks).toBeGreaterThanOrEqual(1);
    expect(dashboard.kpis.overdueMilestones).toBeGreaterThanOrEqual(1);
    expect(dashboard.milestonesSummary.some((m) => m.id === milestone.id && m.isOverdue)).toBe(true);
    expect(dashboard.upcomingDeadlines.some((t) => t.id === task.id && t.isOverdue)).toBe(true);

    // 5. Completing task & approving milestone stops all future overdue reminders
    await prisma.task.update({
      where: { id: task.id },
      data: { statusId: approvedStatus.id, completedAt: new Date("2026-12-22T12:00:00.000Z") },
    });
    await prisma.milestone.update({
      where: { id: milestone.id },
      data: { status: "APPROVED" },
    });

    const day3AfterDone = await scanTimelineDeadlineReminders(prisma, {
      projectId: project.id,
      now: new Date("2026-12-23T09:00:00.000Z"),
    });
    expect(day3AfterDone.notificationsCreated).toBe(0);
  });
});
