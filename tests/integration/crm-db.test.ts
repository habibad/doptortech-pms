import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { RoleCode, type PrismaClient } from "@/generated/prisma/client";
import { requireDatabaseUrl } from "@/lib/env";
import { BadRequestError, ConflictError, ForbiddenError } from "@/lib/errors";
import {
  addClientContact,
  createClient,
  getClientById,
  updateClient,
} from "@/modules/clients/services/client.service";
import {
  assignQuerySalesMember,
  createQuery,
  getQueryById,
  getQueryMetadata,
  listQueries,
  transitionQueryStatus,
  updateQuery,
  updateQuerySourceProfile,
} from "@/modules/clients/services/query.service";
import { createSalesActivity } from "@/modules/sales/services/activity.service";
import { convertQueryToDeal, getDealById } from "@/modules/sales/services/deal.service";
import {
  listNegotiationsForQuery,
  recordNegotiation,
} from "@/modules/sales/services/negotiation.service";
import { createProposal, updateProposal } from "@/modules/sales/services/proposal.service";
import { createUserSession, hashPassword, validateSessionToken } from "@/server/auth";
import { createPrismaClient } from "@/server/database/prisma-client";
import { resolveAuthorizationContext, type AuthorizationContext } from "@/server/security";
import { createServiceContext } from "@/server/services/base-service";

const TEST_DOMAIN = "stage24a-crm-db.doptortech.local";

describe("Stage 2.4A PostgreSQL CRM & Sales Pipeline Integration", () => {
  let prisma: PrismaClient;
  const originalSmtpHost = process.env.SMTP_HOST;
  const originalSmtpFrom = process.env.SMTP_FROM;
  const createdUserIds: string[] = [];
  const createdEmployeeIds: string[] = [];
  const createdClientIds: string[] = [];
  const createdQueryIds: string[] = [];

  async function seedActor(roleCode: RoleCode): Promise<{
    userId: string;
    employeeId: string;
    auth: AuthorizationContext;
  }> {
    const suffix = randomUUID().slice(0, 8);
    const email = `crm-${roleCode.toLowerCase()}-${suffix}@${TEST_DOMAIN}`;
    const passwordHash = await hashPassword("CrmTestPass123!");
    const role = await prisma.role.findUniqueOrThrow({ where: { code: roleCode } });
    const dept = await prisma.department.findFirstOrThrow({ where: { isActive: true } });

    const created = await prisma.user.create({
      data: {
        name: `CRM ${roleCode} ${suffix}`,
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
    if (created.employee) createdEmployeeIds.push(created.employee.id);

    const session = await createUserSession(prisma, { userId: created.id });
    const validated = await validateSessionToken(prisma, session.rawToken);
    if (!validated) throw new Error("Expected valid session for test actor.");
    const auth = await resolveAuthorizationContext(prisma, validated);

    return { userId: created.id, employeeId: created.employee!.id, auth };
  }

  beforeAll(() => {
    delete process.env.SMTP_HOST;
    delete process.env.SMTP_FROM;
    prisma = createPrismaClient(requireDatabaseUrl());
  });

  afterAll(async () => {
    if (originalSmtpHost === undefined) delete process.env.SMTP_HOST;
    else process.env.SMTP_HOST = originalSmtpHost;
    if (originalSmtpFrom === undefined) delete process.env.SMTP_FROM;
    else process.env.SMTP_FROM = originalSmtpFrom;
    const dealRows = createdQueryIds.length
      ? await prisma.deal.findMany({
          where: { queryId: { in: createdQueryIds } },
          select: { id: true },
        })
      : [];
    const dealIds = dealRows.map((d) => d.id);

    if (createdUserIds.length > 0 || createdClientIds.length > 0 || createdQueryIds.length > 0) {
      await prisma.auditLog.deleteMany({
        where: {
          OR: [
            { actorId: { in: createdUserIds } },
            { entityId: { in: [...createdClientIds, ...createdQueryIds, ...dealIds] } },
          ],
        },
      });
    }
    if (dealIds.length > 0) {
      await prisma.dealService.deleteMany({ where: { dealId: { in: dealIds } } });
      await prisma.deal.deleteMany({ where: { id: { in: dealIds } } });
    }
    if (createdQueryIds.length > 0) {
      await prisma.clientInteraction.deleteMany({ where: { queryId: { in: createdQueryIds } } });
      await prisma.proposal.deleteMany({ where: { queryId: { in: createdQueryIds } } });
      await prisma.clientQuery.deleteMany({ where: { id: { in: createdQueryIds } } });
    }
    if (createdClientIds.length > 0) {
      await prisma.clientInteraction.deleteMany({ where: { clientId: { in: createdClientIds } } });
      await prisma.clientContact.deleteMany({ where: { clientId: { in: createdClientIds } } });
      await prisma.client.deleteMany({ where: { id: { in: createdClientIds } } });
    }
    if (createdUserIds.length > 0) {
      await prisma.notification.deleteMany({ where: { userId: { in: createdUserIds } } });
      await prisma.userSession.deleteMany({ where: { userId: { in: createdUserIds } } });
      await prisma.employee.deleteMany({ where: { userId: { in: createdUserIds } } });
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
    }
    await prisma.$disconnect();
  });

  it("manages clients, multiple contacts, duplicate prevention, and full CRM audit trails", async () => {
    const salesManager = await seedActor("SALES_MANAGER");
    const developer = await seedActor("DEVELOPER");
    const smCtx = createServiceContext(salesManager.auth);
    const devCtx = createServiceContext(developer.auth);

    const company = `Acme Robotics ${randomUUID().slice(0, 6)}`;

    // Developer cannot create clients
    await expect(
      createClient(prisma, devCtx, {
        companyName: company,
        country: "United States",
      }),
    ).rejects.toThrow(ForbiddenError);

    const created = await createClient(prisma, smCtx, {
      companyName: company,
      country: "United States",
      clientType: "ENTERPRISE",
      industry: "Robotics",
      status: "PROSPECT",
      primaryContact: {
        name: "Alice Primary",
        email: `alice-${randomUUID().slice(0, 6)}@${TEST_DOMAIN}`,
        designation: "CTO",
        isPrimary: true,
      },
    });
    createdClientIds.push(created.id);
    expect(created.contacts).toHaveLength(1);
    expect(created.contacts[0]?.isPrimary).toBe(true);

    // Duplicate company + country prevented with 409 ConflictError
    await expect(
      createClient(prisma, smCtx, {
        companyName: company.toUpperCase(),
        country: "united states",
      }),
    ).rejects.toThrow(ConflictError);

    // Adding a second primary contact atomically switches previous primary off
    const second = await addClientContact(prisma, smCtx, created.id, {
      name: "Bob Secondary",
      email: `bob-${randomUUID().slice(0, 6)}@${TEST_DOMAIN}`,
      isPrimary: true,
    });
    expect(second.isPrimary).toBe(true);

    const detail = await getClientById(prisma, smCtx, created.id);
    expect(detail.contacts).toHaveLength(2);
    expect(detail.contacts.filter((c) => c.isPrimary)).toHaveLength(1);
    expect(detail.contacts.find((c) => c.id === second.id)?.isPrimary).toBe(true);

    const updated = await updateClient(prisma, smCtx, created.id, {
      companyName: company,
      country: "United States",
      clientType: "ENTERPRISE",
      industry: "Autonomous Systems",
      status: "ACTIVE",
    });
    expect(updated.industry).toBe("Autonomous Systems");
  });

  it(
    "executes query lifecycle, assignment history, notifications, IDOR guards, proposals, negotiations, and single-conversion deals",
    { timeout: 15_000 },
    async () => {
    const salesManager = await seedActor("SALES_MANAGER");
    const salesA = await seedActor("SALES_MEMBER");
    const salesB = await seedActor("SALES_MEMBER");
    const developer = await seedActor("DEVELOPER");

    const smCtx = createServiceContext(salesManager.auth);
    const salesACtx = createServiceContext(salesA.auth);
    const salesBCtx = createServiceContext(salesB.auth);

    const meta = await getQueryMetadata(prisma, smCtx);
    expect(meta.leadSources.length).toBeGreaterThanOrEqual(5);
    expect(meta.services.length).toBeGreaterThanOrEqual(3);

    const client = await createClient(prisma, smCtx, {
      companyName: `Pipeline Co ${randomUUID().slice(0, 6)}`,
      country: "Germany",
      status: "PROSPECT",
      primaryContact: {
        name: "Hans Buyer",
        email: `hans-${randomUUID().slice(0, 6)}@${TEST_DOMAIN}`,
        isPrimary: true,
      },
    });
    createdClientIds.push(client.id);

    const leadSource = meta.leadSources.find((ls) => ls.name === "Upwork") ?? meta.leadSources[0]!;
    const serviceA = meta.services[0]!;
    const serviceB = meta.services[1] ?? meta.services[0]!;

    const profileLabel = `DoptorTech Upwork ${randomUUID().slice(0, 4)}`;

    // 1. Create Query with tracked Upwork profile name
    const query = await createQuery(prisma, salesACtx, {
      clientId: client.id,
      clientContactId: client.contacts[0]!.id,
      leadSourceId: leadSource.id,
      sourceProfileName: profileLabel,
      subject: "Real-Time Telemetry SaaS Platform",
      requirements: "Multi-tenant Next.js dashboard with PostgreSQL reporting.",
      estimatedBudget: 35000,
      currency: "USD",
      serviceIds: [serviceA.id],
    });
    createdQueryIds.push(query.id);
    expect(query.status).toBe("NEW");
    expect(query.sourceProfileName).toBe(profileLabel);

    const byProfileList = await listQueries(prisma, smCtx, {
      sourceProfileName: profileLabel,
    });
    expect(byProfileList.items.some((item) => item.id === query.id)).toBe(true);

    // 2. Sales Member cannot assign queries (requires queries:assign)
    await expect(
      assignQuerySalesMember(prisma, salesACtx, query.id, { employeeId: salesA.employeeId }),
    ).rejects.toThrow(ForbiddenError);

    // Cannot assign Developer to a query
    await expect(
      assignQuerySalesMember(prisma, smCtx, query.id, { employeeId: developer.employeeId }),
    ).rejects.toThrow(BadRequestError);

    // 3. Sales Manager assigns Sales A -> NEW transitions to ASSIGNED + in-app Notification saved
    const assignedA = await assignQuerySalesMember(prisma, smCtx, query.id, {
      employeeId: salesA.employeeId,
      notes: "Lead EU enterprise discovery",
    });
    expect(assignedA.status).toBe("ASSIGNED");
    expect(assignedA.activeAssignment?.employeeId).toBe(salesA.employeeId);

    const notification = await prisma.notification.findFirst({
      where: { userId: salesA.userId, entityId: query.id, eventType: "QUERY_ASSIGNED" },
    });
    expect(notification).not.toBeNull();

    // 4. IDOR Check: Sales B (not assigned to this query) cannot mutate it
    await expect(
      updateQuery(prisma, salesBCtx, query.id, {
        leadSourceId: leadSource.id,
        subject: "Hijacked Subject",
        requirements: "Unauthorized edit attempt",
        estimatedBudget: 1,
        currency: "USD",
        serviceIds: [serviceA.id],
      }),
    ).rejects.toThrow(ForbiddenError);

    // 5. Reassign from Sales A to Sales B -> preserves history & switches active assignment
    const assignedB = await assignQuerySalesMember(prisma, smCtx, query.id, {
      employeeId: salesB.employeeId,
      notes: "Shift handover reassignment",
    });
    expect(assignedB.activeAssignment?.employeeId).toBe(salesB.employeeId);
    expect(assignedB.assignmentHistory).toHaveLength(2);
    expect(assignedB.assignmentHistory.some((h) => h.assignmentStatus === "REASSIGNED")).toBe(true);

    // 6. Status transitions enforced by server state machine
    await expect(
      transitionQueryStatus(prisma, salesBCtx, query.id, { status: "WON" }),
    ).rejects.toThrow(BadRequestError);

    await transitionQueryStatus(prisma, salesBCtx, query.id, { status: "CONTACTED" });
    const qualified = await transitionQueryStatus(prisma, salesBCtx, query.id, {
      status: "QUALIFIED",
      reason: "Confirmed technical fit and timeline",
    });
    expect(qualified.qualifiedAt).not.toBeNull();

    // 7. Log Sales Activity / Client Interaction
    const interaction = await createSalesActivity(prisma, salesBCtx, {
      queryId: query.id,
      channel: "ZOOM",
      direction: "OUTBOUND",
      subject: "Architecture & Budget Walkthrough",
      summary: "Confirmed Q1 launch targets and API integration scope.",
    });
    expect(interaction.queryId).toBe(query.id);

    // 8. Proposal v1 & v2 creation + immutability after SENT
    const propV1 = await createProposal(prisma, salesBCtx, {
      queryId: query.id,
      scopeSummary: "Phase 1 & 2 full platform delivery",
      currency: "USD",
      sendImmediately: true,
      items: [
        { serviceId: serviceA.id, scopeDescription: "Core Web App", amount: 25000 },
        { serviceId: serviceB.id, scopeDescription: "API Integrations", amount: 10000 },
      ],
    });
    expect(propV1.versionNumber).toBe(1);
    expect(propV1.totalAmount).toBe("35000");
    expect(propV1.status).toBe("SENT");

    // Non-draft proposal items cannot be overwritten directly
    await expect(
      updateProposal(prisma, salesBCtx, propV1.id, {
        items: [{ serviceId: serviceA.id, scopeDescription: "Silent change", amount: 100 }],
      }),
    ).rejects.toThrow(ConflictError);

    const queryAfterProp = await getQueryById(prisma, salesBCtx, query.id);
    expect(queryAfterProp.status).toBe("PROPOSAL_SENT");

    // 9. Negotiation preserves prior pricing & auto-advances query to NEGOTIATION
    const neg = await recordNegotiation(prisma, salesBCtx, query.id, {
      proposalId: propV1.id,
      revisedAmount: 32500,
      currency: "USD",
      scopeNotes: "Trimmed legacy CSV exporter from v1.",
      discussionSummary: "Client approved $32,500 budget across 2 milestones.",
      agreedTerms: "50% deposit, 50% UAT sign-off",
    });
    expect(neg.previousAmount).toBe("35000");
    expect(neg.revisedAmount).toBe("32500");

    const negotiations = await listNegotiationsForQuery(prisma, salesBCtx, query.id);
    expect(negotiations).toHaveLength(1);

    // 10. Create Proposal v2 reflecting negotiated price, transition statuses cleanly, and convert to CONFIRMED Deal
    const declinedV1 = await updateProposal(prisma, salesBCtx, propV1.id, { status: "DECLINED" });
    expect(declinedV1.status).toBe("DECLINED");

    const propV2 = await createProposal(prisma, salesBCtx, {
      queryId: query.id,
      scopeSummary: "Agreed $32.5k revised delivery scope",
      currency: "USD",
      sendImmediately: true,
      items: [{ serviceId: serviceA.id, scopeDescription: "Revised Web + API Package", amount: 32500 }],
    });
    expect(propV2.versionNumber).toBe(2);

    const underReviewV2 = await updateProposal(prisma, salesBCtx, propV2.id, {
      status: "UNDER_REVIEW",
    });
    expect(underReviewV2.status).toBe("UNDER_REVIEW");

    const acceptedV2 = await updateProposal(prisma, salesBCtx, propV2.id, {
      status: "ACCEPTED",
    });
    expect(acceptedV2.status).toBe("ACCEPTED");
    expect(acceptedV2.scopeSummary).toBe("Agreed $32.5k revised delivery scope");

    const deal = await convertQueryToDeal(prisma, salesBCtx, {
      queryId: query.id,
      outcome: "CONFIRMED",
      acceptedProposalId: propV2.id,
      confirmedBudget: 32500,
      currency: "USD",
      notes: "Signed SOW received",
    });
    expect(deal.status).toBe("CONFIRMED");
    expect(deal.confirmedBudget).toBe("32500");

    // Query became WON & Client became ACTIVE; metadata tracks profile job counts
    const wonQuery = await getQueryById(prisma, smCtx, query.id);
    expect(wonQuery.status).toBe("WON");
    const updatedClient = await getClientById(prisma, smCtx, client.id);
    expect(updatedClient.status).toBe("ACTIVE");
    const postDealMeta = await getQueryMetadata(prisma, smCtx);
    const trackedProfile = postDealMeta.sourceProfiles.find(
      (p) => p.profileName === profileLabel,
    );
    expect(trackedProfile).toBeDefined();
    expect(trackedProfile?.queriesCount).toBe(1);
    expect(trackedProfile?.confirmedDealsCount).toBe(1);

    // Even after WON/Deal conversion, sales can safely re-tag Fiverr/Upwork profile attribution without touching commercials
    const retagged = await updateQuerySourceProfile(prisma, smCtx, query.id, {
      sourceProfileName: `${profileLabel} Pro`,
    });
    expect(retagged.sourceProfileName).toBe(`${profileLabel} Pro`);

    // Duplicate conversion prevented cleanly, and creating proposals after a Deal exists is blocked
    await expect(
      convertQueryToDeal(prisma, smCtx, {
        queryId: query.id,
        outcome: "CONFIRMED",
        acceptedProposalId: propV2.id,
        confirmedBudget: 32500,
      }),
    ).rejects.toThrow(ConflictError);

    await expect(
      createProposal(prisma, smCtx, {
        queryId: query.id,
        currency: "USD",
        items: [{ serviceId: serviceA.id, scopeDescription: "Post-deal extra", amount: 1000 }],
      }),
    ).rejects.toThrow(ConflictError);

    // 10b. Query marked WON manually before Deal conversion can still draft a Proposal & convert to Deal
    const preWonQuery = await createQuery(prisma, smCtx, {
      clientId: client.id,
      leadSourceId: leadSource.id,
      subject: "Pre-Won Manual Pipeline Query",
      requirements: "Marked WON verbally before formalizing commercial proposal.",
      estimatedBudget: 4500,
      currency: "USD",
      serviceIds: [serviceA.id],
    });
    createdQueryIds.push(preWonQuery.id);
    await transitionQueryStatus(prisma, smCtx, preWonQuery.id, {
      status: "QUALIFIED",
      reason: "Qualified call",
    });
    await transitionQueryStatus(prisma, smCtx, preWonQuery.id, {
      status: "PROPOSAL_SENT",
      reason: "Verbal estimate sent",
    });
    await transitionQueryStatus(prisma, smCtx, preWonQuery.id, {
      status: "WON",
      reason: "Client verbally accepted",
    });

    const preWonProp = await createProposal(prisma, smCtx, {
      queryId: preWonQuery.id,
      currency: "USD",
      sendImmediately: true,
      items: [{ serviceId: serviceA.id, scopeDescription: "Formalized SOW scope", amount: 4500 }],
    });
    expect(preWonProp.versionNumber).toBe(1);
    const preWonDeal = await convertQueryToDeal(prisma, smCtx, {
      queryId: preWonQuery.id,
      outcome: "CONFIRMED",
      acceptedProposalId: preWonProp.id,
      confirmedBudget: 4500,
      currency: "USD",
    });
    expect(preWonDeal.status).toBe("CONFIRMED");

    // 11. Separate LOST deal conversion preserves lossReason
    const lostQuery = await createQuery(prisma, smCtx, {
      clientId: client.id,
      leadSourceId: leadSource.id,
      subject: "Small Companion Portal",
      requirements: "Quick marketing companion microsite.",
      estimatedBudget: 5000,
      currency: "USD",
      serviceIds: [serviceA.id],
    });
    createdQueryIds.push(lostQuery.id);

    const lostDeal = await convertQueryToDeal(prisma, smCtx, {
      queryId: lostQuery.id,
      outcome: "LOST",
      lossReason: "Client postponed budget to Q4.",
    });
    expect(lostDeal.status).toBe("LOST");
    const reloadedDeal = await getDealById(prisma, smCtx, lostDeal.id);
    expect(reloadedDeal.lossReason).toContain("postponed budget");

    // Verify all expected CRM audit events exist
    const audits = await prisma.auditLog.findMany({
      where: {
        entityId: { in: [client.id, query.id, deal.id, lostDeal.id, propV2.id, neg.id] },
      },
      select: { action: true },
    });
    const actions = new Set(audits.map((a) => a.action));
    expect(actions.has("CLIENT_CREATED")).toBe(true);
    expect(actions.has("QUERY_CREATED")).toBe(true);
    expect(actions.has("QUERY_ASSIGNED")).toBe(true);
    expect(actions.has("QUERY_STATUS_CHANGED")).toBe(true);
    expect(actions.has("PROPOSAL_CREATED")).toBe(true);
    expect(actions.has("NEGOTIATION_RECORDED")).toBe(true);
    expect(actions.has("DEAL_CONFIRMED")).toBe(true);
    expect(actions.has("DEAL_LOST")).toBe(true);
  });
});
