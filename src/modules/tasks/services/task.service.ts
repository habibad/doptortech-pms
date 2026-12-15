import "server-only";
import { randomBytes } from "node:crypto";
import type { PrismaClient } from "@/generated/prisma/client";
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from "@/lib/errors";
import { idSchema, parseOrThrow } from "@/lib/validations";
import {
  isCanonicalTaskStatusCode,
  TASK_STATUS_PROGRESS_MAP,
  validateTaskContributionShares,
  validateTaskStatusTransition,
  type CanonicalTaskStatusCode,
} from "@/modules/projects/validators/project-lifecycle";
import {
  dispatchQueuedEmailsSafely,
  emitNotificationEvents,
  type NotificationDispatchEvent,
} from "@/modules/notifications/services/notification-dispatcher.service";
import {
  getProjectAssignedUserIds,
  getTaskAssignedUserIds,
} from "@/modules/notifications/services/notification-recipients.service";
import { writeSecurityAuditLog } from "@/server/auth";
import {
  findPaginatedTasks,
  findTaskDetailById,
  isPrismaUniqueViolation,
  recalculateProjectProgressTx,
  type DbClientLike,
  type PaginatedResult,
  type TaskDetailRecord,
  type TaskSummaryRecord,
} from "@/server/repositories";
import {
  assertCanAccessTask,
  assertCanManageProjectExecution,
  assertCanWorkOnTask,
  PERMISSION_CODES,
  hasPermission,
} from "@/server/security";
import { runInTransaction, type ServiceContext } from "@/server/services/base-service";
import type { TaskDetailDto, TaskSummaryDto } from "../types/task.types";
import {
  assignTaskDevelopersSchema,
  createTaskCommentSchema,
  createTaskSchema,
  taskListQuerySchema,
  transitionTaskStatusSchema,
  updateTaskSchema,
  type AssignTaskDevelopersInput,
  type CreateTaskCommentInput,
  type CreateTaskInput,
  type TaskListQueryInput,
  type TransitionTaskStatusInput,
  type UpdateTaskInput,
} from "../validators/task.validators";

function generateTaskCode(): string {
  const year = new Date().getUTCFullYear();
  const suffix = randomBytes(3).toString("hex").toUpperCase();
  return `TSK-${year}-${suffix}`;
}

function parseAcceptanceCriteria(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((item): item is string => typeof item === "string");
}

function toTaskSummaryDto(record: TaskSummaryRecord): TaskSummaryDto {
  const statusCode = isCanonicalTaskStatusCode(record.status.code)
    ? record.status.code
    : "TODO";

  return {
    id: record.id,
    taskCode: record.taskCode,
    projectId: record.projectId,
    projectCode: record.project.projectCode,
    projectTitle: record.project.title,
    isSalesBriefVerified: Boolean(record.project.verifiedSalesBriefId),
    milestoneId: record.milestoneId,
    milestoneTitle: record.milestone?.title ?? null,
    parentTaskId: record.parentTaskId,
    parentTaskCode: record.parentTask?.taskCode ?? null,
    parentTaskTitle: record.parentTask?.title ?? null,
    statusCode,
    statusName: record.status.name,
    title: record.title,
    description: record.description,
    acceptanceCriteria: parseAcceptanceCriteria(record.acceptanceCriteria),
    priority: record.priority,
    weight: record.weight.toString(),
    deadline: record.deadline.toISOString().slice(0, 10),
    progressPercent: record.progressPercent.toString(),
    previousProgressPercent: record.previousProgressPercent
      ? record.previousProgressPercent.toString()
      : null,
    blockerReason: record.blockerReason,
    startedAt: record.startedAt ? record.startedAt.toISOString() : null,
    submittedAt: record.submittedAt ? record.submittedAt.toISOString() : null,
    completedAt: record.completedAt ? record.completedAt.toISOString() : null,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
    assignees: record.assignments.map((a) => ({
      id: a.id,
      employeeId: a.employeeId,
      name: a.employee.user.name,
      email: a.employee.user.email,
      designation: a.employee.designation,
      contributionShare: a.contributionShare.toString(),
      assignedAt: a.assignedAt.toISOString(),
      endedAt: null,
    })),
    counts: record._count,
  };
}

function toTaskDetailDto(record: TaskDetailRecord): TaskDetailDto {
  const base = toTaskSummaryDto(record);
  const activeAssignees = record.assignments
    .filter((a) => a.endedAt === null)
    .map((a) => ({
      id: a.id,
      employeeId: a.employeeId,
      name: a.employee.user.name,
      email: a.employee.user.email,
      designation: a.employee.designation,
      contributionShare: a.contributionShare.toString(),
      assignedAt: a.assignedAt.toISOString(),
      endedAt: null,
      assignedByName: a.assignedBy.user.name,
    }));

  const assignmentHistory = record.assignments.map((a) => ({
    id: a.id,
    employeeId: a.employeeId,
    name: a.employee.user.name,
    email: a.employee.user.email,
    designation: a.employee.designation,
    contributionShare: a.contributionShare.toString(),
    assignedAt: a.assignedAt.toISOString(),
    endedAt: a.endedAt ? a.endedAt.toISOString() : null,
    assignedByName: a.assignedBy.user.name,
  }));

  return {
    ...base,
    assignees: activeAssignees,
    scopeItem: record.scopeItem,
    subtasks: record.subtasks.map((st) => ({
      id: st.id,
      taskCode: st.taskCode,
      title: st.title,
      weight: st.weight.toString(),
      progressPercent: st.progressPercent.toString(),
      deadline: st.deadline.toISOString().slice(0, 10),
      priority: st.priority,
      statusCode: st.status.code,
      statusName: st.status.name,
    })),
    assignmentHistory,
    comments: record.comments.map((c) => ({
      id: c.id,
      comment: c.comment,
      createdAt: c.createdAt.toISOString(),
      authorName: c.employee.user.name,
      authorDesignation: c.employee.designation,
    })),
    statusHistory: record.statusHistory.map((h) => ({
      id: h.id,
      oldStatusCode: h.oldStatus.code,
      oldStatusName: h.oldStatus.name,
      newStatusCode: h.newStatus.code,
      newStatusName: h.newStatus.name,
      remarks: h.remarks,
      changedAt: h.changedAt.toISOString(),
      changedByName: h.changedBy.user.name,
    })),
    deliverables: record.deliverables.map((d) => ({
      id: d.id,
      deliverableCode: d.deliverableCode,
      deliverableType: d.deliverableType,
      title: d.title,
      description: d.description,
      referenceUrl: d.referenceUrl,
      status: d.status,
      versionNumber: d.versionNumber,
      submittedAt: d.submittedAt.toISOString(),
      approvedAt: d.approvedAt ? d.approvedAt.toISOString() : null,
      submittedByName: d.submittedBy.user.name,
      reviews: d.reviews.map((r) => ({
        id: r.id,
        reviewType: r.reviewType,
        decision: r.decision,
        feedback: r.feedback,
        reviewedAt: r.reviewedAt.toISOString(),
        reviewerName: r.reviewer.user.name,
      })),
    })),
    updates: record.updates.map((u) => ({
      id: u.id,
      updateType: u.updateType,
      title: u.title,
      content: u.content,
      hasBlocker: u.hasBlocker,
      structuredData:
        u.structuredData && typeof u.structuredData === "object"
          ? (u.structuredData as Record<string, unknown>)
          : null,
      createdAt: u.createdAt.toISOString(),
      authorName: u.author.user.name,
      authorDesignation: u.author.designation,
    })),
  };
}

async function validateEligibleDevelopers(
  db: DbClientLike,
  assignments: Array<{ employeeId: string; contributionShare: number }>,
): Promise<Map<string, { id: string; userId: string; name: string }>> {
  const shareCheck = validateTaskContributionShares(assignments);
  if (!shareCheck.valid) {
    throw new BadRequestError(shareCheck.error ?? "Invalid developer contribution shares.");
  }

  const map = new Map<string, { id: string; userId: string; name: string }>();
  if (assignments.length === 0) return map;

  const employeeIds = assignments.map((a) => a.employeeId);
  const employees = await db.employee.findMany({
    where: {
      id: { in: employeeIds },
      isActive: true,
      user: { isActive: true },
    },
    select: {
      id: true,
      userId: true,
      user: {
        select: {
          name: true,
          userRoles: { select: { role: { select: { code: true } } } },
        },
      },
    },
  });

  if (employees.length !== employeeIds.length) {
    throw new BadRequestError("One or more selected employees are inactive or do not exist.");
  }

  for (const emp of employees) {
    const isDev = emp.user.userRoles.some((ur) => ur.role.code === "DEVELOPER");
    if (!isDev) {
      throw new BadRequestError(
        `${emp.user.name} must hold the DEVELOPER role to be assigned to a task.`,
      );
    }
    map.set(emp.id, { id: emp.id, userId: emp.userId, name: emp.user.name });
  }

  return map;
}

export async function listTasks(
  db: DbClientLike,
  ctx: ServiceContext,
  rawQuery: Partial<TaskListQueryInput> = {},
): Promise<PaginatedResult<TaskSummaryDto>> {
  const query = parseOrThrow(taskListQuerySchema, rawQuery);
  const result = await findPaginatedTasks(db, ctx.actor, {
    projectId: query.projectId,
    milestoneId: query.milestoneId,
    statusCode: query.statusCode,
    priority: query.priority,
    assignedToMeOnly: query.scope === "my",
    search: query.search,
    page: query.page,
    pageSize: query.pageSize,
  });

  return {
    items: result.items.map(toTaskSummaryDto),
    pagination: result.pagination,
  };
}

export async function getTaskDetail(
  db: DbClientLike,
  ctx: ServiceContext,
  rawTaskId: string,
): Promise<TaskDetailDto> {
  const taskId = parseOrThrow(idSchema, rawTaskId);
  await assertCanAccessTask(db, ctx.actor, taskId, {
    forMutation: false,
    ipAddress: ctx.ipAddress,
  });

  const record = await findTaskDetailById(db, taskId);
  if (!record) {
    throw new NotFoundError("Task not found.");
  }
  return toTaskDetailDto(record);
}

/**
 * Creates a task under a project (`assertCanManageProjectExecution`), optionally allocating dynamic
 * developer contribution shares (`SUM === 100%`), and recalculates weighted leaf-task project progress.
 */
export async function createTask(
  db: PrismaClient,
  ctx: ServiceContext,
  rawInput: CreateTaskInput,
): Promise<TaskDetailDto> {
  const input = parseOrThrow(createTaskSchema, rawInput);
  await assertCanManageProjectExecution(db, ctx.actor, input.projectId, {
    ipAddress: ctx.ipAddress,
  });

  if (!ctx.actor.employeeId) {
    throw new ForbiddenError("Active employee profile is required.");
  }

  const project = await db.project.findUnique({
    where: { id: input.projectId },
    select: { id: true, projectCode: true, status: true },
  });
  if (!project) {
    throw new NotFoundError("Project not found.");
  }
  if (project.status === "CANCELLED" || project.status === "DELIVERED") {
    throw new ConflictError(`Cannot create tasks on a project with status ${project.status}.`);
  }

  if (input.milestoneId) {
    const ms = await db.milestone.findFirst({
      where: { id: input.milestoneId, projectId: project.id },
      select: { id: true },
    });
    if (!ms) {
      throw new BadRequestError("Selected milestone does not belong to this project.");
    }
  }

  if (input.parentTaskId) {
    const parent = await db.task.findFirst({
      where: { id: input.parentTaskId, projectId: project.id },
      select: { id: true },
    });
    if (!parent) {
      throw new BadRequestError("Parent task does not belong to this project.");
    }
  }

  if (input.scopeItemId) {
    const scopeItem = await db.projectScopeItem.findFirst({
      where: { id: input.scopeItemId, scopeVersion: { projectId: project.id } },
      select: { id: true },
    });
    if (!scopeItem) {
      throw new BadRequestError("Selected scope item does not belong to this project.");
    }
  }

  const developerMap = await validateEligibleDevelopers(db, input.assignments);
  const todoStatus = await db.taskStatus.findUnique({
    where: { code: "TODO" },
    select: { id: true },
  });
  if (!todoStatus) {
    throw new NotFoundError("Seeded TODO task status is missing.");
  }

  const now = new Date();
  let createdTaskId: string | null = null;
  let queuedEmailIds: string[] = [];

  for (let attempt = 0; attempt < 3; attempt++) {
    const taskCode = generateTaskCode();
    try {
      const txOut = await runInTransaction(db, async (tx) => {
        const created = await tx.task.create({
          data: {
            taskCode,
            projectId: project.id,
            milestoneId: input.milestoneId ?? null,
            parentTaskId: input.parentTaskId ?? null,
            scopeItemId: input.scopeItemId ?? null,
            statusId: todoStatus.id,
            title: input.title,
            description: input.description,
            acceptanceCriteria: input.acceptanceCriteria,
            priority: input.priority,
            weight: input.weight,
            deadline: input.deadline,
            progressPercent: 0,
          },
          select: { id: true, taskCode: true, title: true },
        });

        if (input.assignments.length > 0) {
          await tx.taskAssignment.createMany({
            data: input.assignments.map((a) => ({
              taskId: created.id,
              employeeId: a.employeeId,
              assignedById: ctx.actor.employeeId!,
              contributionShare: a.contributionShare,
              assignedAt: now,
            })),
          });
        }

        await recalculateProjectProgressTx(tx, project.id);

        await tx.projectActivity.create({
          data: {
            projectId: project.id,
            actorId: ctx.actor.employeeId!,
            eventType: "TASK_CREATED",
            entityType: "TASK",
            entityId: created.id,
            description: `Created task ${created.taskCode} (${created.title}, weight ${input.weight}).`,
            createdAt: now,
          },
        });

        const assignEvents: NotificationDispatchEvent[] = [];
        for (const a of input.assignments) {
          const dev = developerMap.get(a.employeeId);
          if (!dev) continue;
          assignEvents.push({
            recipientUserIds: [dev.userId],
            actorUserId: ctx.actor.userId,
            projectId: project.id,
            eventType: "NEW_TASK_ASSIGNMENT",
            title: `New Task Assigned: ${created.taskCode}`,
            message: `You were assigned to task ${created.taskCode} (${created.title}) on ${project.projectCode} with ${a.contributionShare}% contribution share.`,
            entityType: "TASK",
            entityId: created.id,
            actionUrl: `/tasks/${created.id}`,
            dedupeKey: `create-assign`,
          });
        }
        const emitted = await emitNotificationEvents(tx, assignEvents);

        await writeSecurityAuditLog(tx, {
          actorId: ctx.actor.userId,
          entityType: "TASK",
          entityId: created.id,
          action: "TASK_CREATED",
          ipAddress: ctx.ipAddress,
          newValues: {
            taskCode: created.taskCode,
            projectId: project.id,
            weight: input.weight,
            assigneesCount: input.assignments.length,
          },
        });

        return { id: created.id, emailDeliveryIds: emitted.emailDeliveryIds };
      });
      createdTaskId = txOut.id;
      queuedEmailIds = txOut.emailDeliveryIds;
      break;
    } catch (error) {
      if (isPrismaUniqueViolation(error) && attempt < 2) {
        continue;
      }
      throw error;
    }
  }

  if (!createdTaskId) {
    throw new ConflictError("Unable to generate unique task code. Please retry.");
  }

  await dispatchQueuedEmailsSafely(db, queuedEmailIds);

  const loaded = await findTaskDetailById(db, createdTaskId);
  if (!loaded) throw new NotFoundError("Created task could not be loaded.");
  return toTaskDetailDto(loaded);
}

/**
 * Updates task structural properties (`title`, `description`, `milestoneId`, `weight`, `priority`, `deadline`)
 * under Project Manager authority and recalculates project progress if weight/parent changed.
 */
export async function updateTask(
  db: PrismaClient,
  ctx: ServiceContext,
  rawTaskId: string,
  rawInput: UpdateTaskInput,
): Promise<TaskDetailDto> {
  const taskId = parseOrThrow(idSchema, rawTaskId);
  const input = parseOrThrow(updateTaskSchema, rawInput);
  await assertCanAccessTask(db, ctx.actor, taskId, {
    forMutation: true,
    ipAddress: ctx.ipAddress,
  });

  if (!ctx.actor.employeeId) {
    throw new ForbiddenError("Active employee profile is required.");
  }

  const existing = await db.task.findUnique({
    where: { id: taskId },
    select: { id: true, taskCode: true, projectId: true, weight: true, parentTaskId: true },
  });
  if (!existing) throw new NotFoundError("Task not found.");

  if (input.parentTaskId) {
    if (input.parentTaskId === taskId) {
      throw new BadRequestError("A task cannot be its own parent.");
    }
    const parent = await db.task.findFirst({
      where: { id: input.parentTaskId, projectId: existing.projectId },
      select: { id: true },
    });
    if (!parent) {
      throw new BadRequestError("Parent task must belong to the same project.");
    }
  }

  if (input.milestoneId) {
    const ms = await db.milestone.findFirst({
      where: { id: input.milestoneId, projectId: existing.projectId },
      select: { id: true },
    });
    if (!ms) {
      throw new BadRequestError("Milestone must belong to the same project.");
    }
  }

  const now = new Date();
  await runInTransaction(db, async (tx) => {
    await tx.task.update({
      where: { id: taskId },
      data: {
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.acceptanceCriteria !== undefined
          ? { acceptanceCriteria: input.acceptanceCriteria }
          : {}),
        ...(input.priority !== undefined ? { priority: input.priority } : {}),
        ...(input.weight !== undefined ? { weight: input.weight } : {}),
        ...(input.deadline ? { deadline: input.deadline } : {}),
        ...(input.milestoneId !== undefined ? { milestoneId: input.milestoneId } : {}),
        ...(input.parentTaskId !== undefined ? { parentTaskId: input.parentTaskId } : {}),
      },
    });

    await recalculateProjectProgressTx(tx, existing.projectId);

    await tx.projectActivity.create({
      data: {
        projectId: existing.projectId,
        actorId: ctx.actor.employeeId!,
        eventType: "TASK_UPDATED",
        entityType: "TASK",
        entityId: taskId,
        description: `Updated task ${existing.taskCode}.`,
        createdAt: now,
      },
    });

    await writeSecurityAuditLog(tx, {
      actorId: ctx.actor.userId,
      entityType: "TASK",
      entityId: taskId,
      action: "TASK_UPDATED",
      ipAddress: ctx.ipAddress,
      oldValues: { weight: existing.weight.toString() },
      newValues: {
        ...(input.weight !== undefined ? { weight: input.weight } : {}),
        ...(input.priority !== undefined ? { priority: input.priority } : {}),
      },
    });
  });

  const loaded = await findTaskDetailById(db, taskId);
  if (!loaded) throw new NotFoundError("Updated task could not be loaded.");
  return toTaskDetailDto(loaded);
}

/**
 * Dynamically assigns/rebalances Developer contribution shares on a task (Project Manager authority).
 * Enforces:
 * - Only Project Manager on the task's project (or `system:manage`) can modify task developer percentages.
 * - Developers CANNOT assign or rebalance other developers.
 * - Active shares MUST satisfy `0 < share <= 100` and `SUM === 100.00%`, backed by both
 *   service validation and PostgreSQL's `DEFERRABLE INITIALLY DEFERRED` constraint trigger.
 * - Preserves full assignment history via `endedAt`.
 */
export async function assignTaskDevelopers(
  db: PrismaClient,
  ctx: ServiceContext,
  rawTaskId: string,
  rawInput: AssignTaskDevelopersInput,
): Promise<TaskDetailDto> {
  const taskId = parseOrThrow(idSchema, rawTaskId);
  const input = parseOrThrow(assignTaskDevelopersSchema, rawInput);

  await assertCanAccessTask(db, ctx.actor, taskId, {
    forMutation: true,
    ipAddress: ctx.ipAddress,
  });

  if (!ctx.actor.employeeId) {
    throw new ForbiddenError("Active employee profile is required.");
  }

  const developerMap = await validateEligibleDevelopers(db, input.assignments);
  const now = new Date();
  let queuedEmailIds: string[] = [];

  await runInTransaction(db, async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "tasks" WHERE "id" = ${taskId}::uuid FOR UPDATE`;

    const task = await tx.task.findUnique({
      where: { id: taskId },
      select: {
        id: true,
        taskCode: true,
        title: true,
        projectId: true,
        project: { select: { projectCode: true, status: true } },
        assignments: {
          where: { endedAt: null },
          select: {
            employeeId: true,
            contributionShare: true,
            employee: { select: { userId: true } },
          },
        },
      },
    });
    if (!task) throw new NotFoundError("Task not found.");
    if (task.project.status === "CANCELLED" || task.project.status === "DELIVERED") {
      throw new ConflictError(
        `Cannot alter task assignments on a project with status ${task.project.status}.`,
      );
    }

    await tx.taskAssignment.updateMany({
      where: { taskId, endedAt: null },
      data: { endedAt: now },
    });

    if (input.assignments.length > 0) {
      await tx.taskAssignment.createMany({
        data: input.assignments.map((a) => ({
          taskId,
          employeeId: a.employeeId,
          assignedById: ctx.actor.employeeId!,
          contributionShare: a.contributionShare,
          assignedAt: now,
        })),
      });
    }

    const summaryText =
      input.assignments.length === 0
        ? "Cleared active task developer assignments"
        : input.assignments
            .map((a) => `${developerMap.get(a.employeeId)?.name ?? a.employeeId}: ${a.contributionShare}%`)
            .join(", ");

    await tx.projectActivity.create({
      data: {
        projectId: task.projectId,
        actorId: ctx.actor.employeeId!,
        eventType: "TASK_ASSIGNED",
        entityType: "TASK",
        entityId: taskId,
        description: `Updated developer contribution split for ${task.taskCode} (${summaryText}).`,
        createdAt: now,
      },
    });

    const previousByEmpId = new Map(task.assignments.map((p) => [p.employeeId, p]));
    const newEmpIds = new Set(input.assignments.map((a) => a.employeeId));
    const changeKey = `${now.getTime()}`;
    const assignEvents: NotificationDispatchEvent[] = [];

    for (const a of input.assignments) {
      const dev = developerMap.get(a.employeeId);
      if (!dev) continue;
      const prev = previousByEmpId.get(a.employeeId);
      const isNew = !prev;
      const shareChanged = prev ? Number(prev.contributionShare) !== a.contributionShare : false;
      if (!isNew && !shareChanged) continue;

      assignEvents.push({
        recipientUserIds: [dev.userId],
        actorUserId: ctx.actor.userId,
        projectId: task.projectId,
        eventType: isNew ? "NEW_TASK_ASSIGNMENT" : "TASK_ASSIGNMENT_UPDATED",
        title: isNew
          ? `New Task Assigned: ${task.taskCode}`
          : `Task Allocation Updated: ${task.taskCode}`,
        message: `You are assigned to ${task.taskCode} (${task.title}) on ${task.project.projectCode} with ${a.contributionShare}% contribution share.`,
        entityType: "TASK",
        entityId: taskId,
        actionUrl: `/tasks/${taskId}`,
        dedupeKey: `alloc-${changeKey}`,
      });
    }

    for (const prev of task.assignments) {
      if (!newEmpIds.has(prev.employeeId)) {
        assignEvents.push({
          recipientUserIds: [prev.employee.userId],
          actorUserId: ctx.actor.userId,
          projectId: task.projectId,
          eventType: "TASK_ASSIGNMENT_REMOVED",
          title: `Task Assignment Removed: ${task.taskCode}`,
          message: `You are no longer assigned to ${task.taskCode} (${task.title}) on ${task.project.projectCode}.`,
          entityType: "TASK",
          entityId: taskId,
          actionUrl: `/tasks/${taskId}`,
          dedupeKey: `removed-${changeKey}`,
        });
      }
    }

    const emittedAssign = await emitNotificationEvents(tx, assignEvents);
    queuedEmailIds = emittedAssign.emailDeliveryIds;

    await writeSecurityAuditLog(tx, {
      actorId: ctx.actor.userId,
      entityType: "TASK",
      entityId: taskId,
      action: "TASK_ASSIGNED",
      ipAddress: ctx.ipAddress,
      oldValues: {
        previousAllocations: task.assignments.map((p) => ({
          employeeId: p.employeeId,
          share: p.contributionShare.toString(),
        })),
      },
      newValues: {
        newAllocations: input.assignments,
      },
    });
  });

  await dispatchQueuedEmailsSafely(db, queuedEmailIds);

  const loaded = await findTaskDetailById(db, taskId);
  if (!loaded) throw new NotFoundError("Task not found after updating assignments.");
  return toTaskDetailDto(loaded);
}

/**
 * Transitions task status & updates weighted leaf-task project progress atomically:
 * - Enforces Sales Brief verification before development execution starts (`IN_PROGRESS` / `SUBMITTED_UNDER_REVIEW`).
 * - Enforces `assertCanWorkOnTask` & role transition rules (Developers cannot approve or request revisions).
 * - Preserves `previousProgressPercent` when moving to `BLOCKED` (setting `progressPercent = 0`),
 *   and restores `previousProgressPercent` when returning from `BLOCKED` to `IN_PROGRESS` / `REVISION_REQUIRED`.
 */
export async function transitionTaskStatus(
  db: PrismaClient,
  ctx: ServiceContext,
  rawTaskId: string,
  rawInput: TransitionTaskStatusInput,
): Promise<TaskDetailDto> {
  const taskId = parseOrThrow(idSchema, rawTaskId);
  const input = parseOrThrow(transitionTaskStatusSchema, rawInput);

  const access = await assertCanWorkOnTask(db, ctx.actor, taskId, { ipAddress: ctx.ipAddress });
  if (!ctx.actor.employeeId) {
    throw new ForbiddenError("Active employee profile is required.");
  }

  const now = new Date();
  let transitionEmailIds: string[] = [];
  await runInTransaction(db, async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "tasks" WHERE "id" = ${taskId}::uuid FOR UPDATE`;

    const task = await tx.task.findUnique({
      where: { id: taskId },
      select: {
        id: true,
        taskCode: true,
        title: true,
        projectId: true,
        statusId: true,
        progressPercent: true,
        previousProgressPercent: true,
        startedAt: true,
        submittedAt: true,
        completedAt: true,
        status: { select: { id: true, code: true, name: true } },
        project: {
          select: {
            id: true,
            projectCode: true,
            status: true,
            verifiedSalesBriefId: true,
            assignments: {
              where: { endedAt: null, assignmentRole: "PROJECT_MANAGER" },
              select: { employee: { select: { userId: true } } },
            },
          },
        },
        assignments: {
          where: { endedAt: null },
          select: { employee: { select: { userId: true } } },
        },
      },
    });
    if (!task) throw new NotFoundError("Task not found.");
    if (task.project.status === "CANCELLED" || task.project.status === "DELIVERED") {
      throw new ConflictError(`Cannot change tasks on a project with status ${task.project.status}.`);
    }

    const fromCode = isCanonicalTaskStatusCode(task.status.code) ? task.status.code : "TODO";
    const toCode: CanonicalTaskStatusCode = input.statusCode;

    const transition = validateTaskStatusTransition({
      fromStatus: fromCode,
      toStatus: toCode,
      canManageTasks: access.canManageTasks,
    });
    if (!transition.allowed) {
      throw new ForbiddenError(transition.reason ?? "Invalid task status transition.");
    }

    if (
      !task.project.verifiedSalesBriefId &&
      (toCode === "IN_PROGRESS" || toCode === "SUBMITTED_UNDER_REVIEW")
    ) {
      throw new ConflictError(
        "Sales Manager must verify the latest Initial Client Sales Brief before development work starts.",
      );
    }

    const targetStatusRow = await tx.taskStatus.findUnique({
      where: { code: toCode },
      select: { id: true, name: true },
    });
    if (!targetStatusRow) {
      throw new NotFoundError(`Task status ${toCode} is not configured.`);
    }

    const currentProgress = Number(task.progressPercent.toString());
    let nextProgress = TASK_STATUS_PROGRESS_MAP[toCode];
    let nextPreviousProgress = task.previousProgressPercent
      ? Number(task.previousProgressPercent.toString())
      : null;
    let nextBlockerReason: string | null = null;

    if (toCode === "BLOCKED") {
      nextPreviousProgress = currentProgress;
      nextProgress = 0;
      nextBlockerReason = input.blockerReason ?? input.remarks ?? "Task blocked";
    } else if (fromCode === "BLOCKED") {
      if (toCode === "IN_PROGRESS" || toCode === "REVISION_REQUIRED") {
        nextProgress = nextPreviousProgress !== null && nextPreviousProgress > 0
          ? nextPreviousProgress
          : TASK_STATUS_PROGRESS_MAP[toCode];
      }
      nextPreviousProgress = null;
      nextBlockerReason = null;
    }

    await tx.task.update({
      where: { id: taskId },
      data: {
        statusId: targetStatusRow.id,
        progressPercent: nextProgress,
        previousProgressPercent: nextPreviousProgress,
        blockerReason: nextBlockerReason,
        ...(toCode === "IN_PROGRESS" && !task.startedAt ? { startedAt: now } : {}),
        ...(toCode === "SUBMITTED_UNDER_REVIEW" ? { submittedAt: now } : {}),
        ...(toCode === "APPROVED_COMPLETED" ? { completedAt: now } : {}),
      },
    });

    await tx.taskStatusHistory.create({
      data: {
        taskId,
        changedById: ctx.actor.employeeId!,
        oldStatusId: task.statusId,
        newStatusId: targetStatusRow.id,
        remarks: input.blockerReason ?? input.remarks,
        changedAt: now,
      },
    });

    if (
      (task.project.status === "LAUNCHED" || task.project.status === "ASSIGNED") &&
      (toCode === "IN_PROGRESS" || toCode === "SUBMITTED_UNDER_REVIEW")
    ) {
      await tx.project.update({
        where: { id: task.projectId },
        data: { status: "IN_PROGRESS" },
      });
      await tx.projectStatusHistory.create({
        data: {
          projectId: task.projectId,
          changedById: ctx.actor.employeeId!,
          oldStatus: task.project.status,
          newStatus: "IN_PROGRESS",
          reason: `Development started on task ${task.taskCode}`,
          changedAt: now,
        },
      });
    }

    const updatedProjectProgress = await recalculateProjectProgressTx(tx, task.projectId);

    await tx.projectActivity.create({
      data: {
        projectId: task.projectId,
        actorId: ctx.actor.employeeId!,
        eventType: "TASK_STATUS_CHANGED",
        entityType: "TASK",
        entityId: taskId,
        description: `${task.taskCode} moved ${fromCode} -> ${toCode} (task ${nextProgress}%, project ${updatedProjectProgress}%).`,
        createdAt: now,
      },
    });

    // Notify PM on submission/blocker; notify Developers on revision/approval
    const transitionEvents: NotificationDispatchEvent[] = [];
    if (toCode === "SUBMITTED_UNDER_REVIEW" || toCode === "BLOCKED") {
      transitionEvents.push({
        recipientUserIds: task.project.assignments.map((pm) => pm.employee.userId),
        actorUserId: ctx.actor.userId,
        projectId: task.projectId,
        eventType: toCode === "SUBMITTED_UNDER_REVIEW" ? "TASK_SUBMITTED" : "TASK_BLOCKED",
        title:
          toCode === "SUBMITTED_UNDER_REVIEW"
            ? `Task Submitted for Review: ${task.taskCode}`
            : `Task Blocked: ${task.taskCode}`,
        message:
          toCode === "SUBMITTED_UNDER_REVIEW"
            ? `${task.taskCode} (${task.title}) on ${task.project.projectCode} was submitted for PM review.`
            : `${task.taskCode} (${task.title}) was flagged BLOCKED: ${nextBlockerReason}.`,
        entityType: "TASK",
        entityId: taskId,
        actionUrl: `/tasks/${taskId}`,
        dedupeKey: `status-${fromCode}-${toCode}-${now.getTime()}`,
      });
    } else if (toCode === "APPROVED_COMPLETED" || toCode === "REVISION_REQUIRED") {
      transitionEvents.push({
        recipientUserIds: task.assignments.map((dev) => dev.employee.userId),
        actorUserId: ctx.actor.userId,
        projectId: task.projectId,
        eventType: toCode === "APPROVED_COMPLETED" ? "TASK_APPROVED" : "TASK_REVISION_REQUIRED",
        title:
          toCode === "APPROVED_COMPLETED"
            ? `Task Approved: ${task.taskCode}`
            : `Revision Requested: ${task.taskCode}`,
        message:
          toCode === "APPROVED_COMPLETED"
            ? `Task ${task.taskCode} (${task.title}) was approved (100%).`
            : `Revision requested on ${task.taskCode}: ${input.remarks ?? "Review comments added."}`,
        entityType: "TASK",
        entityId: taskId,
        actionUrl: `/tasks/${taskId}`,
        dedupeKey: `status-${fromCode}-${toCode}-${now.getTime()}`,
      });
    }

    const emittedTransition = await emitNotificationEvents(tx, transitionEvents);
    transitionEmailIds = emittedTransition.emailDeliveryIds;

    await writeSecurityAuditLog(tx, {
      actorId: ctx.actor.userId,
      entityType: "TASK",
      entityId: taskId,
      action: "TASK_STATUS_CHANGED",
      ipAddress: ctx.ipAddress,
      oldValues: { statusCode: fromCode, progressPercent: currentProgress },
      newValues: {
        statusCode: toCode,
        progressPercent: nextProgress,
        projectProgressPercent: updatedProjectProgress,
      },
    });
  });

  await dispatchQueuedEmailsSafely(db, transitionEmailIds);

  const loaded = await findTaskDetailById(db, taskId);
  if (!loaded) throw new NotFoundError("Updated task could not be loaded.");
  return toTaskDetailDto(loaded);
}

/**
 * Adds a comment / work note on a task (`assertCanWorkOnTask` or project read access for PM/Sales).
 */
export async function addTaskComment(
  db: PrismaClient,
  ctx: ServiceContext,
  rawTaskId: string,
  rawInput: CreateTaskCommentInput,
): Promise<TaskDetailDto> {
  const taskId = parseOrThrow(idSchema, rawTaskId);
  const input = parseOrThrow(createTaskCommentSchema, rawInput);

  await assertCanWorkOnTask(db, ctx.actor, taskId, { ipAddress: ctx.ipAddress });
  if (!ctx.actor.employeeId) {
    throw new ForbiddenError("Active employee profile is required.");
  }

  const task = await db.task.findUnique({
    where: { id: taskId },
    select: { id: true, projectId: true, taskCode: true, title: true },
  });
  if (!task) throw new NotFoundError("Task not found.");

  const now = new Date();
  await runInTransaction(db, async (tx) => {
    const comment = await tx.taskComment.create({
      data: {
        taskId,
        employeeId: ctx.actor.employeeId!,
        comment: input.comment,
      },
      select: { id: true },
    });

    await tx.projectActivity.create({
      data: {
        projectId: task.projectId,
        actorId: ctx.actor.employeeId!,
        eventType: "TASK_COMMENT_ADDED",
        entityType: "TASK",
        entityId: taskId,
        description: `Commented on ${task.taskCode}: ${input.comment.slice(0, 140)}`,
        createdAt: now,
      },
    });

    const [taskDevIds, pmIds] = await Promise.all([
      getTaskAssignedUserIds(tx, taskId),
      getProjectAssignedUserIds(tx, task.projectId, ["PROJECT_MANAGER"]),
    ]);
    await emitNotificationEvents(tx, [
      {
        recipientUserIds: [...taskDevIds, ...pmIds],
        actorUserId: ctx.actor.userId,
        projectId: task.projectId,
        eventType: "TASK_COMMENT_ADDED",
        title: `New Comment on ${task.taskCode}`,
        message: `${ctx.actor.name} commented on ${task.taskCode} (${task.title}).`,
        entityType: "TASK",
        entityId: taskId,
        actionUrl: `/tasks/${taskId}`,
        dedupeKey: `comment-${comment.id}`,
      },
    ]);

    await writeSecurityAuditLog(tx, {
      actorId: ctx.actor.userId,
      entityType: "TASK_COMMENT",
      entityId: comment.id,
      action: "TASK_COMMENT_ADDED",
      ipAddress: ctx.ipAddress,
      newValues: { taskId, projectId: task.projectId },
    });
  });

  const loaded = await findTaskDetailById(db, taskId);
  if (!loaded) throw new NotFoundError("Task not found.");
  return toTaskDetailDto(loaded);
}

export function canActorManageTaskStructure(
  actor: Parameters<typeof hasPermission>[0],
): boolean {
  return hasPermission(actor, PERMISSION_CODES.TASKS_MANAGE);
}
