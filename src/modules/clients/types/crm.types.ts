import type {
  ClientStatus,
  ClientType,
  CommunicationChannel,
  CommunicationDirection,
  DealStatus,
  ProposalStatus,
  QueryAssignmentStatus,
  QueryStatus,
} from "@/generated/prisma/enums";

export interface ClientContactDto {
  id: string;
  clientId: string;
  name: string;
  email: string;
  phone: string | null;
  designation: string | null;
  isPrimary: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ClientSummaryDto {
  id: string;
  companyName: string;
  clientType: ClientType;
  country: string;
  industry: string | null;
  website: string | null;
  notes: string | null;
  status: ClientStatus;
  createdAt: string;
  updatedAt: string;
  contacts: ClientContactDto[];
  queriesCount: number;
  projectsCount: number;
  interactionsCount: number;
}

export interface ClientDetailDto extends ClientSummaryDto {
  queries: Array<{
    id: string;
    queryCode: string;
    subject: string;
    status: QueryStatus;
    estimatedBudget: string;
    currency: string;
    receivedAt: string;
    leadSourceName: string;
  }>;
  projects: Array<{
    id: string;
    projectCode: string;
    title: string;
    status: string;
    budget: string;
    currency: string;
    launchDate: string;
    deadline: string;
  }>;
  recentInteractions: Array<{
    id: string;
    channel: CommunicationChannel;
    direction: CommunicationDirection;
    subject: string;
    summary: string;
    occurredAt: string;
    nextFollowUpAt: string | null;
    contactName: string | null;
    handledByName: string;
  }>;
}

export interface QuerySummaryDto {
  id: string;
  queryCode: string;
  subject: string;
  requirements: string;
  estimatedBudget: string;
  currency: string;
  status: QueryStatus;
  receivedAt: string;
  qualifiedAt: string | null;
  nextFollowUpAt: string | null;
  createdAt: string;
  updatedAt: string;
  client: {
    id: string;
    companyName: string;
    country: string;
    clientType: ClientType;
    industry: string | null;
    notes: string | null;
    status: ClientStatus;
  };
  clientContact: {
    id: string;
    name: string;
    email: string;
    phone: string | null;
    designation: string | null;
  } | null;
  leadSource: {
    id: string;
    name: string;
  };
  sourceProfileName: string | null;
  services: Array<{
    id: string;
    name: string;
  }>;
  activeAssignment: {
    id: string;
    assignedAt: string;
    employeeId: string;
    name: string;
    email: string;
    designation: string;
  } | null;
  deal: {
    id: string;
    dealCode: string;
    status: DealStatus;
    confirmedBudget: string;
    currency: string;
    confirmedAt: string;
  } | null;
  proposalsCount: number;
  activitiesCount: number;
  negotiationsCount: number;
}

export interface QueryActivityDto {
  id: string;
  activityType: string;
  description: string;
  activityAt: string;
  employeeName: string;
  employeeEmail: string;
  employeeDesignation: string;
}

export interface QueryAssignmentHistoryDto {
  id: string;
  assignedAt: string;
  endedAt: string | null;
  assignmentStatus: QueryAssignmentStatus;
  employeeId: string;
  employeeName: string;
  employeeEmail: string;
  employeeDesignation: string;
  assignedByName: string;
}

export interface QueryNegotiationDto {
  id: string;
  queryId: string;
  proposalId: string | null;
  proposalCode: string | null;
  proposalVersion: number | null;
  previousAmount: string | null;
  revisedAmount: string | null;
  currency: string;
  scopeNotes: string | null;
  discussionSummary: string;
  agreedTerms: string | null;
  negotiatedAt: string;
  recordedByName: string;
  recordedByEmail: string;
}

export interface QueryDetailDto extends QuerySummaryDto {
  clientContacts: Array<{
    id: string;
    name: string;
    email: string;
    phone: string | null;
    designation: string | null;
    isPrimary: boolean;
  }>;
  activities: QueryActivityDto[];
  assignmentHistory: QueryAssignmentHistoryDto[];
  proposals: Array<{
    id: string;
    proposalCode: string;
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
    createdByName: string;
    items: Array<{
      id: string;
      serviceId: string;
      serviceName: string;
      scopeDescription: string;
      amount: string;
    }>;
  }>;
  negotiations: QueryNegotiationDto[];
  clientInteractions: Array<{
    id: string;
    channel: CommunicationChannel;
    direction: CommunicationDirection;
    subject: string;
    summary: string;
    occurredAt: string;
    nextFollowUpAt: string | null;
    contactName: string | null;
    handledByName: string;
  }>;
}

export interface QuerySourceProfileStatDto {
  leadSourceId: string;
  leadSourceName: string;
  profileName: string;
  queriesCount: number;
  confirmedDealsCount: number;
  projectsCount: number;
}

export interface QueryMetadataDto {
  leadSources: Array<{ id: string; name: string }>;
  sourceProfiles: QuerySourceProfileStatDto[];
  services: Array<{ id: string; name: string; description: string | null }>;
  clients: Array<{
    id: string;
    companyName: string;
    country: string;
    status: ClientStatus;
    contacts: Array<{
      id: string;
      name: string;
      email: string;
      isPrimary: boolean;
    }>;
  }>;
  salesEmployees: Array<{
    employeeId: string;
    userId: string;
    name: string;
    email: string;
    designation: string;
    roles: string[];
  }>;
}
