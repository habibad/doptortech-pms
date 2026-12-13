import "server-only";
import type { PriorityLevel, Prisma } from "@/generated/prisma/client";
import { calculateWeightedProjectProgress } from "@/modules/projects/validators/project-lifecycle";
import type { AuthorizationContext } from "@/server/security/permissions";
import {
  buildPaginationMeta,
  normalizePagination,
  type DbClientLike,
  type PaginatedResult,
  type PaginationParams,
} from "./base-repository";
import { buildTaskReadScopeWhere } from "./domain-repository-patterns";

export const TASK_SUMMARY_SELECT = {
  id: true,
  taskCode: true,
  projectId: true,
  milestoneId: true,
  scopeItemId: true,
  parentTaskId: true,
  statusId: true,
  title: true,
  description: true,
  acceptanceCriteria: true,
  priority: true,
  weight: true,
  deadline: true,
  progressPercent: true,
  previousProgressPercent: true,
  blockerReason: true,
  startedAt: true,
  submittedAt: true,
  completedAt: true,
  createdAt: true,
  updatedAt: true,
  project: {
    select: {
      id: true,
      projectCode: true,
      title: true,
      status: true,
      verifiedSalesBriefId: true,
    },
  },
  milestone: {
    select: {
      id: true,
      title: true,
    },
  },
  parentTask: {
    select: {
      id: true,
      taskCode: true,
      title: true,
    },
  },
  status: {
    select: {
      id: true,
      code: true,
      name: true,
      progressPercent: true,
      displayOrder: true,
    },
  },
  assignments: {
    where: { endedAt: null },
    orderBy: [{ contributionShare: "desc" as const }, { assignedAt: "asc" as const }],
    select: {
      id: true,
      employeeId: true,
      contributionShare: true,
      assignedAt: true,
      employee: {
        select: {
          id: true,
          designation: true,
          user: { select: { id: true, name: true, email: true } },
        },
      },
    },
  },
  _count: {
    select: {
      subtasks: true,
      comments: true,
      deliverables: true,
    },
  },
} satisfies Prisma.TaskSelect;

export type TaskSummaryRecord = Prisma.TaskGetPayload<{
  select: typeof TASK_SUMMARY_SELECT;
}>;

export const TASK_DETAIL_SELECT = {
  ...TASK_SUMMARY_SELECT,
  scopeItem: {
    select: {
      id: true,
      itemTitle: true,
    },
  },
  subtasks: {
    orderBy: [{ deadline: "asc" as const }, { createdAt: "asc" as const }],
    select: {
      id: true,
      taskCode: true,
      title: true,
      weight: true,
      progressPercent: true,
      deadline: true,
      priority: true,
      status: { select: { code: true, name: true } },
    },
  },
  assignments: {
    orderBy: [{ endedAt: "asc" as const }, { contributionShare: "desc" as const }],
    select: {
      id: true,
      employeeId: true,
      contributionShare: true,
      assignedAt: true,
      endedAt: true,
      employee: {
        select: {
          id: true,
          designation: true,
          user: { select: { id: true, name: true, email: true } },
        },
      },
      assignedBy: {
        select: { id: true, user: { select: { name: true } } },
      },
    },
  },
  comments: {
    orderBy: [{ createdAt: "desc" as const }],
    select: {
      id: true,
      comment: true,
      createdAt: true,
      employee: {
        select: {
          id: true,
          designation: true,
          user: { select: { id: true, name: true } },
        },
      },
    },
  },
  statusHistory: {
    orderBy: [{ changedAt: "desc" as const }],
    select: {
      id: true,
      remarks: true,
      changedAt: true,
      changedBy: {
        select: { id: true, user: { select: { name: true } } },
      },
      oldStatus: { select: { code: true, name: true } },
      newStatus: { select: { code: true, name: true } },
    },
  },
  deliverables: {
    orderBy: [{ versionNumber: "desc" as const }],
    select: {
      id: true,
      deliverableCode: true,
      deliverableType: true,
      title: true,
      description: true,
      referenceUrl: true,
      status: true,
      versionNumber: true,
      submittedAt: true,
      approvedAt: true,
      submittedBy: {
        select: { id: true, user: { select: { name: true } } },
      },
      reviews: {
        orderBy: [{ reviewedAt: "desc" as const }],
        select: {
          id: true,
          reviewType: true,
          decision: true,
          feedback: true,
          reviewedAt: true,
          reviewer: { select: { id: true, user: { select: { name: true } } } },
        },
      },
    },
  },
  updates: {
    orderBy: [{ createdAt: "desc" as const }],
    select: {
      id: true,
      updateType: true,
      title: true,
      content: true,
      hasBlocker: true,
      structuredData: true,
      createdAt: true,
      author: {
        select: { id: true, designation: true, user: { select: { name: true } } },
      },
    },
  },
} satisfies Prisma.TaskSelect;

export type TaskDetailRecord = Prisma.TaskGetPayload<{
  select: typeof TASK_DETAIL_SELECT;
}>;

export interface TaskListFilters extends PaginationParams {
  projectId?: string;
  milestoneId?: string;
  statusCode?: string;
  priority?: PriorityLevel;
  assignedToMeOnly?: boolean;
  search?: string;
}

export async function findPaginatedTasks(
  db: DbClientLike,
  actor: AuthorizationContext,
  filters: TaskListFilters = {},
): Promise<PaginatedResult<TaskSummaryRecord>> {
  const { page, pageSize, skip, take } = normalizePagination(filters);
  const scopeWhere = filters.assignedToMeOnly
    ? actor.employeeId
      ? {
          assignments: {
            some: { employeeId: actor.employeeId, endedAt: null },
          },
        }
      : { id: { in: [] as string[] } }
    : buildTaskReadScopeWhere(actor);

  const search = filters.search?.trim();

  const where: Prisma.TaskWhereInput = {
    AND: [
      scopeWhere,
      ...(filters.projectId ? [{ projectId: filters.projectId }] : []),
      ...(filters.milestoneId ? [{ milestoneId: filters.milestoneId }] : []),
      ...(filters.statusCode ? [{ status: { code: filters.statusCode } }] : []),
      ...(filters.priority ? [{ priority: filters.priority }] : []),
      ...(search
        ? [
            {
              OR: [
                { taskCode: { contains: search, mode: "insensitive" as const } },
                { title: { contains: search, mode: "insensitive" as const } },
                { project: { title: { contains: search, mode: "insensitive" as const } } },
              ],
            },
          ]
        : []),
    ],
  };

  const [total, items] = await Promise.all([
    db.task.count({ where }),
    db.task.findMany({
      where,
      select: TASK_SUMMARY_SELECT,
      orderBy: [{ deadline: "asc" }, { createdAt: "desc" }],
      skip,
      take,
    }),
  ]);

  return {
    items,
    pagination: buildPaginationMeta(total, page, pageSize),
  };
}

export async function findTaskDetailById(
  db: DbClientLike,
  taskId: string,
): Promise<TaskDetailRecord | null> {
  return db.task.findUnique({
    where: { id: taskId },
    select: TASK_DETAIL_SELECT,
  });
}

/**
 * Recomputes a project's weighted leaf-task progress inside the active transaction
 * and persists the cached value on `projects.progress_percent`.
 */
export async function recalculateProjectProgressTx(
  db: DbClientLike,
  projectId: string,
): Promise<number> {
  const tasks = await db.task.findMany({
    where: { projectId },
    select: {
      id: true,
      parentTaskId: true,
      weight: true,
      progressPercent: true,
    },
  });

  const computed = calculateWeightedProjectProgress(
    tasks.map((t) => ({
      id: t.id,
      parentTaskId: t.parentTaskId,
      weight: t.weight.toString(),
      progressPercent: t.progressPercent.toString(),
    })),
  );

  await db.project.update({
    where: { id: projectId },
    data: { progressPercent: computed },
  });

  return computed;
}
