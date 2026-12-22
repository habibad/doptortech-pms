import type {
  ClientType,
  DealStatus,
  DeliverableReviewType,
  DeliverableStatus,
  MilestoneStatus,
  PriorityLevel,
  ProjectAssignmentRole,
  ProjectStatus,
  ProjectUpdateType,
  RoleCode,
  ScopeChangeStatus,
  UpdateVisibility,
} from "@/generated/prisma/enums";

export const PROJECT_STATUS_LABELS: Record<ProjectStatus, string> = {
  DRAFT: "Draft",
  LAUNCHED: "Launched",
  ASSIGNED: "Assigned",
  IN_PROGRESS: "In Progress",
  ON_HOLD: "On Hold",
  INTERNAL_REVIEW: "Internal Review",
  CLIENT_REVIEW: "Client Review",
  REVISION_REQUIRED: "Revision Required",
  DELIVERED: "Delivered",
  CANCELLED: "Cancelled",
};

export const PRIORITY_LABELS: Record<PriorityLevel, string> = {
  LOW: "Low",
  MEDIUM: "Medium",
  HIGH: "High",
  URGENT: "Urgent",
};

export const PROJECT_ASSIGNMENT_ROLE_LABELS: Record<ProjectAssignmentRole, string> = {
  PROJECT_MANAGER: "Project Manager",
  SALES_MANAGER: "Sales Manager",
  PRIMARY_DEVELOPER: "Primary Developer",
  SECONDARY_DEVELOPER: "Secondary Developer",
  ADDITIONAL_DEVELOPER: "Additional Developer",
  SALES_MEMBER: "Sales Member",
};

export const MILESTONE_STATUS_LABELS: Record<MilestoneStatus, string> = {
  PLANNED: "Planned",
  IN_PROGRESS: "In Progress",
  SUBMITTED: "Submitted",
  APPROVED: "Approved",
  DELAYED: "Delayed",
};

export const DELIVERABLE_STATUS_LABELS: Record<DeliverableStatus, string> = {
  SUBMITTED: "Submitted",
  UNDER_REVIEW: "Under Review",
  REVISION_REQUIRED: "Revision Required",
  APPROVED: "Approved",
};

export const SCOPE_CHANGE_STATUS_LABELS: Record<ScopeChangeStatus, string> = {
  PENDING_REVIEW: "Pending Review",
  APPROVED: "Approved",
  REJECTED: "Rejected",
};

export interface AssignableEmployeeOptionDto {
  employeeId: string;
  userId: string;
  name: string;
  email: string;
  designation: string;
  departmentName: string;
  roles: RoleCode[];
}

export interface LaunchQueueDealDto {
  id: string;
  dealCode: string;
  confirmedBudget: string;
  currency: string;
  confirmedAt: string;
  notes: string | null;
  client: {
    id: string;
    companyName: string;
    country: string;
    clientType: ClientType;
  };
  query: {
    id: string;
    queryCode: string;
    subject: string;
    requirements: string;
    leadSourceName: string;
  };
  acceptedProposal: {
    id: string;
    proposalCode: string;
    versionNumber: number;
    scopeSummary: string | null;
  } | null;
  services: Array<{
    id: string;
    serviceId: string;
    serviceName: string;
    agreedScope: string;
    agreedAmount: string;
  }>;
}

export interface ProjectLaunchMetadataDto {
  confirmedDeals: LaunchQueueDealDto[];
  projectManagers: AssignableEmployeeOptionDto[];
  salesManagers: AssignableEmployeeOptionDto[];
  services: Array<{ id: string; name: string }>;
}

export interface ProjectAssignmentDto {
  id: string;
  assignmentRole: ProjectAssignmentRole;
  assignedAt: string;
  endedAt: string | null;
  assignmentReason: string | null;
  employee: {
    id: string;
    userId: string;
    name: string;
    email: string;
    designation: string;
    departmentName?: string;
  };
  assignedByName?: string;
}

export interface ProjectSummaryDto {
  id: string;
  projectCode: string;
  title: string;
  description: string;
  priority: PriorityLevel;
  status: ProjectStatus;
  budget: string;
  currency: string;
  progressPercent: string;
  launchDate: string;
  deadline: string;
  verifiedSalesBriefId: string | null;
  verifiedBriefVersion: number | null;
  salesBriefVerifiedAt: string | null;
  clientApprovedAt: string | null;
  clientApprovalStatus: string | null;
  deliveryConfirmedAt: string | null;
  deliveredAt: string | null;
  createdAt: string;
  updatedAt: string;
  client: {
    id: string;
    companyName: string;
    country: string;
    clientType: ClientType;
  };
  deal: {
    id: string;
    dealCode: string;
    status: DealStatus;
    queryId: string;
  };
  leadSourceName?: string | null;
  sourceProfileName?: string | null;
  services: Array<{
    id: string;
    serviceId: string;
    serviceName: string;
    scopeSummary: string | null;
  }>;
  assignments: ProjectAssignmentDto[];
  counts: {
    milestones: number;
    tasks: number;
    deliverables: number;
    salesBriefs: number;
  };
}

export interface ProjectSalesBriefDto {
  id: string;
  versionNumber: number;
  clientRequirements: string;
  agreedScope: string;
  expectedDeliverables: string | null;
  agreedBudget: string;
  clientCommitments: string;
  previousDiscussions: string | null;
  importantDeadlines: string | null;
  referenceLinks: string | null;
  importantNotes: string | null;
  createdAt: string;
  createdByName: string;
  createdByEmail: string;
  isCurrentVerified: boolean;
}

export interface ProjectScopeChangeDto {
  id: string;
  status: ScopeChangeStatus;
  changeSource: string;
  changeReason: string;
  impactSummary: string | null;
  reviewNotes: string | null;
  taskWeightAdjustments: Array<{ taskId: string; newWeight: number }> | null;
  requestedAt: string;
  reviewedAt: string | null;
  requestedByName: string;
  reviewedByName: string | null;
  items: Array<{
    id: string;
    changeType: string;
    oldValue: string;
    proposedValue: string;
  }>;
}

export interface ProjectUpdateCommentDto {
  id: string;
  updateId: string;
  authorId: string;
  authorName: string;
  authorDesignation: string;
  content: string;
  createdAt: string;
}

export interface ProjectUpdateDto {
  id: string;
  projectId: string;
  projectCode?: string;
  projectTitle?: string;
  taskId: string | null;
  taskCode: string | null;
  taskTitle: string | null;
  updateType: ProjectUpdateType;
  visibility: UpdateVisibility;
  title: string;
  content: string;
  updateStatus: string | null;
  hasBlocker: boolean;
  nextFollowUpAt: string | null;
  structuredData: Record<string, unknown> | null;
  createdAt: string;
  authorId: string;
  authorName: string;
  authorDesignation: string;
  comments?: ProjectUpdateCommentDto[];
}

export interface ProjectActivityDto {
  id: string;
  projectId: string;
  projectCode?: string;
  projectTitle?: string;
  eventType: string;
  entityType: string;
  entityId: string;
  description: string;
  createdAt: string;
  actorName: string;
  actorDesignation: string;
}

export interface HighPriorityAckDto {
  id: string;
  employeeId: string;
  employeeName: string;
  designation: string;
  assignmentRole: ProjectAssignmentRole | null;
  acknowledged: boolean;
  acknowledgedAt: string | null;
  note: string | null;
}

export interface ProjectHighPriorityCaseDto {
  id: string;
  projectId: string;
  status: "ACTIVE" | "RESOLVED";
  reason: string;
  previousPriority: PriorityLevel;
  escalatedPriority: PriorityLevel;
  escalatedAt: string;
  escalatedById: string;
  escalatedByName: string;
  daysElapsed: number;
  lastReminderDaySent: number;
  lastReminderSentAt: string | null;
  resolvedAt: string | null;
  resolvedById: string | null;
  resolvedByName: string | null;
  solvedByDeveloperId: string | null;
  solvedByDeveloperName: string | null;
  solvedByDeveloperDesignation: string | null;
  resolutionSummary: string | null;
  developerAcknowledgements: HighPriorityAckDto[];
  acknowledgedCount: number;
  requiredDeveloperCount: number;
}

export interface ProjectDetailDto extends ProjectSummaryDto {
  clientApprovalReference: string | null;
  clientApprovalNotes: string | null;
  deliveryConfirmationNotes: string | null;
  launchedByName: string;
  salesBriefVerifiedByName: string | null;
  clientApprovedBy: {
    id: string;
    name: string;
    email: string;
    designation: string | null;
  } | null;
  deliveryConfirmedByName: string | null;
  clientContacts: Array<{
    id: string;
    name: string;
    email: string;
    designation: string | null;
    isPrimary: boolean;
  }>;
  dealDetail: {
    id: string;
    dealCode: string;
    confirmedBudget: string;
    currency: string;
    confirmedAt: string;
    queryId: string;
    queryCode: string;
    querySubject: string;
    acceptedProposalCode: string | null;
    acceptedProposalVersion: number | null;
  };
  salesBriefs: ProjectSalesBriefDto[];
  milestones: Array<{
    id: string;
    title: string;
    description: string | null;
    startDate: string;
    deadline: string;
    status: MilestoneStatus;
    displayOrder: number;
    tasksCount: number;
  }>;
  tasks: Array<{
    id: string;
    taskCode: string;
    title: string;
    milestoneId: string | null;
    milestoneTitle: string | null;
    parentTaskId: string | null;
    priority: PriorityLevel;
    weight: string;
    progressPercent: string;
    previousProgressPercent: string | null;
    blockerReason: string | null;
    deadline: string;
    statusCode: string;
    statusName: string;
    assignees: Array<{
      id: string;
      employeeId: string;
      name: string;
      designation: string;
      contributionShare: string;
    }>;
  }>;
  deliverables: Array<{
    id: string;
    deliverableCode: string;
    taskId: string;
    taskCode: string;
    taskTitle: string;
    deliverableType: string;
    title: string;
    description: string;
    referenceUrl: string | null;
    status: DeliverableStatus;
    versionNumber: number;
    submittedAt: string;
    approvedAt: string | null;
    submittedById: string;
    submittedByName: string;
    reviews: Array<{
      id: string;
      reviewType: DeliverableReviewType;
      decision: DeliverableStatus;
      feedback: string;
      reviewedAt: string;
      reviewerName: string;
    }>;
  }>;
  scopeChanges: ProjectScopeChangeDto[];
  scopeVersions: Array<{
    id: string;
    versionNumber: number;
    effectiveAt: string;
    approvedByName: string;
    items: Array<{
      id: string;
      itemTitle: string;
      itemDescription: string;
      acceptanceCriteria: string | null;
    }>;
  }>;
  updates: ProjectUpdateDto[];
  activities: ProjectActivityDto[];
  activeHighPriority: ProjectHighPriorityCaseDto | null;
  highPriorityCases: ProjectHighPriorityCaseDto[];
  candidates: {
    projectManagers: AssignableEmployeeOptionDto[];
    salesManagers: AssignableEmployeeOptionDto[];
    salesMembers: AssignableEmployeeOptionDto[];
    developers: AssignableEmployeeOptionDto[];
  };
}
