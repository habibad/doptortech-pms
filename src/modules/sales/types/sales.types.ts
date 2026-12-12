import type {
  CommunicationChannel,
  CommunicationDirection,
  DealStatus,
  ProposalStatus,
  QueryStatus,
} from "@/generated/prisma/enums";

export interface ProposalItemDto {
  id: string;
  serviceId: string;
  serviceName: string;
  scopeDescription: string;
  amount: string;
}

export interface ProposalSummaryDto {
  id: string;
  proposalCode: string;
  queryId: string;
  queryCode: string;
  querySubject: string;
  queryStatus: QueryStatus;
  clientId: string;
  clientName: string;
  versionNumber: number;
  scopeSummary: string | null;
  totalAmount: string;
  currency: string;
  status: ProposalStatus;
  validUntil: string | null;
  notes: string | null;
  sentAt: string | null;
  acceptedAt: string | null;
  createdAt: string;
  updatedAt: string;
  createdByName: string;
  createdByEmail: string;
  items: ProposalItemDto[];
  deal: {
    id: string;
    dealCode: string;
    status: DealStatus;
  } | null;
}

export interface DealServiceDto {
  id: string;
  serviceId: string;
  serviceName: string;
  agreedScope: string;
  agreedAmount: string;
}

export interface DealSummaryDto {
  id: string;
  dealCode: string;
  queryId: string;
  queryCode: string;
  querySubject: string;
  clientId: string;
  clientName: string;
  clientCountry: string;
  leadSourceName: string;
  assignedSalesName: string | null;
  acceptedProposal: {
    id: string;
    proposalCode: string;
    versionNumber: number;
    totalAmount: string;
    currency: string;
    scopeSummary: string | null;
  } | null;
  confirmedBudget: string;
  currency: string;
  status: DealStatus;
  notes: string | null;
  lossReason: string | null;
  confirmedAt: string;
  lostAt: string | null;
  createdAt: string;
  updatedAt: string;
  services: DealServiceDto[];
  launchedProject: {
    id: string;
    projectCode: string;
    title: string;
    status: string;
  } | null;
}

export interface SalesActivityDto {
  id: string;
  queryId: string | null;
  queryCode: string | null;
  querySubject: string | null;
  projectId: string | null;
  projectCode: string | null;
  clientId: string;
  clientName: string;
  clientContactId: string | null;
  contactName: string | null;
  handledById: string;
  handledByName: string;
  handledByDesignation: string;
  channel: CommunicationChannel;
  direction: CommunicationDirection;
  subject: string;
  summary: string;
  occurredAt: string;
  nextFollowUpAt: string | null;
  createdAt: string;
}
