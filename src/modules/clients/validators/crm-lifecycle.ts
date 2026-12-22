import type {
  ClientStatus,
  ClientType,
  DealStatus,
  ProposalStatus,
  QueryStatus,
} from "@/generated/prisma/enums";

export const ALL_QUERY_STATUSES: readonly QueryStatus[] = [
  "NEW",
  "ASSIGNED",
  "CONTACTED",
  "QUALIFIED",
  "UNQUALIFIED",
  "PROPOSAL_SENT",
  "NEGOTIATION",
  "WON",
  "LOST",
] as const;

export const QUERY_STATUS_LABELS: Record<QueryStatus, string> = {
  NEW: "New",
  ASSIGNED: "Assigned",
  CONTACTED: "Contacted",
  QUALIFIED: "Qualified",
  UNQUALIFIED: "Unqualified",
  PROPOSAL_SENT: "Proposal Sent",
  NEGOTIATION: "Negotiation",
  WON: "Won",
  LOST: "Lost",
};

export const CLIENT_STATUS_LABELS: Record<ClientStatus, string> = {
  ACTIVE: "Active",
  PROSPECT: "Prospect",
  INACTIVE: "Inactive",
};

export const CLIENT_TYPE_LABELS: Record<ClientType, string> = {
  ENTERPRISE: "Enterprise",
  STARTUP: "Startup",
  SMB: "SMB",
  AGENCY_PARTNER: "Agency Partner",
};

export const PROPOSAL_STATUS_LABELS: Record<ProposalStatus, string> = {
  DRAFT: "Draft",
  SENT: "Sent",
  UNDER_REVIEW: "Under Review",
  ACCEPTED: "Accepted",
  DECLINED: "Declined",
};

export const DEAL_STATUS_LABELS: Record<DealStatus, string> = {
  CONFIRMED: "Confirmed",
  LAUNCHED: "Launched",
  PENDING_SCOPE: "Pending Scope",
  CANCELLED: "Cancelled",
  LOST: "Lost",
};

/**
 * Validated server-side Query lifecycle transition table.
 * Prevents arbitrary backward or terminal bypasses through frontend inputs.
 */
export const QUERY_STATUS_TRANSITIONS: Record<QueryStatus, readonly QueryStatus[]> = {
  NEW: ["ASSIGNED", "CONTACTED", "QUALIFIED", "UNQUALIFIED", "LOST"],
  ASSIGNED: ["CONTACTED", "QUALIFIED", "UNQUALIFIED", "PROPOSAL_SENT", "LOST"],
  CONTACTED: ["QUALIFIED", "UNQUALIFIED", "PROPOSAL_SENT", "LOST"],
  QUALIFIED: ["PROPOSAL_SENT", "NEGOTIATION", "UNQUALIFIED", "LOST"],
  UNQUALIFIED: ["CONTACTED", "QUALIFIED", "LOST"],
  PROPOSAL_SENT: ["NEGOTIATION", "WON", "LOST"],
  NEGOTIATION: ["PROPOSAL_SENT", "WON", "LOST"],
  WON: [],
  LOST: [],
};

export function getAllowedNextQueryStatuses(
  fromStatus: QueryStatus,
  options: { allowReopenFromLost?: boolean } = {},
): QueryStatus[] {
  if (fromStatus === "LOST" && options.allowReopenFromLost) {
    return ["CONTACTED"];
  }
  return [...QUERY_STATUS_TRANSITIONS[fromStatus]];
}

export function isValidQueryStatusTransition(
  fromStatus: QueryStatus,
  toStatus: QueryStatus,
  options: { allowReopenFromLost?: boolean } = {},
): boolean {
  if (fromStatus === toStatus) {
    return false;
  }
  return getAllowedNextQueryStatuses(fromStatus, options).includes(toStatus);
}

/**
 * Validated server-side Proposal status transitions.
 */
export const PROPOSAL_STATUS_TRANSITIONS: Record<ProposalStatus, readonly ProposalStatus[]> = {
  DRAFT: ["SENT", "DECLINED"],
  SENT: ["UNDER_REVIEW", "ACCEPTED", "DECLINED"],
  UNDER_REVIEW: ["ACCEPTED", "DECLINED"],
  ACCEPTED: [],
  DECLINED: [],
};

export function isValidProposalStatusTransition(
  fromStatus: ProposalStatus,
  toStatus: ProposalStatus,
): boolean {
  if (fromStatus === toStatus) return false;
  return PROPOSAL_STATUS_TRANSITIONS[fromStatus].includes(toStatus);
}

const PROFILE_TRACKED_SOURCES = new Set(["fiverr", "upwork"]);

/**
 * Lead sources (Fiverr, Upwork) where a specific marketplace profile name is tracked per query.
 */
export function isProfileTrackedLeadSource(leadSourceName?: string | null): boolean {
  if (!leadSourceName) return false;
  return PROFILE_TRACKED_SOURCES.has(leadSourceName.trim().toLowerCase());
}
