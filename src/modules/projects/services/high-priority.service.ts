import "server-only";
import type { PrismaClient } from "@/generated/prisma/client";
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from "@/lib/errors";
import { idSchema, parseOrThrow } from "@/lib/validations";
import {
  dispatchQueuedEmailsSafely,
  emitNotificationEvents,
} from "@/modules/notifications/services/notification-dispatcher.service";
import {
  getActiveUserIdsWithPermission,
  getProjectAssignedUserIds,
} from "@/modules/notifications/services/notification-recipients.service";
import { writeSecurityAuditLog } from "@/server/auth";
import {
  assertCanAcknowledgeProjectHighPriority,
  assertCanEscalateProjectHighPriority,
  assertCanResolveProjectHighPriority,
  PERMISSION_CODES,
} from "@/server/security";
import { runInTransaction, type ServiceContext } from "@/server/services/base-service";
import type { ProjectDetailDto } from "../types/project.types";
import {
  acknowledgeHighPrioritySchema,
  escalateHighPrioritySchema,
  resolveHighPrioritySchema,
  type AcknowledgeHighPriorityInput,
  type EscalateHighPriorityInput,
  type ResolveHighPriorityInput,
} from "../validators/project.validators";
import { getProjectDetail } from "./project.service";

/**
 * Escalates a project to `HIGH` priority with a mandatory escalation reason.
 * Creates an `ACTIVE` `ProjectHighPriorityCase`, requires Developer acknowledgement,
 * surfaces the project on the Dashboard High Priority block, and triggers daily reminders.
 */
export async function escalateProjectHighPriority(
  db: PrismaClient,
  ctx: ServiceContext,
  rawProjectId: string,
  rawInput: EscalateHighPriorityInput,
): Promise<ProjectDetailDto> {
  const projectId = parseOrThrow(idSchema, rawProjectId);
  const input = parseOrThrow(escalateHighPrioritySchema, rawInput);
  await assertCanEscalateProjectHighPriority(db, ctx.actor, projectId, {
    ipAddress: ctx.ipAddress,
  });

  if (!ctx.actor.employeeId) {
    throw new ForbiddenError("Active employee profile is required.");
  }

  const now = new Date();
  let queuedEmailIds: string[] = [];

  await runInTransaction(db, async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "projects" WHERE "id" = ${projectId}::uuid FOR UPDATE`;

    const project = await tx.project.findUnique({
      where: { id: projectId },
      select: {
        id: true,
        projectCode: true,
        title: true,
        priority: true,
        status: true,
      },
    });
    if (!project) {
      throw new NotFoundError("Project not found.");
    }
    if (project.status === "DELIVERED" || project.status === "CANCELLED") {
      throw new ConflictError(
        `Cannot escalate a project with status ${project.status} to High Priority.`,
      );
    }

    const existingActive = await tx.projectHighPriorityCase.findFirst({
      where: { projectId, status: "ACTIVE" },
      select: { id: true },
    });
    if (existingActive) {
      throw new ConflictError(
        "This project already has an active unresolved High Priority escalation.",
      );
    }

    const previousPriority =
      project.priority === "HIGH" || project.priority === "URGENT"
        ? "MEDIUM"
        : project.priority;

    await tx.project.update({
      where: { id: projectId },
      data: { priority: "HIGH" },
    });

    await tx.projectPriorityHistory.create({
      data: {
        projectId,
        changedById: ctx.actor.employeeId!,
        oldPriority: project.priority,
        newPriority: "HIGH",
        reason: input.reason,
        changedAt: now,
      },
    });

    const escalation = await tx.projectHighPriorityCase.create({
      data: {
        projectId,
        escalatedById: ctx.actor.employeeId!,
        reason: input.reason,
        previousPriority,
        escalatedPriority: "HIGH",
        status: "ACTIVE",
        escalatedAt: now,
      },
      select: { id: true },
    });

    await tx.projectActivity.create({
      data: {
        projectId,
        actorId: ctx.actor.employeeId!,
        eventType: "HIGH_PRIORITY_ESCALATED",
        entityType: "PROJECT_HIGH_PRIORITY_CASE",
        entityId: escalation.id,
        description: `Escalated ${project.projectCode} to HIGH priority. Reason: ${input.reason}`,
        createdAt: now,
      },
    });

    const [assignedUserIds, adminUserIds] = await Promise.all([
      getProjectAssignedUserIds(tx, projectId),
      getActiveUserIdsWithPermission(tx, PERMISSION_CODES.SYSTEM_MANAGE),
    ]);

    const emitted = await emitNotificationEvents(tx, [
      {
        recipientUserIds: [...assignedUserIds, ...adminUserIds],
        actorUserId: ctx.actor.userId,
        projectId,
        eventType: "HIGH_PRIORITY_ESCALATED",
        title: `High Priority Escalated: ${project.projectCode}`,
        message: `${ctx.actor.name} escalated ${project.projectCode} (${project.title}) to HIGH priority. Reason: ${input.reason}. Assigned developers: please acknowledge on the project page.`,
        entityType: "PROJECT_HIGH_PRIORITY_CASE",
        entityId: escalation.id,
        actionUrl: `/projects/${projectId}`,
        dedupeKey: `escalate-${escalation.id}`,
      },
    ]);
    queuedEmailIds = emitted.emailDeliveryIds;

    await writeSecurityAuditLog(tx, {
      actorId: ctx.actor.userId,
      entityType: "PROJECT_HIGH_PRIORITY_CASE",
      entityId: escalation.id,
      action: "PROJECT_HIGH_PRIORITY_ESCALATED",
      ipAddress: ctx.ipAddress,
      oldValues: { priority: project.priority },
      newValues: {
        priority: "HIGH",
        reason: input.reason,
        previousPriority,
      },
    });
  });

  await dispatchQueuedEmailsSafely(db, queuedEmailIds);
  return getProjectDetail(db, ctx, projectId);
}

/**
 * Records an assigned Developer's explicit acknowledgement of an active High Priority escalation.
 */
export async function acknowledgeProjectHighPriority(
  db: PrismaClient,
  ctx: ServiceContext,
  rawProjectId: string,
  rawInput: AcknowledgeHighPriorityInput = {},
): Promise<ProjectDetailDto> {
  const projectId = parseOrThrow(idSchema, rawProjectId);
  const input = parseOrThrow(acknowledgeHighPrioritySchema, rawInput);
  await assertCanAcknowledgeProjectHighPriority(db, ctx.actor, projectId, {
    ipAddress: ctx.ipAddress,
  });

  if (!ctx.actor.employeeId) {
    throw new ForbiddenError("Active employee profile is required.");
  }

  const now = new Date();
  let queuedEmailIds: string[] = [];

  await runInTransaction(db, async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "projects" WHERE "id" = ${projectId}::uuid FOR UPDATE`;

    const activeCase = await tx.projectHighPriorityCase.findFirst({
      where: { projectId, status: "ACTIVE" },
      select: {
        id: true,
        escalatedBy: { select: { userId: true } },
        project: { select: { projectCode: true, title: true } },
      },
    });
    if (!activeCase) {
      throw new NotFoundError("No active High Priority escalation found for this project.");
    }

    const alreadyAcked = await tx.projectHighPriorityAcknowledgement.findUnique({
      where: {
        escalationId_employeeId: {
          escalationId: activeCase.id,
          employeeId: ctx.actor.employeeId!,
        },
      },
      select: { id: true },
    });
    if (alreadyAcked) {
      throw new ConflictError("You have already acknowledged this High Priority escalation.");
    }

    const ack = await tx.projectHighPriorityAcknowledgement.create({
      data: {
        escalationId: activeCase.id,
        employeeId: ctx.actor.employeeId!,
        note: input.note ?? null,
        acknowledgedAt: now,
      },
      select: { id: true },
    });

    await tx.projectActivity.create({
      data: {
        projectId,
        actorId: ctx.actor.employeeId!,
        eventType: "HIGH_PRIORITY_ACKNOWLEDGED",
        entityType: "PROJECT_HIGH_PRIORITY_ACKNOWLEDGEMENT",
        entityId: ack.id,
        description: `${ctx.actor.name} acknowledged High Priority escalation${input.note ? `: ${input.note}` : "."}`,
        createdAt: now,
      },
    });

    const [assignedUserIds, adminUserIds] = await Promise.all([
      getProjectAssignedUserIds(tx, projectId),
      getActiveUserIdsWithPermission(tx, PERMISSION_CODES.SYSTEM_MANAGE),
    ]);

    const emitted = await emitNotificationEvents(tx, [
      {
        recipientUserIds: [
          ...assignedUserIds,
          ...adminUserIds,
          activeCase.escalatedBy.userId,
        ],
        actorUserId: ctx.actor.userId,
        projectId,
        eventType: "HIGH_PRIORITY_ACKNOWLEDGED",
        title: `High Priority Acknowledged: ${activeCase.project.projectCode}`,
        message: `${ctx.actor.name} acknowledged the High Priority escalation on ${activeCase.project.projectCode} (${activeCase.project.title})${input.note ? ` — "${input.note}"` : "."}`,
        entityType: "PROJECT_HIGH_PRIORITY_CASE",
        entityId: activeCase.id,
        actionUrl: `/projects/${projectId}`,
        dedupeKey: `ack-${activeCase.id}-${ctx.actor.employeeId}`,
      },
    ]);
    queuedEmailIds = emitted.emailDeliveryIds;

    await writeSecurityAuditLog(tx, {
      actorId: ctx.actor.userId,
      entityType: "PROJECT_HIGH_PRIORITY_ACKNOWLEDGEMENT",
      entityId: ack.id,
      action: "PROJECT_HIGH_PRIORITY_ACKNOWLEDGED",
      ipAddress: ctx.ipAddress,
      newValues: {
        escalationId: activeCase.id,
        note: input.note ?? null,
      },
    });
  });

  await dispatchQueuedEmailsSafely(db, queuedEmailIds);
  return getProjectDetail(db, ctx, projectId);
}

/**
 * Resolves an active High Priority escalation (`SALES_MEMBER`, `SALES_MANAGER`, or `ADMIN_CEO`).
 * Records which developer solved the issue (`solvedByDeveloperId`) and how (`resolutionSummary`),
 * restores project priority, and removes the project from the Dashboard High Priority block.
 */
export async function resolveProjectHighPriority(
  db: PrismaClient,
  ctx: ServiceContext,
  rawProjectId: string,
  rawInput: ResolveHighPriorityInput,
): Promise<ProjectDetailDto> {
  const projectId = parseOrThrow(idSchema, rawProjectId);
  const input = parseOrThrow(resolveHighPrioritySchema, rawInput);
  await assertCanResolveProjectHighPriority(db, ctx.actor, projectId, {
    ipAddress: ctx.ipAddress,
  });

  if (!ctx.actor.employeeId) {
    throw new ForbiddenError("Active employee profile is required.");
  }

  const solver = await db.employee.findUnique({
    where: { id: input.solvedByDeveloperId },
    select: {
      id: true,
      isActive: true,
      designation: true,
      user: { select: { id: true, name: true, isActive: true } },
    },
  });
  if (!solver || !solver.isActive || !solver.user.isActive) {
    throw new BadRequestError("Selected resolving developer must be an active employee.");
  }

  const now = new Date();
  let queuedEmailIds: string[] = [];

  await runInTransaction(db, async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "projects" WHERE "id" = ${projectId}::uuid FOR UPDATE`;

    const activeCase = await tx.projectHighPriorityCase.findFirst({
      where: { projectId, status: "ACTIVE" },
      select: {
        id: true,
        previousPriority: true,
        reason: true,
        project: {
          select: {
            projectCode: true,
            title: true,
            priority: true,
          },
        },
      },
    });
    if (!activeCase) {
      throw new NotFoundError("No active High Priority escalation found to resolve.");
    }

    const nextPriority =
      input.postResolutionPriority ??
      (activeCase.previousPriority === "LOW" ? "LOW" : "MEDIUM");

    await tx.projectHighPriorityCase.update({
      where: { id: activeCase.id },
      data: {
        status: "RESOLVED",
        resolvedById: ctx.actor.employeeId!,
        solvedByDeveloperId: solver.id,
        resolutionSummary: input.resolutionSummary,
        resolvedAt: now,
      },
    });

    await tx.project.update({
      where: { id: projectId },
      data: { priority: nextPriority },
    });

    await tx.projectPriorityHistory.create({
      data: {
        projectId,
        changedById: ctx.actor.employeeId!,
        oldPriority: activeCase.project.priority,
        newPriority: nextPriority,
        reason: `Resolved by ${solver.user.name}: ${input.resolutionSummary}`,
        changedAt: now,
      },
    });

    await tx.projectActivity.create({
      data: {
        projectId,
        actorId: ctx.actor.employeeId!,
        eventType: "HIGH_PRIORITY_RESOLVED",
        entityType: "PROJECT_HIGH_PRIORITY_CASE",
        entityId: activeCase.id,
        description: `Resolved High Priority on ${activeCase.project.projectCode}. Solved by ${solver.user.name}: ${input.resolutionSummary}`,
        createdAt: now,
      },
    });

    const [assignedUserIds, adminUserIds] = await Promise.all([
      getProjectAssignedUserIds(tx, projectId),
      getActiveUserIdsWithPermission(tx, PERMISSION_CODES.SYSTEM_MANAGE),
    ]);

    const emitted = await emitNotificationEvents(tx, [
      {
        recipientUserIds: [...assignedUserIds, ...adminUserIds, solver.user.id],
        actorUserId: ctx.actor.userId,
        projectId,
        eventType: "HIGH_PRIORITY_RESOLVED",
        title: `High Priority Resolved: ${activeCase.project.projectCode}`,
        message: `${ctx.actor.name} marked High Priority resolved on ${activeCase.project.projectCode} (${activeCase.project.title}). Solved by ${solver.user.name} (${solver.designation}): ${input.resolutionSummary}`,
        entityType: "PROJECT_HIGH_PRIORITY_CASE",
        entityId: activeCase.id,
        actionUrl: `/projects/${projectId}`,
        dedupeKey: `resolve-${activeCase.id}`,
      },
    ]);
    queuedEmailIds = emitted.emailDeliveryIds;

    await writeSecurityAuditLog(tx, {
      actorId: ctx.actor.userId,
      entityType: "PROJECT_HIGH_PRIORITY_CASE",
      entityId: activeCase.id,
      action: "PROJECT_HIGH_PRIORITY_RESOLVED",
      ipAddress: ctx.ipAddress,
      oldValues: {
        status: "ACTIVE",
        priority: activeCase.project.priority,
      },
      newValues: {
        status: "RESOLVED",
        priority: nextPriority,
        solvedByDeveloperId: solver.id,
        solvedByDeveloperName: solver.user.name,
        resolutionSummary: input.resolutionSummary,
      },
    });
  });

  await dispatchQueuedEmailsSafely(db, queuedEmailIds);
  return getProjectDetail(db, ctx, projectId);
}
