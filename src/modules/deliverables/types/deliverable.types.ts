import type { DeliverableReviewType, DeliverableStatus } from "@/generated/prisma/enums";

export const DELIVERABLE_TYPES = [
  "CODE_PR",
  "DEPLOYMENT",
  "DESIGN_SPEC",
  "DOCUMENTATION",
  "QA_REPORT",
  "OTHER",
] as const;

export type DeliverableType = (typeof DELIVERABLE_TYPES)[number];

export const DELIVERABLE_TYPE_LABELS: Record<string, string> = {
  CODE_PR: "Code / Pull Request",
  DEPLOYMENT: "Staging / Production Deployment",
  DESIGN_SPEC: "UI/UX Design & Prototype",
  DOCUMENTATION: "Technical Documentation",
  QA_REPORT: "Verification & Test Report",
  OTHER: "Other Deliverable",
};

export const DELIVERABLE_REVISION_CAUSES = [
  "DEVELOPER_DEFECT",
  "SCOPE_CHANGE",
  "CLIENT_REQUEST",
  "REQUIREMENT_CLARIFICATION",
] as const;

export type DeliverableRevisionCause = (typeof DELIVERABLE_REVISION_CAUSES)[number];

export interface DeliverableReviewDto {
  id: string;
  reviewType: DeliverableReviewType;
  decision: DeliverableStatus;
  feedback: string;
  revisionCause: string | null;
  isDeveloperFault: boolean;
  reviewedAt: string;
  reviewerName: string;
  reviewerDesignation: string;
}

export interface DeliverableDto {
  id: string;
  deliverableCode: string;
  projectId: string;
  projectCode: string;
  projectTitle: string;
  taskId: string;
  taskCode: string;
  taskTitle: string;
  submittedById: string;
  submittedByName: string;
  submittedByDesignation: string;
  deliverableType: string;
  title: string;
  description: string;
  referenceUrl: string | null;
  status: DeliverableStatus;
  versionNumber: number;
  submittedAt: string;
  approvedAt: string | null;
  clientConfirmedAt: string | null;
  reviews: DeliverableReviewDto[];
}
