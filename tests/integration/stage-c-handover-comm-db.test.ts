import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { RoleCode, type PrismaClient } from "@/generated/prisma/client";
import { requireDatabaseUrl } from "@/lib/env";
import { ConflictError, ForbiddenError } from "@/lib/errors";
import { createClient } from "@/modules/clients/services/client.service";
import { createQuery } from "@/modules/clients/services/query.service";
import {
  createClientCommunication,
  createInternalCommunicationNote,
  getProjectCommunicationTimeline,
  listClientCommunications,
  updateClientCommunicationFollowUp,
} from "@/modules/communications/services/communication.service";
import {
  acknowledgeHandover,
  cancelHandover,
  createHandover,
  getHandoverDetail,
  listHandovers,
  rejectHandover,
  reviseHandover,
  submitHandover,
  updateHandoverDraft,
} from "@/modules/handovers/services/handover.service";
import { assignProjectMember } from "@/modules/projects/services/assignment.service";
import { launchProjectFromDeal } from "@/modules/projects/services/project-launch.service";
import { createProjectUpdate } from "@/modules/projects/services/project.service";
import { convertQueryToDeal } from "@/modules/sales/services/deal.service";
import { createProposal } from "@/modules/sales/services/proposal.service";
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
import { POST as interactionsPost } from "@/app/api/communications/interactions/route";
import { POST as handoverAckPost } from "@/app/api/handovers/[id]/acknowledge/route";
import { GET as handoversGet, POST as handoversPost } from "@/app/api/handovers/route";
import { GET as projectTimelineGet } from "@/app/api/projects/[id]/communications/route";

const TEST_DOMAIN = "stage24c-handover-db.doptortech.local";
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

describe("Stage 2.4C PostgreSQL Shift Handover, Communications & Route Security Integration", () => {
  let prisma: PrismaClient;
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
    const email = `stagec-${roleCode.toLowerCase()}-${suffix}@${TEST_DOMAIN}`;
    const passwordHash = await hashPassword("StageCTestPass123!");
    const role = await prisma.role.findUniqueOrThrow({ where: { code: roleCode } });
    const dept = await prisma.department.findFirstOrThrow({ where: { isActive: true } });

    const created = await prisma.user.create({
      data: {
        name: `StageC ${roleCode} ${suffix}`,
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
    if (!auth || !created.employee) throw new Error("Expected resolved auth context.");

    return {
      userId: created.id,
      employeeId: created.employee.id,
      email,
      auth,
    };
  }

  async function seedProjectFixture() {
    const assigner = await seedActor("PROJECT_ASSIGNER");
    const pm = await seedActor("PROJECT_MANAGER");
    const sm = await seedActor("SALES_MANAGER");
    const salesA = await seedActor("SALES_MEMBER");
    const salesB = await seedActor("SALES_MEMBER");
    const unassignedSales = await seedActor("SALES_MEMBER");
    const dev = await seedActor("DEVELOPER");

    const leadSource = await prisma.leadSource.findFirstOrThrow({ where: { isActive: true } });
    const service = await prisma.service.findFirstOrThrow({ where: { isActive: true } });

    const client = await createClient(prisma, createServiceContext(sm.auth), {
      companyName: `StageC Acme ${randomUUID().slice(0, 6)}`,
      country: "United States",
      clientType: "ENTERPRISE",
      primaryContact: {
        name: "Maya Lin",
        email: `maya-${randomUUID().slice(0, 6)}@${TEST_DOMAIN}`,
        designation: "VP Operations",
      },
    });
    createdClientIds.push(client.id);

    const query = await createQuery(prisma, createServiceContext(salesA.auth), {
      clientId: client.id,
      clientContactId: client.contacts[0]!.id,
      leadSourceId: leadSource.id,
      subject: "Stage C Continuity Web Platform",
      requirements: "Full SaaS platform with structured shift continuity.",
      estimatedBudget: 24000,
      currency: "USD",
      serviceIds: [service.id],
    });
    createdQueryIds.push(query.id);

    const proposal = await createProposal(prisma, createServiceContext(sm.auth), {
      queryId: query.id,
      currency: "USD",
      sendImmediately: true,
      items: [
        {
          serviceId: service.id,
          scopeDescription: "Architecture, frontend UI, PostgreSQL backend, UAT support.",
          amount: 24000,
        },
      ],
    });

    const deal = await convertQueryToDeal(prisma, createServiceContext(sm.auth), {
      queryId: query.id,
      outcome: "CONFIRMED",
      acceptedProposalId: proposal.id,
      confirmedBudget: 24000,
      currency: "USD",
    });

    const launched = await launchProjectFromDeal(prisma, createServiceContext(assigner.auth), {
      dealId: deal.id,
      title: "Stage C Continuity Platform",
      description: "Managed end-to-end delivery project.",
      launchDate: "2026-12-13",
      deadline: "2027-02-28",
      projectManagerEmployeeId: pm.employeeId,
      salesManagerEmployeeId: sm.employeeId,
      priority: "HIGH",
    });
    createdProjectIds.push(launched.id);

    // Assign Primary Developer + Dedicated Sales Member A
    await assignProjectMember(prisma, createServiceContext(pm.auth), launched.id, {
      employeeId: dev.employeeId,
      assignmentRole: "PRIMARY_DEVELOPER",
    });
    await assignProjectMember(prisma, createServiceContext(sm.auth), launched.id, {
      employeeId: salesA.employeeId,
      assignmentRole: "SALES_MEMBER",
    });

    return { assigner, pm, sm, salesA, salesB, unassignedSales, dev, client, query, project: launched };
  }

  async function cleanupAllStageCFixtures() {
    const orphanClients = await prisma.client.findMany({
      where: { companyName: { startsWith: "StageC Acme" } },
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
      const handoverRows = await prisma.salesHandoverNote.findMany({
        where: { projectId: { in: allProjectIds } },
        select: { id: true },
      });
      const handoverIds = handoverRows.map((h) => h.id);
      if (handoverIds.length > 0) {
        await prisma.auditLog.deleteMany({ where: { entityId: { in: handoverIds } } });
        await prisma.salesHandoverNote.updateMany({
          where: { id: { in: handoverIds } },
          data: { supersedesHandoverId: null },
        });
        await prisma.salesHandoverNote.deleteMany({ where: { id: { in: handoverIds } } });
      }
      await prisma.clientInteraction.deleteMany({
        where: { projectId: { in: allProjectIds } },
      });
      await prisma.project.updateMany({
        where: { id: { in: allProjectIds } },
        data: { verifiedSalesBriefId: null },
      });
      await prisma.projectScopeItem.deleteMany({
        where: { scopeVersion: { projectId: { in: allProjectIds } } },
      });
      await prisma.projectScopeVersion.deleteMany({
        where: { projectId: { in: allProjectIds } },
      });
      await prisma.projectUpdate.deleteMany({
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
      await prisma.notification.deleteMany({
        where: { projectId: { in: allProjectIds } },
      });
      await prisma.auditLog.deleteMany({ where: { entityId: { in: allProjectIds } } });
      await prisma.project.deleteMany({ where: { id: { in: allProjectIds } } });
    }
    if (allQueryIds.length > 0) {
      await prisma.dealService.deleteMany({
        where: { deal: { queryId: { in: allQueryIds } } },
      });
      await prisma.deal.deleteMany({ where: { queryId: { in: allQueryIds } } });
      await prisma.proposal.deleteMany({ where: { queryId: { in: allQueryIds } } });
      await prisma.clientInteraction.deleteMany({ where: { queryId: { in: allQueryIds } } });
      await prisma.auditLog.deleteMany({ where: { entityId: { in: allQueryIds } } });
      await prisma.clientQuery.deleteMany({ where: { id: { in: allQueryIds } } });
    }
    if (allClientIds.length > 0) {
      await prisma.clientInteraction.deleteMany({ where: { clientId: { in: allClientIds } } });
      await prisma.clientContact.deleteMany({ where: { clientId: { in: allClientIds } } });
      await prisma.auditLog.deleteMany({ where: { entityId: { in: allClientIds } } });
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
    prisma = createPrismaClient(requireDatabaseUrl());
    await cleanupAllStageCFixtures();
  });

  beforeEach(() => {
    activeCookieJar = {};
  });

  afterAll(async () => {
    await cleanupAllStageCFixtures();
    await prisma.$disconnect();
  });

  it("enforces complete Shift Handover lifecycle, immutability, DB constraints, and controlled revision", async () => {
    const f = await seedProjectFixture();
    const tomorrow = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);

    // Unassigned SALES_MEMBER & DEVELOPER cannot author handover for project
    await expect(
      createHandover(prisma, createServiceContext(f.unassignedSales.auth), {
        projectId: f.project.id,
        incomingEmployeeId: f.salesB.employeeId,
        lastCommunication: "Attempted unauthorized handover note.",
        conversationStatus: "Pending follow-up verification",
        latestRequirements: "Original agreed delivery scope.",
        pendingActions: "Unassigned user should be rejected by policy.",
        nextFollowUpAt: tomorrow,
        submitImmediately: true,
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);

    await expect(
      createHandover(prisma, createServiceContext(f.dev.auth), {
        projectId: f.project.id,
        incomingEmployeeId: f.salesB.employeeId,
        lastCommunication: "Developer cannot create sales handover.",
        conversationStatus: "Pending follow-up verification",
        latestRequirements: "Original agreed delivery scope.",
        pendingActions: "Developer should be rejected by policy.",
        nextFollowUpAt: tomorrow,
        submitImmediately: true,
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);

    // 1. Outgoing SALES_MEMBER creates a draft
    const draft = await createHandover(prisma, createServiceContext(f.salesA.auth), {
      projectId: f.project.id,
      incomingEmployeeId: f.salesB.employeeId,
      handoverTitle: "Night Shift Transition",
      lastCommunication: "Initial draft note.",
      conversationStatus: "Pending follow-up",
      latestRequirements: "SSO toggle stays disabled",
      pendingActions: "Call client tomorrow morning",
      submitImmediately: false,
    });
    expect(draft.status).toBe("DRAFT");

    // Duplicate active DRAFT/SUBMITTED for same pair is blocked
    await expect(
      createHandover(prisma, createServiceContext(f.salesA.auth), {
        projectId: f.project.id,
        incomingEmployeeId: f.salesB.employeeId,
        handoverTitle: "Duplicate draft",
        lastCommunication: "Another draft",
        conversationStatus: "Open",
        latestRequirements: "Same requirements",
        pendingActions: "Follow up",
        submitImmediately: false,
      }),
    ).rejects.toBeInstanceOf(ConflictError);

    // 2. Edit Draft & submit
    const updatedDraft = await updateHandoverDraft(prisma, createServiceContext(f.salesA.auth), draft.id, {
      lastCommunication: "Emailed staging credentials and QA acceptance checklist to Maya Lin.",
      unresolvedIssues: "Client requested clarifying invoice breakdown by Tuesday.",
      nextFollowUpAt: tomorrow,
    });
    expect(updatedDraft.status).toBe("DRAFT");

    const submitted = await submitHandover(prisma, createServiceContext(f.salesA.auth), draft.id);
    expect(submitted.status).toBe("SUBMITTED");
    expect(submitted.submittedAt).toBeTruthy();

    // Submitted handover cannot be edited in place
    await expect(
      updateHandoverDraft(prisma, createServiceContext(f.salesA.auth), draft.id, {
        lastCommunication: "Attempt silent overwrite",
      }),
    ).rejects.toBeInstanceOf(ConflictError);

    // Verify merely reading the handover did NOT mark it acknowledged
    const viewed = await getHandoverDetail(prisma, createServiceContext(f.salesB.auth), submitted.id);
    expect(viewed.status).toBe("SUBMITTED");
    expect(viewed.acknowledgedAt).toBeNull();

    // Outgoing Sales Member cannot acknowledge their own handover, and Sales Manager (not designated incoming) cannot acknowledge
    await expect(
      acknowledgeHandover(prisma, createServiceContext(f.salesA.auth), submitted.id, {
        acknowledgementNote: "Self ack",
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);

    await expect(
      acknowledgeHandover(prisma, createServiceContext(f.sm.auth), submitted.id, {
        acknowledgementNote: "Manager override",
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);

    // 3. Designated incoming rejects with clarification reason
    const rejected = await rejectHandover(prisma, createServiceContext(f.salesB.auth), submitted.id, {
      rejectionReason: "Please include the exact agreed staging feedback deadline time.",
    });
    expect(rejected.status).toBe("REJECTED");
    expect(rejected.rejectionReason).toContain("staging feedback deadline");

    // 4. Outgoing creates a controlled revision preserving original record immutably
    const revised = await reviseHandover(prisma, createServiceContext(f.salesA.auth), rejected.id, {
      lastCommunication: "Emailed staging credentials and confirmed 3 PM UTC feedback deadline.",
      conversationStatus: "Waiting on Maya feedback by 3 PM UTC",
      latestRequirements: "SSO stays disabled during UAT; invoice breakdown sent separately.",
      pendingActions: "Send follow-up nudge if no reply by 3:30 PM UTC.",
      unresolvedIssues: "Invoice breakdown pending finance approval.",
      nextFollowUpAt: tomorrow,
      submitImmediately: true,
    });
    expect(revised.status).toBe("SUBMITTED");
    expect(revised.supersedesHandover?.id).toBe(rejected.id);

    const oldAfterRevision = await getHandoverDetail(
      prisma,
      createServiceContext(f.salesA.auth),
      rejected.id,
    );
    expect(oldAfterRevision.status).toBe("REJECTED");
    expect(oldAfterRevision.revisedByHandover?.id).toBe(revised.id);

    // 5. Designated incoming explicitly acknowledges the revised handover
    const acked = await acknowledgeHandover(prisma, createServiceContext(f.salesB.auth), revised.id, {
      acknowledgementNote: "Confirmed all details and scheduled 3 PM calendar reminder.",
    });
    expect(acked.status).toBe("ACKNOWLEDGED");
    expect(acked.acknowledgedBy?.id).toBe(f.salesB.employeeId);
    expect(acked.acknowledgementNote).toContain("3 PM calendar reminder");

    // Check DB constraint directly rejects invalid self-handover
    await expect(
      prisma.$executeRaw`
        INSERT INTO sales_handover_notes (
          id, handover_code, project_id, outgoing_employee_id, incoming_employee_id,
          status, last_communication, conversation_status, latest_requirements, pending_actions, updated_at
        ) VALUES (
          gen_random_uuid(), 'HND-BAD-SELF', ${f.project.id}::uuid, ${f.salesA.employeeId}::uuid, ${f.salesA.employeeId}::uuid,
          'DRAFT', 'bad', 'bad', 'bad', 'bad', NOW()
        )
      `,
    ).rejects.toThrow();

    // 6. Test cancellation blocks acknowledgement
    const thirdDraft = await createHandover(prisma, createServiceContext(f.salesA.auth), {
      projectId: f.project.id,
      incomingEmployeeId: f.salesB.employeeId,
      lastCommunication: "Shift transfer planned for Sunday",
      conversationStatus: "Scheduled",
      latestRequirements: "Standard monitoring",
      pendingActions: "Watch inbox",
      nextFollowUpAt: tomorrow,
      submitImmediately: true,
    });
    const cancelled = await cancelHandover(prisma, createServiceContext(f.salesA.auth), thirdDraft.id, {
      cancellationReason: "Shift swap no longer needed.",
    });
    expect(cancelled.status).toBe("CANCELLED");

    await expect(
      acknowledgeHandover(prisma, createServiceContext(f.salesB.auth), cancelled.id, {}),
    ).rejects.toBeInstanceOf(ConflictError);

    const listed = await listHandovers(prisma, createServiceContext(f.salesB.auth), { view: "incoming" });
    expect(listed.items.some((h) => h.id === revised.id)).toBe(true);
  }, 15_000);

  it("records manual client interactions, internal notes, dev updates, and preserves strict timeline distinction", async () => {
    const f = await seedProjectFixture();
    const followUpDate = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10);

    // Developer cannot log client-facing manual sales interaction
    await expect(
      createClientCommunication(prisma, createServiceContext(f.dev.auth), {
        projectId: f.project.id,
        channel: "MEETING",
        direction: "INBOUND",
        subject: "Unauthorized Client Call",
        summary: "Should fail RBAC.",
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);

    // Sales Member records manual client meeting + follow-up
    const interaction = await createClientCommunication(prisma, createServiceContext(f.salesA.auth), {
      projectId: f.project.id,
      channel: "MEETING",
      direction: "INBOUND",
      subject: "Client UAT Walkthrough Call",
      summary: "Walked client VP through staging release; client approved Phase 1 screens.",
      outcome: "Positive sign-off on Phase 1",
      referenceUrl: "https://meet.example.com/notes/uat-1",
      nextFollowUpAt: followUpDate,
    });
    expect(interaction.isManuallyRecorded).toBe(true);
    expect(interaction.channel).toBe("MEETING");

    const completedInteraction = await updateClientCommunicationFollowUp(
      prisma,
      createServiceContext(f.salesA.auth),
      interaction.id,
      { markFollowUpCompleted: true, outcome: "Follow-up confirmation logged" },
    );
    expect(completedInteraction.followUpCompletedAt).toBeTruthy();

    // Sales Member logs internal note (explicitly internal)
    await createInternalCommunicationNote(prisma, createServiceContext(f.salesA.auth), {
      projectId: f.project.id,
      title: "Internal Buffer Guidance",
      content: "Keep 2-day contingency margin internal before promising bonus scope.",
    });

    // Developer posts technical update (internal to team)
    await createProjectUpdate(prisma, createServiceContext(f.dev.auth), f.project.id, {
      updateType: "DEVELOPER_UPDATE",
      visibility: "INTERNAL",
      title: "API Hardening Complete",
      content: "Finished rate limiting and input schema verification.",
      hasBlocker: false,
    });

    const timeline = await getProjectCommunicationTimeline(
      prisma,
      createServiceContext(f.salesA.auth),
      f.project.id,
    );
    expect(timeline.items.length).toBeGreaterThanOrEqual(3);

    const clientEntry = timeline.items.find((i) => i.kind === "CLIENT_FACING_MANUAL");
    const internalEntry = timeline.items.find((i) => i.kind === "INTERNAL_NOTE");
    const devEntry = timeline.items.find((i) => i.kind === "DEVELOPER_UPDATE");

    expect(clientEntry?.isInternalOnly).toBe(false);
    expect(clientEntry?.isManuallyRecorded).toBe(true);
    expect(internalEntry?.isInternalOnly).toBe(true);
    expect(devEntry?.isInternalOnly).toBe(true);

    const commsList = await listClientCommunications(prisma, createServiceContext(f.sm.auth), {
      projectId: f.project.id,
      channel: "MEETING",
    });
    expect(commsList.items.some((c) => c.id === interaction.id)).toBe(true);
  }, 15_000);

  it("protects Stage C API route handlers with session cookies, RBAC, and CSRF origin checks", async () => {
    const f = await seedProjectFixture();

    // 1. Unauthenticated request blocked with 401
    const unauthRes = await handoversGet(new Request(`${ORIGIN}/api/handovers`) as never);
    expect(unauthRes.status).toBe(401);

    // 2. Sign in as Sales Member A
    const loginRes = await loginPost(
      new Request(`${ORIGIN}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json", origin: ORIGIN, host: "localhost:3000" },
        body: JSON.stringify({ email: f.salesA.email, password: "StageCTestPass123!" }),
      }),
    );
    expect(loginRes.status).toBe(200);
    applySetCookie(loginRes);

    // 3. Forged Origin fails CSRF validation with 403
    const csrfHandoverRes = await handoversPost(
      new Request(`${ORIGIN}/api/handovers`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          origin: "https://attacker.example.com",
        },
        body: JSON.stringify({ projectId: f.project.id, incomingEmployeeId: f.salesB.employeeId }),
      }),
    );
    expect(csrfHandoverRes.status).toBe(403);

    const csrfCommRes = await interactionsPost(
      new Request(`${ORIGIN}/api/communications/interactions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          origin: "https://attacker.example.com",
        },
        body: JSON.stringify({}),
      }),
    );
    expect(csrfCommRes.status).toBe(403);

    const csrfAckRes = await handoverAckPost(
      new Request(`${ORIGIN}/api/handovers/${randomUUID()}/acknowledge`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          origin: "https://attacker.example.com",
        },
        body: JSON.stringify({}),
      }),
      { params: Promise.resolve({ id: randomUUID() }) },
    );
    expect(csrfAckRes.status).toBe(403);

    // 4. Valid origin interaction + project timeline retrieval works
    const validInteractionRes = await interactionsPost(
      new Request(`${ORIGIN}/api/communications/interactions`, {
        method: "POST",
        headers: { "Content-Type": "application/json", origin: ORIGIN, host: "localhost:3000" },
        body: JSON.stringify({
          projectId: f.project.id,
          channel: "EMAIL",
          direction: "OUTBOUND",
          subject: "Route Test Follow-up",
          summary: "Sent weekly progress update via email.",
        }),
      }),
    );
    expect(validInteractionRes.status).toBe(201);

    const timelineRes = await projectTimelineGet(
      new Request(`${ORIGIN}/api/projects/${f.project.id}/communications`),
      { params: Promise.resolve({ id: f.project.id }) },
    );
    expect(timelineRes.status).toBe(200);
    const timelineJson = (await timelineRes.json()) as {
      success: boolean;
      data: { items: Array<{ title: string }> };
    };
    expect(timelineJson.success).toBe(true);
    expect(timelineJson.data.items.some((i) => i.title === "Route Test Follow-up")).toBe(true);
  }, 15_000);
});
