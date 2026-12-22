import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  ALL_QUERY_STATUSES,
  createClientSchema,
  createQuerySchema,
  getAllowedNextQueryStatuses,
  isProfileTrackedLeadSource,
  isValidProposalStatusTransition,
  isValidQueryStatusTransition,
} from "@/modules/clients";
import {
  convertQueryToDealSchema,
  createProposalSchema,
  recordNegotiationSchema,
  updateProposalSchema,
} from "@/modules/sales";

describe("CRM & Sales Lifecycle and Zod Validators", () => {
  it("enforces deterministic query status lifecycle transitions across all 9 statuses", () => {
    expect(ALL_QUERY_STATUSES).toHaveLength(9);

    expect(isValidQueryStatusTransition("NEW", "ASSIGNED")).toBe(true);
    expect(isValidQueryStatusTransition("NEW", "QUALIFIED")).toBe(true);
    expect(isValidQueryStatusTransition("NEW", "WON")).toBe(false);
    expect(isValidQueryStatusTransition("ASSIGNED", "WON")).toBe(false);
    expect(isValidQueryStatusTransition("UNQUALIFIED", "QUALIFIED")).toBe(true);
    expect(isValidQueryStatusTransition("PROPOSAL_SENT", "NEGOTIATION")).toBe(true);
    expect(isValidQueryStatusTransition("NEGOTIATION", "WON")).toBe(true);
    expect(isValidQueryStatusTransition("WON", "LOST")).toBe(false);
    expect(isValidQueryStatusTransition("LOST", "CONTACTED")).toBe(false);
    expect(
      isValidQueryStatusTransition("LOST", "CONTACTED", { allowReopenFromLost: true }),
    ).toBe(true);

    expect(getAllowedNextQueryStatuses("WON")).toEqual([]);
    expect(isProfileTrackedLeadSource("Fiverr")).toBe(true);
    expect(isProfileTrackedLeadSource("upwork")).toBe(true);
    expect(isProfileTrackedLeadSource("LinkedIn")).toBe(false);
    expect(isProfileTrackedLeadSource(null)).toBe(false);
  });

  it("enforces deterministic proposal status transitions", () => {
    expect(isValidProposalStatusTransition("DRAFT", "SENT")).toBe(true);
    expect(isValidProposalStatusTransition("DRAFT", "ACCEPTED")).toBe(false);
    expect(isValidProposalStatusTransition("SENT", "UNDER_REVIEW")).toBe(true);
    expect(isValidProposalStatusTransition("UNDER_REVIEW", "ACCEPTED")).toBe(true);
    expect(isValidProposalStatusTransition("ACCEPTED", "DECLINED")).toBe(false);
    expect(isValidProposalStatusTransition("DECLINED", "ACCEPTED")).toBe(false);
  });

  it("validates client, query, proposal, negotiation, and deal schemas cleanly", () => {
    const clientParsed = createClientSchema.safeParse({
      companyName: "NovaTech Global",
      country: "United States",
      clientType: "ENTERPRISE",
      status: "PROSPECT",
    });
    expect(clientParsed.success).toBe(true);

    const invalidQuery = createQuerySchema.safeParse({
      clientId: randomUUID(),
      leadSourceId: randomUUID(),
      subject: "ab",
      requirements: "x",
      estimatedBudget: -50,
      serviceIds: [],
    });
    expect(invalidQuery.success).toBe(false);

    const validProposal = createProposalSchema.safeParse({
      queryId: randomUUID(),
      currency: "usd",
      items: [
        {
          serviceId: randomUUID(),
          scopeDescription: "Core SaaS web platform",
          amount: 12000,
        },
      ],
    });
    expect(validProposal.success).toBe(true);
    if (validProposal.success) {
      expect(validProposal.data.currency).toBe("USD");
    }

    const statusOnlyProposalPatch = updateProposalSchema.parse({ status: "ACCEPTED" });
    expect(statusOnlyProposalPatch).toEqual({ status: "ACCEPTED" });
    expect(statusOnlyProposalPatch.scopeSummary).toBeUndefined();
    expect(statusOnlyProposalPatch.currency).toBeUndefined();
    expect(statusOnlyProposalPatch.validUntil).toBeUndefined();
    expect(statusOnlyProposalPatch.notes).toBeUndefined();
    expect(statusOnlyProposalPatch.items).toBeUndefined();

    const negParsed = recordNegotiationSchema.safeParse({
      discussionSummary: "Client requested milestone adjustment",
      previousAmount: 12000,
      revisedAmount: 11500,
      currency: "USD",
    });
    expect(negParsed.success).toBe(true);

    // CONFIRMED deal requires acceptedProposalId; LOST deal requires lossReason
    expect(
      convertQueryToDealSchema.safeParse({
        queryId: randomUUID(),
        outcome: "CONFIRMED",
      }).success,
    ).toBe(false);

    expect(
      convertQueryToDealSchema.safeParse({
        queryId: randomUUID(),
        outcome: "LOST",
      }).success,
    ).toBe(false);

    expect(
      convertQueryToDealSchema.safeParse({
        queryId: randomUUID(),
        outcome: "CONFIRMED",
        acceptedProposalId: randomUUID(),
        confirmedBudget: 11500,
      }).success,
    ).toBe(true);
  });
});
