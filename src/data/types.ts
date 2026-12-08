/**
 * Centralized TypeScript types for DoptorTech PMS frontend UI prototype.
 * Field names and entity relationships align with the agency ER & workflow diagrams.
 * All data in `src/data/*.data.ts` is static sample/demo data for UI preview.
 */

export type PreviewRole =
  | "ADMIN_CEO"
  | "PROJECT_ASSIGNER"
  | "PROJECT_MANAGER"
  | "SALES_MANAGER"
  | "SALES_MEMBER"
  | "DEVELOPER";

export type QueryStatus =
  | "New"
  | "Assigned"
  | "Contacted"
  | "Qualified"
  | "Proposal Sent"
  | "Negotiation"
  | "Won"
  | "Lost";

export type ProposalStatus = "Draft" | "Sent" | "Under Review" | "Accepted" | "Declined";
export type DealStatus = "Confirmed" | "Launched" | "Pending Scope" | "Cancelled";

export type ProjectStatus =
  | "Draft"
  | "Launched"
  | "Assigned"
  | "In Progress"
  | "On Hold"
  | "Internal Review"
  | "Client Review"
  | "Revision Required"
  | "Delivered"
  | "Cancelled";

export type PriorityLevel = "Low" | "Medium" | "High" | "Urgent";

export type TaskBoardStatus =
  | "To Do"
  | "In Progress"
  | "Submitted / Under Review"
  | "Revision Required"
  | "Approved / Completed"
  | "Blocked";

export type MilestoneStatus = "Planned" | "In Progress" | "Submitted" | "Approved" | "Delayed";

export type DeliverableReviewStatus =
  | "Submitted"
  | "Under Review"
  | "Revision Required"
  | "Approved";

export type CommunicationChannel = "Email" | "WhatsApp" | "Slack" | "Zoom" | "Phone" | "Upwork";

export type NotificationCategory =
  | "Project Assignment"
  | "Developer Assignment"
  | "Task Assignment"
  | "Task Deadline"
  | "Client Update"
  | "New Requirement"
  | "Handover"
  | "Deliverable Review"
  | "Project Status"
  | "Cancellation Approval";

export interface AgencyMember {
  id: string;
  name: string;
  email: string;
  designation: string;
  department: "Engineering" | "Sales & Growth" | "Project Delivery" | "Executive";
  previewRole: PreviewRole;
  assignedRoles: string[];
  employmentType: "Full-Time" | "Contract";
  joinedAt: string;
  accountStatus: "Active" | "Inactive";
  avatarColor: string;
  initials: string;
  bio: string;
  skills: string[];
}

export interface AgencyTeam {
  id: string;
  name: string;
  department: string;
  serviceFocus: string;
  description: string;
  memberIds: string[];
  projectIds: string[];
  recentActivity: string;
}

export interface ClientContact {
  id: string;
  name: string;
  email: string;
  phone: string;
  designation: string;
  isPrimary: boolean;
}

export interface ClientDocument {
  id: string;
  name: string;
  type: string;
  size: string;
  uploadedAt: string;
}

export interface AgencyClient {
  id: string;
  companyName: string;
  clientType: "Enterprise" | "Startup" | "SMB" | "Agency Partner";
  country: string;
  industry: string;
  status: "Active" | "Prospect" | "Inactive";
  createdAt: string;
  website: string;
  notes: string;
  contacts: ClientContact[];
  documents: ClientDocument[];
}

export interface QueryActivity {
  id: string;
  employeeId: string;
  activityType: "Call" | "Email" | "Discovery" | "Follow-up" | "Proposal" | "Status Change";
  description: string;
  activityAt: string;
}

export interface QueryAssignmentRecord {
  id: string;
  employeeId: string;
  assignedById: string;
  assignedAt: string;
  endedAt?: string;
  status: "Active" | "Reassigned" | "Completed";
}

export interface ClientQuery {
  id: string;
  queryCode: string;
  clientId: string;
  contactName: string;
  subject: string;
  requirements: string;
  services: string[];
  leadSource: "Inbound Web" | "Clutch" | "Referral" | "LinkedIn" | "Upwork";
  estimatedBudget: number;
  currency: "USD" | "EUR" | "GBP";
  assignedSalesMemberId?: string;
  receivedAt: string;
  qualifiedAt?: string;
  nextFollowUpAt?: string;
  lastActivityAt: string;
  status: QueryStatus;
  activities: QueryActivity[];
  assignmentHistory: QueryAssignmentRecord[];
}

export interface ProposalItem {
  id: string;
  service: string;
  scopeDescription: string;
  amount: number;
}

export interface Proposal {
  id: string;
  proposalCode: string;
  queryId: string;
  clientId: string;
  createdById: string;
  services: string[];
  scopeSummary: string;
  totalAmount: number;
  currency: "USD" | "EUR" | "GBP";
  status: ProposalStatus;
  sentAt?: string;
  acceptedAt?: string;
  items: ProposalItem[];
}

export interface DealServiceItem {
  id: string;
  service: string;
  agreedScope: string;
  agreedAmount: number;
}

export interface Deal {
  id: string;
  dealCode: string;
  queryId: string;
  clientId: string;
  acceptedProposalId: string;
  confirmedBudget: number;
  currency: "USD" | "EUR" | "GBP";
  agreedServices: string[];
  status: DealStatus;
  confirmedAt: string;
  projectId?: string;
  serviceItems: DealServiceItem[];
}

export interface ProjectSalesBrief {
  versionNumber: number;
  createdById: string;
  createdAt: string;
  clientRequirements: string;
  agreedScope: string;
  agreedBudget: string;
  clientCommitments: string;
  previousDiscussions: string;
  importantNotes: string;
}

export interface ScopeChangeRequest {
  id: string;
  versionNumber: number;
  requestedById: string;
  reviewedById?: string;
  status: "Approved" | "Pending Review" | "Rejected";
  changeReason: string;
  changeType: string;
  oldValue: string;
  proposedValue: string;
  requestedAt: string;
  reviewedAt?: string;
}

export interface ProjectFileItem {
  id: string;
  name: string;
  purpose: "Contract" | "Sales Brief" | "Design Spec" | "Deliverable" | "Architecture";
  mimeType: string;
  size: string;
  uploadedById: string;
  uploadedAt: string;
}

export interface Project {
  id: string;
  projectCode: string;
  title: string;
  description: string;
  clientId: string;
  dealId: string;
  services: string[];
  priority: PriorityLevel;
  status: ProjectStatus;
  budget: number;
  currency: "USD" | "EUR" | "GBP";
  progress: number;
  launchDate: string;
  deadline: string;
  deliveredAt?: string;
  cancelledAt?: string;
  projectAssignerId: string;
  projectManagerId: string;
  salesManagerId: string;
  salesMemberId: string;
  primaryDeveloperId: string;
  secondaryDeveloperId?: string;
  additionalDeveloperIds: string[];
  salesBrief: ProjectSalesBrief;
  scopeHistory: ScopeChangeRequest[];
  files: ProjectFileItem[];
}

export interface Milestone {
  id: string;
  projectId: string;
  title: string;
  description: string;
  startDate: string;
  deadline: string;
  status: MilestoneStatus;
  displayOrder: number;
  responsiblePmId: string;
  progress: number;
}

export interface TaskContributionShare {
  employeeId: string;
  sharePercent: number;
}

export interface TaskComment {
  id: string;
  employeeId: string;
  comment: string;
  createdAt: string;
}

export interface TaskStatusHistoryItem {
  id: string;
  changedById: string;
  oldStatus: TaskBoardStatus;
  newStatus: TaskBoardStatus;
  remarks: string;
  changedAt: string;
}

export interface ProjectTask {
  id: string;
  taskCode: string;
  projectId: string;
  milestoneId: string;
  title: string;
  description: string;
  acceptanceCriteria: string[];
  priority: PriorityLevel;
  status: TaskBoardStatus;
  weight: number;
  deadline: string;
  progress: number;
  assigneeIds: string[];
  assignedById: string;
  contributionShares: TaskContributionShare[];
  comments: TaskComment[];
  statusHistory: TaskStatusHistoryItem[];
  createdAt: string;
}

export interface ClientInteraction {
  id: string;
  projectId?: string;
  queryId?: string;
  clientId: string;
  clientContactName: string;
  handledById: string;
  channel: CommunicationChannel;
  direction: "Inbound" | "Outbound";
  subject: string;
  summary: string;
  occurredAt: string;
  nextFollowUpAt?: string;
  followUpStatus: "Scheduled" | "Completed" | "Overdue" | "No Follow-up";
}

export interface SalesUpdate {
  id: string;
  projectId: string;
  authorId: string;
  updateDate: string;
  clientCommunicationSummary: string;
  newClientRequirements: string;
  nextFollowUpDate?: string;
  pendingActions: string;
  visibility: "Internal" | "Client-Facing Summary";
}

export interface DeveloperUpdate {
  id: string;
  projectId: string;
  authorId: string;
  updateDate: string;
  technicalProgress: string;
  completedWork: string;
  currentBlockers: string;
  pendingWork: string;
  supportRequired: string;
  hasBlocker: boolean;
}

export type ProjectActivityEventType =
  | "Project Launched"
  | "Assignment Changed"
  | "Task Status Changed"
  | "Sales Update"
  | "Developer Update"
  | "Client Feedback"
  | "Scope Change Request"
  | "Deliverable Submitted"
  | "Deliverable Reviewed"
  | "Shift Handover"
  | "Project Status Changed";

export interface ProjectActivityEvent {
  id: string;
  projectId: string;
  actorId: string;
  eventType: ProjectActivityEventType;
  entityLabel: string;
  description: string;
  createdAt: string;
}

export interface ShiftHandoverNote {
  id: string;
  handoverCode: string;
  projectId: string;
  outgoingEmployeeId: string;
  incomingEmployeeId: string;
  relatedInteractionId?: string;
  lastCommunication: string;
  conversationStatus: string;
  latestRequirements: string;
  pendingActions: string;
  importantNotes: string;
  nextFollowUpAt: string;
  handoverAt: string;
  acknowledgedAt?: string;
  acknowledgementStatus: "Pending" | "Acknowledged";
}

export interface DeliverableReviewRecord {
  id: string;
  reviewerId: string;
  reviewType: "Internal Review" | "Client Review";
  decision: DeliverableReviewStatus;
  feedback: string;
  reviewedAt: string;
}

export interface Deliverable {
  id: string;
  deliverableCode: string;
  projectId: string;
  taskId: string;
  submittedById: string;
  title: string;
  description: string;
  versionNumber: number;
  submittedAt: string;
  approvedAt?: string;
  status: DeliverableReviewStatus;
  reviewerId: string;
  latestFeedback: string;
  clientDeliveryConfirmed: boolean;
  attachments: { id: string; name: string; size: string }[];
  reviews: DeliverableReviewRecord[];
}

export interface KpiMetricBreakdown {
  metricCode: string;
  metricName: string;
  weight: number | null;
  rawValue: string;
  normalizedScore: number;
  weightedScore: number | null;
  evidenceSummary: string;
}

export interface EmployeePerformanceRecord {
  employeeId: string;
  roleLabel: string;
  formulaType: "Approved Developer Formula" | "Configurable Metrics (Provisional)";
  resultStatus: "Published" | "Calculated" | "Insufficient Data";
  finalScore: number | null;
  periodLabel: string;
  monthlyTrend: { month: string; score: number }[];
  metrics: KpiMetricBreakdown[];
  contributionSummary: {
    projectsCount: number;
    deliverablesApproved: number;
    tasksCompletedOnTime: number;
    revisionsCount: number;
  };
  projectOutcomes: {
    projectId: string;
    outcome: string;
    roleInProject: string;
    impactNote: string;
  }[];
}

export interface ResponsibilityAllocationItem {
  id: string;
  employeeId: string;
  responsibilityShare: number;
  justification: string;
  status: "Pending Review" | "Approved";
  reviewedById?: string;
  reviewedAt?: string;
}

export interface ProjectCancellation {
  id: string;
  cancellationCode: string;
  projectId: string;
  reasonCode: string;
  reasonName: string;
  cancellationDetails: string;
  requestedById: string;
  approvedById?: string;
  approvalStatus: "Pending Admin Approval" | "Approved" | "Rejected";
  originalProjectValue: number;
  currency: "USD" | "EUR" | "GBP";
  refundStatus: "Pending" | "Processed" | "Not Applicable";
  requestedAt: string;
  approvedAt?: string;
  cancelledAt?: string;
  allocations: ResponsibilityAllocationItem[];
}

export interface RefundRecord {
  id: string;
  refundCode: string;
  cancellationId: string;
  projectId: string;
  refundAmount: number;
  currency: "USD" | "EUR" | "GBP";
  refundPercentage: number;
  paymentReference: string;
  status: "Pending" | "Under Review" | "Processed";
  processedById?: string;
  processedAt?: string;
}

export interface MonthlyReportSnapshot {
  id: string;
  periodName: string;
  month: number;
  year: number;
  versionNumber: number;
  status: "Published" | "Draft";
  publishedAt?: string;
  sameMonthOperational: {
    totalQueriesReceived: number;
    assignedQueries: number;
    qualifiedQueries: number;
    projectsLaunched: number;
    projectsDelivered: number;
    projectsCancelled: number;
    refundAmountUsd: number;
    avgDeliveryDays: number;
    queryToLaunchRatioPercent: number;
  };
  cohortConversion: {
    cohortMonthLabel: string;
    queriesInCohort: number;
    wonFromCohort: number;
    launchedFromCohort: number;
    deliveredFromCohort: number;
    cohortLaunchRatePercent: number;
  };
  servicePerformance: {
    service: string;
    projectsCount: number;
    revenueUsd: number;
    onTimeRatePercent: number;
  }[];
  leadSourcePerformance: {
    source: string;
    queries: number;
    wonDeals: number;
    conversionRatePercent: number;
  }[];
  cancellationReasons: {
    reason: string;
    count: number;
    refundUsd: number;
  }[];
}

export interface AppNotification {
  id: string;
  category: NotificationCategory;
  title: string;
  message: string;
  projectId?: string;
  href: string;
  timestamp: string;
  isRead: boolean;
}

export interface AuditLogEntry {
  id: string;
  actorId: string;
  action: string;
  entityType: string;
  entityId: string;
  description: string;
  timestamp: string;
  ipAddress: string;
}
