import "server-only";
import type { PrismaClient } from "@/generated/prisma/client";
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from "@/lib/errors";
import { idSchema, parseOrThrow } from "@/lib/validations";
import {
  dispatchQueuedEmailsSafely,
  emitNotificationEvents,
} from "@/modules/notifications/services/notification-dispatcher.service";
import { getProjectAssignedUserIds } from "@/modules/notifications/services/notification-recipients.service";
import { writeSecurityAuditLog } from "@/server/auth";
import {
  findActiveAssignableEmployees,
  findProjectDetailById,
  recalculateProjectProgressTx,
} from "@/server/repositories";
import {
  assertCanManageProjectExecution,
  assertCanRequestScopeChange,
} from "@/server/security";
import { runInTransaction, type ServiceContext } from "@/server/services/base-service";
import type { ProjectDetailDto } from "../types/project.types";
import {
  createScopeChangeSchema,
  reviewScopeChangeSchema,
  type CreateScopeChangeInput,
  type ReviewScopeChangeInput,
} from "../validators/project.validators";
import { toProjectDetailDto } from "./project.mapper";

/**
 * Records a controlled Scope Change Request (`PENDING_REVIEW`) without silently overwriting approved scope/tasks.
 */
export async function createScopeChangeRequest(
  db: PrismaClient,
  ctx: ServiceContext,
  rawProjectId: string,
  rawInput: CreateScopeChangeInput,
): Promise<ProjectDetailDto> {
  const projectId = parseOrThrow(idSchema, rawProjectId);
  const input = parseOrThrow(createScopeChangeSchema, rawInput);
  await assertCanRequestScopeChange(db, ctx.actor, projectId, { ipAddress: ctx.ipAddress });

  if (!ctx.actor.employeeId) {
    throw new ForbiddenError("Active employee profile is required.");
  }

  if (input.taskWeightAdjustments && input.taskWeightAdjustments.length > 0) {
    const taskIds = Array.from(new Set(input.taskWeightAdjustments.map((t) => t.taskId)));
    const matchingTasks = await db.task.findMany({
      where: { projectId, id: { in: taskIds } },
      select: { id: true },
    });
    if (matchingTasks.length !== taskIds.length) {
      throw new BadRequestError("One or more tasks in weight adjustments do not belong to this project.");
    }
  }

  const now = new Date();
  let queuedEmailIds: string[] = [];
  await runInTransaction(db, async (tx) => {
    const project = await tx.project.findUnique({
      where: { id: projectId },
      select: { projectCode: true, title: true },
    });

    const req = await tx.scopeChangeRequest.create({
      data: {
        projectId,
        requestedById: ctx.actor.employeeId!,
        status: "PENDING_REVIEW",
        changeSource: input.changeSource,
        changeReason: input.changeReason,
        impactSummary: input.impactSummary,
        ...(input.taskWeightAdjustments
          ? { taskWeightAdjustments: input.taskWeightAdjustments }
          : {}),
        items: {
          createMany: {
            data: input.items.map((item) => ({
              changeType: item.changeType,
              oldValue: item.oldValue,
              proposedValue: item.proposedValue,
            })),
          },
        },
      },
      select: { id: true },
    });

    await tx.projectActivity.create({
      data: {
        projectId,
        actorId: ctx.actor.employeeId!,
        eventType: "SCOPE_CHANGE_REQUESTED",
        entityType: "SCOPE_CHANGE_REQUEST",
        entityId: req.id,
        description: `Proposed scope change (${input.changeSource}): ${input.changeReason}`,
        createdAt: now,
      },
    });

    const pmUserIds = await getProjectAssignedUserIds(tx, projectId, ["PROJECT_MANAGER"]);
    const emitted = await emitNotificationEvents(tx, [
      {
        recipientUserIds: pmUserIds,
        actorUserId: ctx.actor.userId,
        projectId,
        eventType: "SCOPE_CHANGE_REQUESTED",
        title: `Scope Change Requested: ${project?.projectCode ?? "Project"}`,
        message: `${ctx.actor.name} requested a scope change (${input.changeSource}): ${input.changeReason}`,
        entityType: "SCOPE_CHANGE_REQUEST",
        entityId: req.id,
        actionUrl: `/projects/${projectId}`,
        dedupeKey: "requested",
      },
    ]);
    queuedEmailIds = emitted.emailDeliveryIds;

    await writeSecurityAuditLog(tx, {
      actorId: ctx.actor.userId,
      entityType: "SCOPE_CHANGE_REQUEST",
      entityId: req.id,
      action: "SCOPE_CHANGE_REQUESTED",
      ipAddress: ctx.ipAddress,
      newValues: {
        projectId,
        changeSource: input.changeSource,
        itemsCount: input.items.length,
      },
    });
  });

  await dispatchQueuedEmailsSafely(db, queuedEmailIds);

  const [detail, allEmployees] = await Promise.all([
    findProjectDetailById(db, projectId),
    findActiveAssignableEmployees(db),
  ]);
  if (!detail) throw new NotFoundError("Project not found.");
  return toProjectDetailDto(detail, allEmployees);
}

/**
 * Reviews a Scope Change Request (`APPROVED` / `REJECTED`) by PM/Admin (`tasks:manage`).
 * On `APPROVED`:
 * - Creates a new immutable `ProjectScopeVersion` preserving old versions.
 * - Applies any proposed/reviewed task weight adjustments transactionally.
 * - Recalculates project weighted leaf-task progress server-side.
 */
export async function reviewScopeChangeRequest(
  db: PrismaClient,
  ctx: ServiceContext,
  rawProjectId: string,
  rawChangeId: string,
  rawInput: ReviewScopeChangeInput,
): Promise<ProjectDetailDto> {
  const projectId = parseOrThrow(idSchema, rawProjectId);
  const changeId = parseOrThrow(idSchema, rawChangeId);
  const input = parseOrThrow(reviewScopeChangeSchema, rawInput);

  await assertCanManageProjectExecution(db, ctx.actor, projectId, { ipAddress: ctx.ipAddress });
  if (!ctx.actor.employeeId) {
    throw new ForbiddenError("Active employee profile is required.");
  }

  const now = new Date();
  let reviewEmailIds: string[] = [];
  await runInTransaction(db, async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "projects" WHERE "id" = ${projectId}::uuid FOR UPDATE`;

    const request = await tx.scopeChangeRequest.findFirst({
      where: { id: changeId, projectId },
      select: {
        id: true,
        status: true,
        changeSource: true,
        changeReason: true,
        taskWeightAdjustments: true,
        requestedBy: { select: { userId: true } },
        project: { select: { projectCode: true, title: true } },
        items: {
          select: {
            changeType: true,
            proposedValue: true,
          },
        },
      },
    });
    if (!request) {
      throw new NotFoundError("Scope change request not found for this project.");
    }
    if (request.status !== "PENDING_REVIEW") {
      throw new ConflictError(`Scope change request has already been ${request.status}.`);
    }

    const weightAdjustments =
      input.taskWeightAdjustments ??
      (Array.isArray(request.taskWeightAdjustments)
        ? (request.taskWeightAdjustments as Array<{ taskId: string; newWeight: number }>)
        : []);

    if (input.decision === "APPROVED" && weightAdjustments.length > 0) {
      const taskIds = Array.from(new Set(weightAdjustments.map((w) => w.taskId)));
      const found = await tx.task.findMany({
        where: { projectId, id: { in: taskIds } },
        select: { id: true },
      });
      if (found.length !== taskIds.length) {
        throw new BadRequestError("One or more task weight adjustments target tasks outside this project.");
      }
      for (const adj of weightAdjustments) {
        await tx.task.update({
          where: { id: adj.taskId },
          data: { weight: adj.newWeight },
        });
      }
    }

    await tx.scopeChangeRequest.update({
      where: { id: changeId },
      data: {
        status: input.decision,
        reviewedById: ctx.actor.employeeId!,
        reviewedAt: now,
        reviewNotes: input.reviewNotes,
      },
    });

    if (input.decision === "APPROVED") {
      const latestScope = await tx.projectScopeVersion.findFirst({
        where: { projectId },
        orderBy: [{ versionNumber: "desc" }],
        select: { versionNumber: true },
      });
      const nextScopeVersion = (latestScope?.versionNumber ?? 0) + 1;

      const scopeItemsData =
        input.scopeItems && input.scopeItems.length > 0
          ? input.scopeItems
          : request.items.map((it) => ({
              itemTitle: it.changeType,
              itemDescription: it.proposedValue,
              acceptanceCriteria: request.changeReason,
            }));

      await tx.projectScopeVersion.create({
        data: {
          projectId,
          changeRequestId: changeId,
          versionNumber: nextScopeVersion,
          approvedById: ctx.actor.employeeId!,
          effectiveAt: now,
          items: {
            createMany: {
              data: scopeItemsData.map((si) => ({
                itemTitle: si.itemTitle,
                itemDescription: si.itemDescription,
                acceptanceCriteria: si.acceptanceCriteria ?? null,
              })),
            },
          },
        },
      });

      await recalculateProjectProgressTx(tx, projectId);
    }

    await tx.projectActivity.create({
      data: {
        projectId,
        actorId: ctx.actor.employeeId!,
        eventType: "SCOPE_CHANGE_REVIEWED",
        entityType: "SCOPE_CHANGE_REQUEST",
        entityId: changeId,
        description: `${input.decision === "APPROVED" ? "Approved" : "Rejected"} scope change (${request.changeSource}): ${request.changeReason}`,
        createdAt: now,
      },
    });

    const teamRecipients =
      input.decision === "APPROVED"
        ? await getProjectAssignedUserIds(tx, projectId, [
            "SALES_MANAGER",
            "SALES_MEMBER",
            "PRIMARY_DEVELOPER",
            "SECONDARY_DEVELOPER",
            "ADDITIONAL_DEVELOPER",
          ])
        : [];
    const emittedReview = await emitNotificationEvents(tx, [
      {
        recipientUserIds: [request.requestedBy.userId, ...teamRecipients],
        actorUserId: ctx.actor.userId,
        projectId,
        eventType:
          input.decision === "APPROVED" ? "SCOPE_CHANGE_APPROVED" : "SCOPE_CHANGE_REJECTED",
        title: `Scope Change ${input.decision === "APPROVED" ? "Approved" : "Rejected"}: ${request.project.projectCode}`,
        message: `${ctx.actor.name} ${input.decision === "APPROVED" ? "approved" : "rejected"} scope change request on ${request.project.projectCode}: ${request.changeReason}`,
        entityType: "SCOPE_CHANGE_REQUEST",
        entityId: changeId,
        actionUrl: `/projects/${projectId}`,
        dedupeKey: `reviewed-${input.decision.toLowerCase()}`,
      },
    ]);
    reviewEmailIds = emittedReview.emailDeliveryIds;

    await writeSecurityAuditLog(tx, {
      actorId: ctx.actor.userId,
      entityType: "SCOPE_CHANGE_REQUEST",
      entityId: changeId,
      action: "SCOPE_CHANGE_REVIEWED",
      ipAddress: ctx.ipAddress,
      oldValues: { status: request.status },
      newValues: {
        status: input.decision,
        projectId,
        weightAdjustmentsApplied: input.decision === "APPROVED" ? weightAdjustments.length : 0,
      },
    });
  });

  await dispatchQueuedEmailsSafely(db, reviewEmailIds);

  const [detail, allEmployees] = await Promise.all([
    findProjectDetailById(db, projectId),
    findActiveAssignableEmployees(db),
  ]);
  if (!detail) throw new NotFoundError("Project not found.");
  return toProjectDetailDto(detail, allEmployees);
}
