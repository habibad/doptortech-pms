import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { RoleCode, type PrismaClient } from "@/generated/prisma/client";
import { requireDatabaseUrl } from "@/lib/env";
import { createClient } from "@/modules/clients/services/client.service";
import { createQuery } from "@/modules/clients/services/query.service";
import { scanHighPriorityEscalationReminders } from "@/modules/notifications/services/notification-dispatcher.service";
import { listMyNotifications } from "@/modules/notifications/services/notification.service";
import { assignProjectMember } from "@/modules/projects/services/assignment.service";
import { launchProjectFromDeal } from "@/modules/projects/services/project-launch.service";
import { updateProjectDetails } from "@/modules/projects/services/project.service";
import { getAgencyDashboardSummary } from "@/modules/reports/services/report-analytics.service";
import { convertQueryToDeal } from "@/modules/sales/services/deal.service";
import { createProposal } from "@/modules/sales/services/proposal.service";
import {
  createUserSession,
  hashPassword,
  validateSessionToken,
} from "@/server/auth";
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
import { POST as ackPost } from "@/app/api/projects/[id]/high-priority/acknowledge/route";
import { POST as escalatePost } from "@/app/api/projects/[id]/high-priority/escalate/route";
import { POST as resolvePost } from "@/app/api/projects/[id]/high-priority/resolve/route";
import { PATCH as projectPatch } from "@/app/api/projects/[id]/route";

const TEST_DOMAIN = "hp-control-db.doptortech.local";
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

describe("Project High Priority Control Workflow (DB & API Integration)", () => {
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
    email: string;
    auth: AuthorizationContext;
  }> {
    const suffix = randomUUID().slice(0, 8);
    const email = `hp-${roleCode.toLowerCase()}-${suffix}@${TEST_DOMAIN}`;
    const role = await prisma.role.findUniqueOrThrow({ where: { code: roleCode } });
    const dept = await prisma.department.findFirstOrThrow({ where: { isActive: true } });

    const user = await prisma.user.create({
      data: {
        name: `HP ${roleCode} ${suffix}`,
        email,
        passwordHash: await hashPassword("HpTestPass123!"),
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
    if (!validated) throw new Error("Expected valid session for test actor.");
    const auth = await resolveAuthorizationContext(prisma, validated);
    return {
      userId: user.id,
      employeeId: user.employee!.id,
      email,
      auth,
    };
  }

  async function loginViaCookie(email: string) {
    activeCookieJar = {};
    const res = await loginPost(
      new Request(`${ORIGIN}/api/auth/login`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: ORIGIN, host: "localhost:3000" },
        body: JSON.stringify({ email, password: "HpTestPass123!" }),
      }),
    );
    expect(res.status).toBe(200);
    applySetCookie(res);
  }

  async function cleanup() {
    const orphanClients = await prisma.client.findMany({
      where: { companyName: { startsWith: "HPTestCo " } },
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

  beforeEach(() => {
    activeCookieJar = {};
  });

  afterAll(async () => {
    if (originalSmtpHost === undefined) delete process.env.SMTP_HOST;
    else process.env.SMTP_HOST = originalSmtpHost;
    if (originalSmtpFrom === undefined) delete process.env.SMTP_FROM;
    else process.env.SMTP_FROM = originalSmtpFrom;
    await cleanup();
    await prisma.$disconnect();
  });

  it(
    "enforces reason on escalation, developer acknowledgement, dashboard list add/remove, daily reminders (Day 1 & Day 2), and Sales/SM/CEO resolution",
    { timeout: 30_000 },
    async () => {
      const admin = await seedActor(RoleCode.ADMIN_CEO);
      const assigner = await seedActor(RoleCode.PROJECT_ASSIGNER);
      const pm = await seedActor(RoleCode.PROJECT_MANAGER);
      const sm = await seedActor(RoleCode.SALES_MANAGER);
      const salesMember = await seedActor(RoleCode.SALES_MEMBER);
      const dev1 = await seedActor(RoleCode.DEVELOPER);
      const dev2 = await seedActor(RoleCode.DEVELOPER);

      const leadSource = await prisma.leadSource.findFirstOrThrow();
      const service = await prisma.service.findFirstOrThrow();

      const client = await createClient(prisma, createServiceContext(salesMember.auth), {
        companyName: `HPTestCo ${randomUUID().slice(0, 6)}`,
        country: "BD",
        clientType: "AGENCY_PARTNER",
        primaryContact: {
          name: "Client Owner",
          email: `owner-${randomUUID().slice(0, 6)}@${TEST_DOMAIN}`,
          designation: "CTO",
        },
      });
      createdClientIds.push(client.id);

      const query = await createQuery(prisma, createServiceContext(salesMember.auth), {
        clientId: client.id,
        leadSourceId: leadSource.id,
        serviceIds: [service.id],
        subject: "High Priority Workflow Project",
        requirements: "Needs urgent SLA tracking.",
        estimatedBudget: 1500,
        currency: "USD",
      });
      createdQueryIds.push(query.id);

      const proposal = await createProposal(prisma, createServiceContext(salesMember.auth), {
        queryId: query.id,
        currency: "USD",
        sendImmediately: true,
        items: [
          {
            serviceId: service.id,
            scopeDescription: "Full portal delivery implementation",
            amount: 1500,
          },
        ],
      });

      const deal = await convertQueryToDeal(prisma, createServiceContext(salesMember.auth), {
        queryId: query.id,
        acceptedProposalId: proposal.id,
        outcome: "CONFIRMED",
        confirmedBudget: 1500,
        currency: "USD",
      });

      const project = await launchProjectFromDeal(prisma, createServiceContext(assigner.auth), {
        dealId: deal.id,
        title: "RediCuba SLA Portal",
        description: "Client launch project with high priority tracking.",
        priority: "MEDIUM",
        launchDate: "2026-12-10",
        deadline: "2027-02-15",
        projectManagerEmployeeId: pm.employeeId,
        salesManagerEmployeeId: sm.employeeId,
      });
      createdProjectIds.push(project.id);

      await assignProjectMember(prisma, createServiceContext(sm.auth), project.id, {
        employeeId: salesMember.employeeId,
        assignmentRole: "SALES_MEMBER",
      });
      await assignProjectMember(prisma, createServiceContext(pm.auth), project.id, {
        employeeId: dev1.employeeId,
        assignmentRole: "PRIMARY_DEVELOPER",
      });
      await assignProjectMember(prisma, createServiceContext(pm.auth), project.id, {
        employeeId: dev2.employeeId,
        assignmentRole: "SECONDARY_DEVELOPER",
      });

      // 1. Converting to HIGH via updateProjectDetails without reason fails cleanly
      await expect(
        updateProjectDetails(prisma, createServiceContext(pm.auth), project.id, {
          priority: "HIGH",
        }),
      ).rejects.toThrow(/reason/i);

      // Developer CANNOT escalate to High Priority via HTTP route (403)
      await loginViaCookie(dev1.email);
      const devEscRes = await escalatePost(
        new Request(`${ORIGIN}/api/projects/${project.id}/high-priority/escalate`, {
          method: "POST",
          headers: { "content-type": "application/json", origin: ORIGIN, host: "localhost:3000" },
          body: JSON.stringify({ reason: "Developer trying to escalate" }),
        }),
        { params: Promise.resolve({ id: project.id }) },
      );
      expect(devEscRes.status).toBe(403);

      // 2. PM escalates to HIGH with mandatory reason
      await loginViaCookie(pm.email);
      const escRes = await escalatePost(
        new Request(`${ORIGIN}/api/projects/${project.id}/high-priority/escalate`, {
          method: "POST",
          headers: { "content-type": "application/json", origin: ORIGIN, host: "localhost:3000" },
          body: JSON.stringify({ reason: "Client CEO flagged live checkout error." }),
        }),
        { params: Promise.resolve({ id: project.id }) },
      );
      expect(escRes.status).toBe(200);
      const escJson = (await escRes.json()) as {
        data: {
          priority: string;
          activeHighPriority: {
            id: string;
            reason: string;
            acknowledgedCount: number;
            requiredDeveloperCount: number;
          } | null;
        };
      };
      expect(escJson.data.priority).toBe("HIGH");
      expect(escJson.data.activeHighPriority?.reason).toBe("Client CEO flagged live checkout error.");
      expect(escJson.data.activeHighPriority?.acknowledgedCount).toBe(0);
      expect(escJson.data.activeHighPriority?.requiredDeveloperCount).toBe(2);

      // Direct priority downgrade via PATCH while ACTIVE escalation exists is blocked (409)
      const downgradeRes = await projectPatch(
        new Request(`${ORIGIN}/api/projects/${project.id}`, {
          method: "PATCH",
          headers: { "content-type": "application/json", origin: ORIGIN, host: "localhost:3000" },
          body: JSON.stringify({ priority: "MEDIUM" }),
        }),
        { params: Promise.resolve({ id: project.id }) },
      );
      expect(downgradeRes.status).toBe(409);

      // Dashboard shows the active High Priority project
      const dashBeforeResolve = await getAgencyDashboardSummary(
        prisma,
        createServiceContext(admin.auth),
      );
      const hpOnDash = dashBeforeResolve.highPriorityProjects.find((p) => p.projectId === project.id);
      expect(hpOnDash).toBeDefined();
      expect(hpOnDash?.reason).toBe("Client CEO flagged live checkout error.");
      expect(hpOnDash?.acknowledgedCount).toBe(0);
      expect(hpOnDash?.requiredDeveloperCount).toBe(2);

      // 3. Developer acknowledgement workflow (only assigned developers allowed; duplicate blocked)
      await loginViaCookie(salesMember.email);
      const nonDevAck = await ackPost(
        new Request(`${ORIGIN}/api/projects/${project.id}/high-priority/acknowledge`, {
          method: "POST",
          headers: { "content-type": "application/json", origin: ORIGIN, host: "localhost:3000" },
          body: JSON.stringify({ note: "Sales cannot ack" }),
        }),
        { params: Promise.resolve({ id: project.id }) },
      );
      expect(nonDevAck.status).toBe(403);

      await loginViaCookie(dev1.email);
      const ack1 = await ackPost(
        new Request(`${ORIGIN}/api/projects/${project.id}/high-priority/acknowledge`, {
          method: "POST",
          headers: { "content-type": "application/json", origin: ORIGIN, host: "localhost:3000" },
          body: JSON.stringify({ note: "Checking checkout logs right now." }),
        }),
        { params: Promise.resolve({ id: project.id }) },
      );
      expect(ack1.status).toBe(200);
      const ack1Json = (await ack1.json()) as {
        data: { activeHighPriority: { acknowledgedCount: number } };
      };
      expect(ack1Json.data.activeHighPriority.acknowledgedCount).toBe(1);

      // Duplicate ack by same developer is rejected (409)
      const dupAck = await ackPost(
        new Request(`${ORIGIN}/api/projects/${project.id}/high-priority/acknowledge`, {
          method: "POST",
          headers: { "content-type": "application/json", origin: ORIGIN, host: "localhost:3000" },
          body: JSON.stringify({}),
        }),
        { params: Promise.resolve({ id: project.id }) },
      );
      expect(dupAck.status).toBe(409);

      // 4. Daily automatic developer reminder tests (Day 0 -> none, Day 1 -> "1 day pass", Day 2 -> "2 days pass")
      const escalatedRow = await prisma.projectHighPriorityCase.findUniqueOrThrow({
        where: { id: escJson.data.activeHighPriority!.id },
      });
      const baseTime = escalatedRow.escalatedAt.getTime();

      const day0Scan = await scanHighPriorityEscalationReminders(prisma, {
        now: new Date(baseTime + 6 * 3_600_000),
        projectId: project.id,
      });
      expect(day0Scan.notificationsCreated).toBe(0);

      const day1Scan = await scanHighPriorityEscalationReminders(prisma, {
        now: new Date(baseTime + 25 * 3_600_000),
        projectId: project.id,
      });
      expect(day1Scan.notificationsCreated).toBeGreaterThanOrEqual(2);

      // Idempotent repeat scan on Day 1 sends zero additional reminders
      const day1Repeat = await scanHighPriorityEscalationReminders(prisma, {
        now: new Date(baseTime + 28 * 3_600_000),
        projectId: project.id,
      });
      expect(day1Repeat.notificationsCreated).toBe(0);

      const dev1Day1Notifs = await listMyNotifications(prisma, createServiceContext(dev1.auth), {});
      expect(
        dev1Day1Notifs.items.some(
          (n) =>
            n.eventType === "HIGH_PRIORITY_REMINDER" &&
            n.message.includes("1 day pass: RediCuba SLA Portal") &&
            n.message.includes("high priority is not resolved yet"),
        ),
      ).toBe(true);

      const day2Scan = await scanHighPriorityEscalationReminders(prisma, {
        now: new Date(baseTime + 49 * 3_600_000),
        projectId: project.id,
      });
      expect(day2Scan.notificationsCreated).toBeGreaterThanOrEqual(2);

      const dev2Day2Notifs = await listMyNotifications(prisma, createServiceContext(dev2.auth), {});
      expect(
        dev2Day2Notifs.items.some(
          (n) =>
            n.eventType === "HIGH_PRIORITY_REMINDER" &&
            n.message.includes("2 days pass: RediCuba SLA Portal"),
        ),
      ).toBe(true);

      // 5. Resolution workflow: Developer and PM CANNOT resolve (403); Sales Member / SM / CEO CAN resolve
      await loginViaCookie(dev1.email);
      const devResolveRes = await resolvePost(
        new Request(`${ORIGIN}/api/projects/${project.id}/high-priority/resolve`, {
          method: "POST",
          headers: { "content-type": "application/json", origin: ORIGIN, host: "localhost:3000" },
          body: JSON.stringify({
            solvedByDeveloperId: dev1.employeeId,
            resolutionSummary: "Developer trying to self-resolve.",
          }),
        }),
        { params: Promise.resolve({ id: project.id }) },
      );
      expect(devResolveRes.status).toBe(403);

      await loginViaCookie(pm.email);
      const pmResolveRes = await resolvePost(
        new Request(`${ORIGIN}/api/projects/${project.id}/high-priority/resolve`, {
          method: "POST",
          headers: { "content-type": "application/json", origin: ORIGIN, host: "localhost:3000" },
          body: JSON.stringify({
            solvedByDeveloperId: dev1.employeeId,
            resolutionSummary: "PM cannot resolve directly.",
          }),
        }),
        { params: Promise.resolve({ id: project.id }) },
      );
      expect(pmResolveRes.status).toBe(403);

      // Sales Member resolves, assigning solver dev1 & explaining how it was solved
      await loginViaCookie(salesMember.email);
      const salesResolveRes = await resolvePost(
        new Request(`${ORIGIN}/api/projects/${project.id}/high-priority/resolve`, {
          method: "POST",
          headers: { "content-type": "application/json", origin: ORIGIN, host: "localhost:3000" },
          body: JSON.stringify({
            solvedByDeveloperId: dev1.employeeId,
            resolutionSummary: "Fixed Stripe webhook timeout and verified live checkout with client.",
          }),
        }),
        { params: Promise.resolve({ id: project.id }) },
      );
      expect(salesResolveRes.status).toBe(200);
      const resolvedJson = (await salesResolveRes.json()) as {
        data: {
          priority: string;
          activeHighPriority: unknown;
          highPriorityCases: Array<{
            status: string;
            solvedByDeveloperId: string | null;
            resolutionSummary: string | null;
          }>;
        };
      };
      expect(resolvedJson.data.priority).toBe("MEDIUM");
      expect(resolvedJson.data.activeHighPriority).toBeNull();
      expect(resolvedJson.data.highPriorityCases[0]?.status).toBe("RESOLVED");
      expect(resolvedJson.data.highPriorityCases[0]?.solvedByDeveloperId).toBe(dev1.employeeId);
      expect(resolvedJson.data.highPriorityCases[0]?.resolutionSummary).toContain("Stripe webhook");

      // Resolved project disappears immediately from Dashboard High Priority block
      const dashAfterResolve = await getAgencyDashboardSummary(
        prisma,
        createServiceContext(admin.auth),
      );
      expect(
        dashAfterResolve.highPriorityProjects.some((p) => p.projectId === project.id),
      ).toBe(false);

      // Day 3 reminder scan emits zero reminders for this resolved project
      const day3Scan = await scanHighPriorityEscalationReminders(prisma, {
        now: new Date(baseTime + 73 * 3_600_000),
        projectId: project.id,
      });
      expect(day3Scan.notificationsCreated).toBe(0);
    },
  );
});
