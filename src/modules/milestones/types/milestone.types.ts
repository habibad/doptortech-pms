import type { MilestoneStatus, PriorityLevel } from "@/generated/prisma/enums";

export interface MilestoneTaskRefDto {
  id: string;
  taskCode: string;
  title: string;
  parentTaskId: string | null;
  weight: string;
  progressPercent: string;
  deadline: string;
  priority: PriorityLevel;
  statusCode: string;
  statusName: string;
}

export interface MilestoneDto {
  id: string;
  projectId: string;
  projectCode: string;
  projectTitle: string;
  title: string;
  description: string | null;
  startDate: string;
  deadline: string;
  status: MilestoneStatus;
  displayOrder: number;
  tasksCount: number;
  progressPercent: number;
  createdAt: string;
  updatedAt: string;
  tasks: MilestoneTaskRefDto[];
}
