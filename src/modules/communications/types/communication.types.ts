import type {
  CommunicationChannel,
  CommunicationDirection,
  HandoverStatus,
} from "@/generated/prisma/enums";

export interface ClientCommunicationDto {
  id: string;
  projectId: string | null;
  projectCode: string | null;
  projectTitle: string | null;
  queryId: string | null;
  queryCode: string | null;
  querySubject: string | null;
  clientId: string;
  clientName: string;
  clientContactId: string;
  contactName: string;
  contactEmail: string;
  handledById: string;
  handledByName: string;
  handledByDesignation: string;
  channel: CommunicationChannel;
  direction: CommunicationDirection;
  subject: string;
  summary: string;
  outcome: string | null;
  referenceUrl: string | null;
  isManuallyRecorded: boolean;
  occurredAt: string;
  nextFollowUpAt: string | null;
  followUpCompletedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export type ProjectTimelineEntryKind =
  | "CLIENT_FACING_MANUAL"
  | "INTERNAL_NOTE"
  | "CLIENT_FACING_SUMMARY"
  | "DEVELOPER_UPDATE"
  | "SHIFT_HANDOVER"
  | "PROJECT_EVENT";

export interface ProjectCommunicationTimelineItemDto {
  id: string;
  kind: ProjectTimelineEntryKind;
  isInternalOnly: boolean;
  isManuallyRecorded: boolean;
  title: string;
  body: string;
  channelOrType: string;
  directionLabel: "Inbound" | "Outbound" | "Internal";
  occurredAt: string;
  nextFollowUpAt: string | null;
  followUpCompletedAt: string | null;
  actorName: string;
  actorDesignation: string;
  contactName?: string | null;
  outcome?: string | null;
  referenceUrl?: string | null;
  handoverStatus?: HandoverStatus;
  relatedCode?: string | null;
  taskCode?: string | null;
  hasBlocker?: boolean;
}

export interface CommunicationMetadataDto {
  projects: Array<{
    id: string;
    projectCode: string;
    title: string;
    clientId: string;
    clientName: string;
    queryId: string | null;
    contacts: Array<{
      id: string;
      name: string;
      email: string;
      designation: string | null;
      isPrimary: boolean;
    }>;
  }>;
}
