export const NOTIFICATION_EVENT_TYPES = [
  "QUERY_ASSIGNED",
  "QUERY_REASSIGNED",
  "PROPOSAL_SUBMITTED",
  "PROPOSAL_UPDATED",
  "DEAL_CONFIRMED",
  "DEAL_LOST",
  "PROJECT_LAUNCHED",
  "PROJECT_PRIORITY_CHANGED",
  "HIGH_PRIORITY_ESCALATED",
  "HIGH_PRIORITY_ACKNOWLEDGED",
  "HIGH_PRIORITY_REMINDER",
  "HIGH_PRIORITY_RESOLVED",
  "PROJECT_UPDATED",
  "PROJECT_MANAGER_ASSIGNED",
  "SALES_MANAGER_ASSIGNED",
  "PRIMARY_DEVELOPER_ASSIGNED",
  "SECONDARY_DEVELOPER_ASSIGNED",
  "ADDITIONAL_DEVELOPER_ASSIGNED",
  "SALES_MEMBER_ASSIGNED",
  "PROJECT_ASSIGNMENT_ENDED",
  "NEW_TASK_ASSIGNMENT",
  "TASK_ASSIGNMENT_UPDATED",
  "TASK_ASSIGNMENT_REMOVED",
  "TASK_DEADLINE_APPROACHING",
  "TASK_OVERDUE",
  "MILESTONE_DEADLINE_APPROACHING",
  "MILESTONE_OVERDUE",
  "TASK_SUBMITTED",
  "TASK_REVISION_REQUIRED",
  "TASK_BLOCKED",
  "TASK_APPROVED",
  "TASK_COMMENT_ADDED",
  "DELIVERABLE_SUBMITTED",
  "DELIVERABLE_REVIEW_REQUESTED",
  "DELIVERABLE_APPROVED",
  "DELIVERABLE_REVISION_REQUESTED",
  "FINAL_DELIVERY_CONFIRMED",
  "SALES_BRIEF_VERIFICATION_REQUESTED",
  "SALES_BRIEF_INVALIDATED",
  "SALES_BRIEF_VERIFIED",
  "CLIENT_APPROVAL_RECORDED",
  "PROJECT_BLOCKER_REPORTED",
  "DEVELOPER_UPDATE_POSTED",
  "SALES_UPDATE_POSTED",
  "PROJECT_UPDATE_COMMENTED",
  "CLIENT_INTERACTION_RECORDED",
  "INTERNAL_NOTE_ADDED",
  "SCOPE_CHANGE_REQUESTED",
  "SCOPE_CHANGE_APPROVED",
  "SCOPE_CHANGE_REJECTED",
  "HANDOVER",
  "HANDOVER_SUBMITTED",
  "HANDOVER_ACKNOWLEDGED",
  "HANDOVER_REJECTED",
  "HANDOVER_CANCELLED",
  "HANDOVER_REVISED",
  "HANDOVER_COMPLETED",
  "CANCELLATION_REQUESTED",
  "CANCELLATION_APPROVED",
  "CANCELLATION_REJECTED",
  "RESPONSIBILITY_ALLOCATION_SUBMITTED",
  "RESPONSIBILITY_ALLOCATION_APPROVED",
  "REFUND_REQUESTED",
  "REFUND_APPROVED",
  "REFUND_PROCESSED",
  "REFUND_FAILED",
  "REFUND_REJECTED",
  "KPI_CALCULATED",
  "KPI_SNAPSHOT_PUBLISHED",
] as const;

export type NotificationEventType = (typeof NOTIFICATION_EVENT_TYPES)[number];

export type NotificationPreferenceGroup =
  | "ASSIGNMENTS"
  | "TASKS_DELIVERABLES"
  | "HANDOVERS"
  | "GENERAL";

export interface NotificationEventMetadata {
  label: string;
  preferenceGroup: NotificationPreferenceGroup;
  emailEligible: boolean;
  /** Mandatory accountability records cannot be suppressed in-app by user preferences. */
  mandatoryInApp: boolean;
}

export const NOTIFICATION_EVENT_META: Record<NotificationEventType, NotificationEventMetadata> = {
  QUERY_ASSIGNED: {
    label: "Query Assigned",
    preferenceGroup: "ASSIGNMENTS",
    emailEligible: true,
    mandatoryInApp: true,
  },
  QUERY_REASSIGNED: {
    label: "Query Reassigned",
    preferenceGroup: "ASSIGNMENTS",
    emailEligible: true,
    mandatoryInApp: true,
  },
  PROPOSAL_SUBMITTED: {
    label: "Proposal Submitted",
    preferenceGroup: "GENERAL",
    emailEligible: false,
    mandatoryInApp: false,
  },
  PROPOSAL_UPDATED: {
    label: "Proposal Updated",
    preferenceGroup: "GENERAL",
    emailEligible: false,
    mandatoryInApp: false,
  },
  DEAL_CONFIRMED: {
    label: "Deal Confirmed",
    preferenceGroup: "GENERAL",
    emailEligible: true,
    mandatoryInApp: true,
  },
  DEAL_LOST: {
    label: "Deal Marked Lost",
    preferenceGroup: "GENERAL",
    emailEligible: false,
    mandatoryInApp: false,
  },
  PROJECT_LAUNCHED: {
    label: "Project Launched",
    preferenceGroup: "ASSIGNMENTS",
    emailEligible: true,
    mandatoryInApp: true,
  },
  PROJECT_PRIORITY_CHANGED: {
    label: "Project Priority Changed",
    preferenceGroup: "GENERAL",
    emailEligible: true,
    mandatoryInApp: true,
  },
  PROJECT_UPDATED: {
    label: "Project Details Updated",
    preferenceGroup: "GENERAL",
    emailEligible: false,
    mandatoryInApp: true,
  },
  PROJECT_MANAGER_ASSIGNED: {
    label: "Project Manager Assigned",
    preferenceGroup: "ASSIGNMENTS",
    emailEligible: true,
    mandatoryInApp: true,
  },
  SALES_MANAGER_ASSIGNED: {
    label: "Sales Manager Assigned",
    preferenceGroup: "ASSIGNMENTS",
    emailEligible: true,
    mandatoryInApp: true,
  },
  PRIMARY_DEVELOPER_ASSIGNED: {
    label: "Primary Developer Assigned",
    preferenceGroup: "ASSIGNMENTS",
    emailEligible: true,
    mandatoryInApp: true,
  },
  SECONDARY_DEVELOPER_ASSIGNED: {
    label: "Secondary Developer Assigned",
    preferenceGroup: "ASSIGNMENTS",
    emailEligible: true,
    mandatoryInApp: true,
  },
  ADDITIONAL_DEVELOPER_ASSIGNED: {
    label: "Additional Developer Assigned",
    preferenceGroup: "ASSIGNMENTS",
    emailEligible: true,
    mandatoryInApp: true,
  },
  SALES_MEMBER_ASSIGNED: {
    label: "Sales Member Assigned",
    preferenceGroup: "ASSIGNMENTS",
    emailEligible: true,
    mandatoryInApp: true,
  },
  PROJECT_ASSIGNMENT_ENDED: {
    label: "Project Assignment Ended",
    preferenceGroup: "ASSIGNMENTS",
    emailEligible: true,
    mandatoryInApp: true,
  },
  NEW_TASK_ASSIGNMENT: {
    label: "New Task Assignment",
    preferenceGroup: "TASKS_DELIVERABLES",
    emailEligible: true,
    mandatoryInApp: true,
  },
  TASK_ASSIGNMENT_UPDATED: {
    label: "Task Assignment Updated",
    preferenceGroup: "TASKS_DELIVERABLES",
    emailEligible: true,
    mandatoryInApp: true,
  },
  TASK_ASSIGNMENT_REMOVED: {
    label: "Task Assignment Removed",
    preferenceGroup: "TASKS_DELIVERABLES",
    emailEligible: false,
    mandatoryInApp: true,
  },
  TASK_DEADLINE_APPROACHING: {
    label: "Task Deadline Approaching",
    preferenceGroup: "TASKS_DELIVERABLES",
    emailEligible: true,
    mandatoryInApp: true,
  },
  TASK_OVERDUE: {
    label: "Task Deadline Overdue",
    preferenceGroup: "TASKS_DELIVERABLES",
    emailEligible: true,
    mandatoryInApp: true,
  },
  MILESTONE_DEADLINE_APPROACHING: {
    label: "Milestone Deadline Approaching",
    preferenceGroup: "TASKS_DELIVERABLES",
    emailEligible: true,
    mandatoryInApp: true,
  },
  MILESTONE_OVERDUE: {
    label: "Milestone Timeline Overdue",
    preferenceGroup: "TASKS_DELIVERABLES",
    emailEligible: true,
    mandatoryInApp: true,
  },
  TASK_SUBMITTED: {
    label: "Task Submitted for Review",
    preferenceGroup: "TASKS_DELIVERABLES",
    emailEligible: true,
    mandatoryInApp: true,
  },
  TASK_REVISION_REQUIRED: {
    label: "Task Revision Required",
    preferenceGroup: "TASKS_DELIVERABLES",
    emailEligible: true,
    mandatoryInApp: true,
  },
  TASK_BLOCKED: {
    label: "Task Blocked",
    preferenceGroup: "TASKS_DELIVERABLES",
    emailEligible: true,
    mandatoryInApp: true,
  },
  TASK_APPROVED: {
    label: "Task Approved",
    preferenceGroup: "TASKS_DELIVERABLES",
    emailEligible: false,
    mandatoryInApp: true,
  },
  TASK_COMMENT_ADDED: {
    label: "Task Comment Added",
    preferenceGroup: "TASKS_DELIVERABLES",
    emailEligible: false,
    mandatoryInApp: false,
  },
  DELIVERABLE_SUBMITTED: {
    label: "Deliverable Submitted",
    preferenceGroup: "TASKS_DELIVERABLES",
    emailEligible: true,
    mandatoryInApp: true,
  },
  DELIVERABLE_REVIEW_REQUESTED: {
    label: "Deliverable Review Requested",
    preferenceGroup: "TASKS_DELIVERABLES",
    emailEligible: true,
    mandatoryInApp: true,
  },
  DELIVERABLE_APPROVED: {
    label: "Deliverable Approved",
    preferenceGroup: "TASKS_DELIVERABLES",
    emailEligible: true,
    mandatoryInApp: true,
  },
  DELIVERABLE_REVISION_REQUESTED: {
    label: "Deliverable Revision Requested",
    preferenceGroup: "TASKS_DELIVERABLES",
    emailEligible: true,
    mandatoryInApp: true,
  },
  FINAL_DELIVERY_CONFIRMED: {
    label: "Final Delivery Confirmed",
    preferenceGroup: "TASKS_DELIVERABLES",
    emailEligible: true,
    mandatoryInApp: true,
  },
  SALES_BRIEF_VERIFICATION_REQUESTED: {
    label: "Sales Brief Verification Needed",
    preferenceGroup: "GENERAL",
    emailEligible: true,
    mandatoryInApp: true,
  },
  SALES_BRIEF_INVALIDATED: {
    label: "Sales Brief Verification Reset",
    preferenceGroup: "GENERAL",
    emailEligible: true,
    mandatoryInApp: true,
  },
  SALES_BRIEF_VERIFIED: {
    label: "Sales Brief Verified",
    preferenceGroup: "GENERAL",
    emailEligible: false,
    mandatoryInApp: true,
  },
  CLIENT_APPROVAL_RECORDED: {
    label: "Client Approval Recorded",
    preferenceGroup: "TASKS_DELIVERABLES",
    emailEligible: true,
    mandatoryInApp: true,
  },
  PROJECT_BLOCKER_REPORTED: {
    label: "Project Blocker Reported",
    preferenceGroup: "TASKS_DELIVERABLES",
    emailEligible: true,
    mandatoryInApp: true,
  },
  DEVELOPER_UPDATE_POSTED: {
    label: "Developer Update Posted",
    preferenceGroup: "TASKS_DELIVERABLES",
    emailEligible: false,
    mandatoryInApp: true,
  },
  SALES_UPDATE_POSTED: {
    label: "Sales Update Posted",
    preferenceGroup: "GENERAL",
    emailEligible: false,
    mandatoryInApp: true,
  },
  PROJECT_UPDATE_COMMENTED: {
    label: "Comment on Project Update",
    preferenceGroup: "TASKS_DELIVERABLES",
    emailEligible: true,
    mandatoryInApp: true,
  },
  CLIENT_INTERACTION_RECORDED: {
    label: "Client Interaction Recorded",
    preferenceGroup: "GENERAL",
    emailEligible: false,
    mandatoryInApp: true,
  },
  INTERNAL_NOTE_ADDED: {
    label: "Internal Communication Note",
    preferenceGroup: "GENERAL",
    emailEligible: false,
    mandatoryInApp: true,
  },
  SCOPE_CHANGE_REQUESTED: {
    label: "Scope Change Requested",
    preferenceGroup: "TASKS_DELIVERABLES",
    emailEligible: true,
    mandatoryInApp: true,
  },
  SCOPE_CHANGE_APPROVED: {
    label: "Scope Change Approved",
    preferenceGroup: "TASKS_DELIVERABLES",
    emailEligible: true,
    mandatoryInApp: true,
  },
  SCOPE_CHANGE_REJECTED: {
    label: "Scope Change Rejected",
    preferenceGroup: "TASKS_DELIVERABLES",
    emailEligible: false,
    mandatoryInApp: true,
  },
  HANDOVER: {
    label: "Shift Handover",
    preferenceGroup: "HANDOVERS",
    emailEligible: true,
    mandatoryInApp: true,
  },
  HANDOVER_SUBMITTED: {
    label: "Handover Submitted",
    preferenceGroup: "HANDOVERS",
    emailEligible: true,
    mandatoryInApp: true,
  },
  HANDOVER_ACKNOWLEDGED: {
    label: "Handover Acknowledged",
    preferenceGroup: "HANDOVERS",
    emailEligible: true,
    mandatoryInApp: true,
  },
  HANDOVER_REJECTED: {
    label: "Handover Returned / Rejected",
    preferenceGroup: "HANDOVERS",
    emailEligible: true,
    mandatoryInApp: true,
  },
  HANDOVER_CANCELLED: {
    label: "Handover Cancelled",
    preferenceGroup: "HANDOVERS",
    emailEligible: false,
    mandatoryInApp: true,
  },
  HANDOVER_REVISED: {
    label: "Handover Revision Submitted",
    preferenceGroup: "HANDOVERS",
    emailEligible: true,
    mandatoryInApp: true,
  },
  HANDOVER_COMPLETED: {
    label: "Sales Shift Handover Completed",
    preferenceGroup: "HANDOVERS",
    emailEligible: false,
    mandatoryInApp: true,
  },
  CANCELLATION_REQUESTED: {
    label: "Cancellation Requested",
    preferenceGroup: "GENERAL",
    emailEligible: true,
    mandatoryInApp: true,
  },
  CANCELLATION_APPROVED: {
    label: "Cancellation Approved",
    preferenceGroup: "GENERAL",
    emailEligible: true,
    mandatoryInApp: true,
  },
  CANCELLATION_REJECTED: {
    label: "Cancellation Rejected",
    preferenceGroup: "GENERAL",
    emailEligible: true,
    mandatoryInApp: true,
  },
  RESPONSIBILITY_ALLOCATION_SUBMITTED: {
    label: "Responsibility Allocation Submitted",
    preferenceGroup: "GENERAL",
    emailEligible: true,
    mandatoryInApp: true,
  },
  RESPONSIBILITY_ALLOCATION_APPROVED: {
    label: "Responsibility Allocation Approved",
    preferenceGroup: "GENERAL",
    emailEligible: true,
    mandatoryInApp: true,
  },
  REFUND_REQUESTED: {
    label: "Refund Requested",
    preferenceGroup: "GENERAL",
    emailEligible: true,
    mandatoryInApp: true,
  },
  REFUND_APPROVED: {
    label: "Refund Approved",
    preferenceGroup: "GENERAL",
    emailEligible: true,
    mandatoryInApp: true,
  },
  REFUND_PROCESSED: {
    label: "Refund Processed",
    preferenceGroup: "GENERAL",
    emailEligible: true,
    mandatoryInApp: true,
  },
  REFUND_FAILED: {
    label: "Refund Processing Failed",
    preferenceGroup: "GENERAL",
    emailEligible: true,
    mandatoryInApp: true,
  },
  REFUND_REJECTED: {
    label: "Refund Rejected",
    preferenceGroup: "GENERAL",
    emailEligible: false,
    mandatoryInApp: true,
  },
  KPI_CALCULATED: {
    label: "KPI Calculation Completed",
    preferenceGroup: "GENERAL",
    emailEligible: false,
    mandatoryInApp: true,
  },
  KPI_SNAPSHOT_PUBLISHED: {
    label: "KPI Snapshot Published",
    preferenceGroup: "GENERAL",
    emailEligible: true,
    mandatoryInApp: true,
  },
  HIGH_PRIORITY_ESCALATED: {
    label: "High Priority Escalated",
    preferenceGroup: "GENERAL",
    emailEligible: true,
    mandatoryInApp: true,
  },
  HIGH_PRIORITY_ACKNOWLEDGED: {
    label: "High Priority Acknowledged",
    preferenceGroup: "GENERAL",
    emailEligible: false,
    mandatoryInApp: true,
  },
  HIGH_PRIORITY_REMINDER: {
    label: "High Priority Unresolved Reminder",
    preferenceGroup: "GENERAL",
    emailEligible: true,
    mandatoryInApp: true,
  },
  HIGH_PRIORITY_RESOLVED: {
    label: "High Priority Resolved",
    preferenceGroup: "GENERAL",
    emailEligible: true,
    mandatoryInApp: true,
  },
};

export function getNotificationEventMeta(eventType: string): NotificationEventMetadata {
  if (eventType in NOTIFICATION_EVENT_META) {
    return NOTIFICATION_EVENT_META[eventType as NotificationEventType];
  }
  return {
    label: formatNotificationEventLabel(eventType),
    preferenceGroup: "GENERAL",
    emailEligible: false,
    mandatoryInApp: true,
  };
}

export function formatNotificationEventLabel(eventType: string): string {
  if (eventType in NOTIFICATION_EVENT_META) {
    return NOTIFICATION_EVENT_META[eventType as NotificationEventType].label;
  }
  return eventType
    .toLowerCase()
    .split("_")
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

/**
 * Ensures notification navigation URLs are strictly safe relative internal application paths.
 */
export function sanitizeNotificationActionUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.includes("\\")) {
    return null;
  }
  return trimmed.slice(0, 255);
}

/**
 * Renders sanitized transactional email subject and plain text body without exposing
 * internal-only private notes or SMTP credentials.
 */
export function buildTransactionalNotificationEmail(params: {
  recipientName: string;
  title: string;
  summary: string;
  actionUrl?: string | null;
  appOrigin?: string | null;
}): { subject: string; text: string } {
  const safePath = sanitizeNotificationActionUrl(params.actionUrl);
  const fullLink =
    safePath && params.appOrigin
      ? `${params.appOrigin.replace(/\/+$/, "")}${safePath}`
      : safePath;

  const subject = `[DoptorTech PMS] ${params.title}`.slice(0, 250);
  const lines = [
    `Hello ${params.recipientName},`,
    "",
    params.summary,
    ...(fullLink ? ["", `Open in DoptorTech PMS: ${fullLink}`] : []),
    "",
    "— DoptorTech Agency PMS Notifications",
  ];
  return { subject, text: lines.join("\n") };
}
