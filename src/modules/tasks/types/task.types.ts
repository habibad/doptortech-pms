import type { PriorityLevel } from "@/generated/prisma/enums";
import type { CanonicalTaskStatusCode } from "@/modules/projects/validators/project-lifecycle";

export const TASK_STATUS_LABELS: Record<CanonicalTaskStatusCode, string> = {
  TODO: "To Do",
  IN_PROGRESS: "In Progress",
  SUBMITTED_UNDER_REVIEW: "Submitted / Under Review",
  REVISION_REQUIRED: "Revision Required",
  APPROVED_COMPLETED: "Approved / Completed",
  BLOCKED: "Blocked",
};

export interface TaskAssigneeDto {
  id: string;
  employeeId: string;
  name: string;
  email: string;
  designation: string;
  contributionShare: string;
  assignedAt: string;
  endedAt: string | null;
  assignedByName?: string;
}

export interface TaskSummaryDto {
  id: string;
  taskCode: string;
  projectId: string;
  projectCode: string;
  projectTitle: string;
  isSalesBriefVerified: boolean;
  milestoneId: string | null;
  milestoneTitle: string | null;
  parentTaskId: string | null;
  parentTaskCode: string | null;
  parentTaskTitle: string | null;
  statusCode: CanonicalTaskStatusCode;
  statusName: string;
  title: string;
  description: string;
  acceptanceCriteria: string[];
  priority: PriorityLevel;
  weight: string;
  deadline: string;
  progressPercent: string;
  previousProgressPercent: string | null;
  blockerReason: string | null;
  startedAt: string | null;
  submittedAt: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
  assignees: TaskAssigneeDto[];
  counts: {
    subtasks: number;
    comments: number;
    deliverables: number;
  };
}

export interface TaskDetailDto extends TaskSummaryDto {
  scopeItem: { id: string; itemTitle: string } | null;
  subtasks: Array<{
    id: string;
    taskCode: string;
    title: string;
    weight: string;
    progressPercent: string;
    deadline: string;
    priority: PriorityLevel;
    statusCode: string;
    statusName: string;
  }>;
  assignmentHistory: TaskAssigneeDto[];
  comments: Array<{
    id: string;
    comment: string;
    createdAt: string;
    authorName: string;
    authorDesignation: string;
  }>;
  statusHistory: Array<{
    id: string;
    oldStatusCode: string;
    oldStatusName: string;
    newStatusCode: string;
    newStatusName: string;
    remarks: string | null;
    changedAt: string;
    changedByName: string;
  }>;
  deliverables: Array<{
    id: string;
    deliverableCode: string;
    deliverableType: string;
    title: string;
    description: string;
    referenceUrl: string | null;
    status: string;
    versionNumber: number;
    submittedAt: string;
    approvedAt: string | null;
    submittedByName: string;
    reviews: Array<{
      id: string;
      reviewType: string;
      decision: string;
      feedback: string;
      reviewedAt: string;
      reviewerName: string;
    }>;
  }>;
  updates: Array<{
    id: string;
    updateType: string;
    title: string;
    content: string;
    hasBlocker: boolean;
    structuredData: Record<string, unknown> | null;
    createdAt: string;
    authorName: string;
    authorDesignation: string;
  }>;
}
