import "server-only";
import type { PrismaClient } from "@/generated/prisma/client";
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from "@/lib/errors";
import { idSchema, parseOrThrow } from "@/lib/validations";
import { calculateWeightedProjectProgress } from "@/modules/projects/validators/project-lifecycle";
import { writeSecurityAuditLog } from "@/server/auth";
import {
  findMilestoneDetailById,
  findPaginatedMilestones,
  type DbClientLike,
  type MilestoneSummaryRecord,
  type PaginatedResult,
} from "@/server/repositories";
import { assertCanAccessProject, assertCanManageProjectExecution } from "@/server/security";
import { runInTransaction, type ServiceContext } from "@/server/services/base-service";
import type { MilestoneDto } from "../types/milestone.types";
import {
  createMilestoneSchema,
  milestoneListQuerySchema,
  reorderMilestonesSchema,
  updateMilestoneSchema,
  type CreateMilestoneInput,
  type MilestoneListQueryInput,
  type ReorderMilestonesInput,
  type UpdateMilestoneInput,
} from "../validators/milestone.validators";

function toMilestoneDto(record: MilestoneSummaryRecord): MilestoneDto {
  const progressPercent = calculateWeightedProjectProgress(
    record.tasks.map((t) => ({
      id: t.id,
      parentTaskId: t.parentTaskId,
      weight: t.weight.toString(),
      progressPercent: t.progressPercent.toString(),
    })),
  );

  return {
    id: record.id,
    projectId: record.projectId,
    projectCode: record.project.projectCode,
    projectTitle: record.project.title,
    title: record.title,
    description: record.description,
    startDate: record.startDate.toISOString().slice(0, 10),
    deadline: record.deadline.toISOString().slice(0, 10),
    status: record.status,
    displayOrder: record.displayOrder,
    tasksCount: record._count.tasks,
    progressPercent,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
    tasks: record.tasks.map((t) => ({
      id: t.id,
      taskCode: t.taskCode,
      title: t.title,
      parentTaskId: t.parentTaskId,
      weight: t.weight.toString(),
      progressPercent: t.progressPercent.toString(),
      deadline: t.deadline.toISOString().slice(0, 10),
      priority: t.priority,
      statusCode: t.status.code,
      statusName: t.status.name,
    })),
  };
}

export async function listMilestones(
  db: DbClientLike,
  ctx: ServiceContext,
  rawQuery: Partial<MilestoneListQueryInput> = {},
): Promise<PaginatedResult<MilestoneDto>> {
  const query = parseOrThrow(milestoneListQuerySchema, rawQuery);
  if (query.projectId) {
    await assertCanAccessProject(db, ctx.actor, query.projectId, { ipAddress: ctx.ipAddress });
  }

  const result = await findPaginatedMilestones(db, ctx.actor, {
    projectId: query.projectId,
    status: query.status,
    search: query.search,
    page: query.page,
    pageSize: query.pageSize,
  });

  return {
    items: result.items.map(toMilestoneDto),
    pagination: result.pagination,
  };
}

export async function getMilestoneDetail(
  db: DbClientLike,
  ctx: ServiceContext,
  rawMilestoneId: string,
): Promise<MilestoneDto> {
  const milestoneId = parseOrThrow(idSchema, rawMilestoneId);
  const existing = await findMilestoneDetailById(db, milestoneId);
  if (!existing) {
    throw new NotFoundError("Milestone not found.");
  }

  await assertCanAccessProject(db, ctx.actor, existing.projectId, { ipAddress: ctx.ipAddress });
  return toMilestoneDto(existing);
}

export async function createMilestone(
  db: PrismaClient,
  ctx: ServiceContext,
  rawInput: CreateMilestoneInput,
): Promise<MilestoneDto> {
  const input = parseOrThrow(createMilestoneSchema, rawInput);
  await assertCanManageProjectExecution(db, ctx.actor, input.projectId, {
    ipAddress: ctx.ipAddress,
  });

  if (!ctx.actor.employeeId) {
    throw new ForbiddenError("Active employee profile is required.");
  }

  const project = await db.project.findUnique({
    where: { id: input.projectId },
    select: {
      id: true,
      status: true,
      milestones: {
        orderBy: [{ displayOrder: "desc" }],
        take: 1,
        select: { displayOrder: true },
      },
    },
  });
  if (!project) {
    throw new NotFoundError("Project not found.");
  }
  if (project.status === "CANCELLED" || project.status === "DELIVERED") {
    throw new ConflictError(`Cannot add milestones to a project with status ${project.status}.`);
  }

  const nextOrder = input.displayOrder ?? (project.milestones[0]?.displayOrder ?? 0) + 1;
  const now = new Date();

  const createdId = await runInTransaction(db, async (tx) => {
    const ms = await tx.milestone.create({
      data: {
        projectId: project.id,
        title: input.title,
        description: input.description,
        startDate: input.startDate,
        deadline: input.deadline,
        status: input.status,
        displayOrder: nextOrder,
      },
      select: { id: true, title: true },
    });

    await tx.projectActivity.create({
      data: {
        projectId: project.id,
        actorId: ctx.actor.employeeId!,
        eventType: "MILESTONE_CREATED",
        entityType: "MILESTONE",
        entityId: ms.id,
        description: `Created milestone "${ms.title}" (order #${nextOrder}).`,
        createdAt: now,
      },
    });

    await writeSecurityAuditLog(tx, {
      actorId: ctx.actor.userId,
      entityType: "MILESTONE",
      entityId: ms.id,
      action: "MILESTONE_CREATED",
      ipAddress: ctx.ipAddress,
      newValues: { projectId: project.id, title: ms.title, displayOrder: nextOrder },
    });

    return ms.id;
  });

  const loaded = await findMilestoneDetailById(db, createdId);
  if (!loaded) throw new NotFoundError("Created milestone could not be loaded.");
  return toMilestoneDto(loaded);
}

export async function updateMilestone(
  db: PrismaClient,
  ctx: ServiceContext,
  rawMilestoneId: string,
  rawInput: UpdateMilestoneInput,
): Promise<MilestoneDto> {
  const milestoneId = parseOrThrow(idSchema, rawMilestoneId);
  const input = parseOrThrow(updateMilestoneSchema, rawInput);

  const existing = await db.milestone.findUnique({
    where: { id: milestoneId },
    select: {
      id: true,
      projectId: true,
      title: true,
      startDate: true,
      deadline: true,
      status: true,
      displayOrder: true,
      project: { select: { status: true } },
    },
  });
  if (!existing) {
    throw new NotFoundError("Milestone not found.");
  }

  await assertCanManageProjectExecution(db, ctx.actor, existing.projectId, {
    ipAddress: ctx.ipAddress,
  });

  if (!ctx.actor.employeeId) {
    throw new ForbiddenError("Active employee profile is required.");
  }
  if (existing.project.status === "CANCELLED" || existing.project.status === "DELIVERED") {
    throw new ConflictError(
      `Cannot update milestones on a project with status ${existing.project.status}.`,
    );
  }

  const nextStart = input.startDate ?? existing.startDate;
  const nextDeadline = input.deadline ?? existing.deadline;
  if (nextDeadline.getTime() < nextStart.getTime()) {
    throw new BadRequestError("Milestone deadline cannot be earlier than start date.");
  }

  const now = new Date();
  await runInTransaction(db, async (tx) => {
    await tx.milestone.update({
      where: { id: milestoneId },
      data: {
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.startDate ? { startDate: input.startDate } : {}),
        ...(input.deadline ? { deadline: input.deadline } : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
        ...(input.displayOrder !== undefined ? { displayOrder: input.displayOrder } : {}),
      },
    });

    await tx.projectActivity.create({
      data: {
        projectId: existing.projectId,
        actorId: ctx.actor.employeeId!,
        eventType: "MILESTONE_UPDATED",
        entityType: "MILESTONE",
        entityId: milestoneId,
        description: `Updated milestone "${input.title ?? existing.title}" (${input.status ?? existing.status}).`,
        createdAt: now,
      },
    });

    await writeSecurityAuditLog(tx, {
      actorId: ctx.actor.userId,
      entityType: "MILESTONE",
      entityId: milestoneId,
      action: "MILESTONE_UPDATED",
      ipAddress: ctx.ipAddress,
      oldValues: { status: existing.status, displayOrder: existing.displayOrder },
      newValues: {
        status: input.status ?? existing.status,
        displayOrder: input.displayOrder ?? existing.displayOrder,
      },
    });
  });

  const loaded = await findMilestoneDetailById(db, milestoneId);
  if (!loaded) throw new NotFoundError("Updated milestone could not be loaded.");
  return toMilestoneDto(loaded);
}

export async function reorderMilestones(
  db: PrismaClient,
  ctx: ServiceContext,
  rawInput: ReorderMilestonesInput,
): Promise<MilestoneDto[]> {
  const input = parseOrThrow(reorderMilestonesSchema, rawInput);
  await assertCanManageProjectExecution(db, ctx.actor, input.projectId, {
    ipAddress: ctx.ipAddress,
  });

  if (!ctx.actor.employeeId) {
    throw new ForbiddenError("Active employee profile is required.");
  }

  const projectMilestones = await db.milestone.findMany({
    where: { projectId: input.projectId },
    select: { id: true },
  });
  const validSet = new Set(projectMilestones.map((m) => m.id));
  for (const id of input.orderedMilestoneIds) {
    if (!validSet.has(id)) {
      throw new BadRequestError("One or more milestones do not belong to the target project.");
    }
  }

  const now = new Date();
  await runInTransaction(db, async (tx) => {
    for (let idx = 0; idx < input.orderedMilestoneIds.length; idx++) {
      await tx.milestone.update({
        where: { id: input.orderedMilestoneIds[idx]! },
        data: { displayOrder: idx + 1 },
      });
    }

    await tx.projectActivity.create({
      data: {
        projectId: input.projectId,
        actorId: ctx.actor.employeeId!,
        eventType: "MILESTONE_REORDERED",
        entityType: "PROJECT",
        entityId: input.projectId,
        description: `Reordered ${input.orderedMilestoneIds.length} project milestones.`,
        createdAt: now,
      },
    });

    await writeSecurityAuditLog(tx, {
      actorId: ctx.actor.userId,
      entityType: "PROJECT",
      entityId: input.projectId,
      action: "MILESTONE_REORDERED",
      ipAddress: ctx.ipAddress,
      newValues: { orderedMilestoneIds: input.orderedMilestoneIds },
    });
  });

  const list = await findPaginatedMilestones(db, ctx.actor, {
    projectId: input.projectId,
    page: 1,
    pageSize: 100,
  });
  return list.items.map(toMilestoneDto);
}
