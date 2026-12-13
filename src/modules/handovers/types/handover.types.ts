import type {
  CommunicationChannel,
  CommunicationDirection,
  HandoverStatus,
  ProjectStatus,
  RoleCode,
} from "@/generated/prisma/enums";

export const HANDOVER_STATUS_LABELS: Record<HandoverStatus, string> = {
  DRAFT: "Draft",
  SUBMITTED: "Submitted",
  ACKNOWLEDGED: "Acknowledged",
  REJECTED: "Rejected",
  CANCELLED: "Cancelled",
};

export interface HandoverLinkRefDto {
  id: string;
  handoverCode: string;
  status: HandoverStatus;
  handoverAt: string;
}

export interface HandoverDto {
  id: string;
  handoverCode: string;
  status: HandoverStatus;
  handoverTitle: string | null;
  projectId: string;
  projectCode: string;
  projectTitle: string;
  projectStatus: ProjectStatus;
  clientId: string;
  clientName: string;
  outgoingEmployee: {
    id: string;
    userId: string;
    name: string;
    email: string;
    designation: string;
  };
  incomingEmployee: {
    id: string;
    userId: string;
    name: string;
    email: string;
    designation: string;
  };
  acknowledgedBy: {
    id: string;
    name: string;
    designation: string;
  } | null;
  relatedInteraction: {
    id: string;
    channel: CommunicationChannel;
    direction: CommunicationDirection;
    subject: string;
    occurredAt: string;
    nextFollowUpAt: string | null;
  } | null;
  supersedesHandover: HandoverLinkRefDto | null;
  revisedByHandover: HandoverLinkRefDto | null;
  lastCommunication: string;
  conversationStatus: string;
  latestRequirements: string;
  pendingActions: string;
  unresolvedIssues: string | null;
  importantNotes: string | null;
  referenceLinks: string | null;
  nextFollowUpAt: string | null;
  handoverAt: string;
  submittedAt: string | null;
  acknowledgedAt: string | null;
  acknowledgementNote: string | null;
  rejectedAt: string | null;
  rejectionReason: string | null;
  cancelledAt: string | null;
  cancellationReason: string | null;
  updatedAt: string;
  emailDispatchStatus?: {
    attempted: boolean;
    configured: boolean;
    delivered: boolean;
    message: string;
  };
}

export interface HandoverMetadataDto {
  projects: Array<{
    id: string;
    projectCode: string;
    title: string;
    status: ProjectStatus;
    clientId: string;
    clientName: string;
    recentInteractions: Array<{
      id: string;
      channel: CommunicationChannel;
      direction: CommunicationDirection;
      subject: string;
      occurredAt: string;
    }>;
  }>;
  salesCandidates: Array<{
    employeeId: string;
    userId: string;
    name: string;
    email: string;
    designation: string;
    departmentName: string;
    roles: RoleCode[];
  }>;
}
