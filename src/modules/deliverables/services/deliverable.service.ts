import "server-only";
import { randomBytes } from "node:crypto";
import type { PrismaClient } from "@/generated/prisma/client";
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from "@/lib/errors";
import { idSchema, parseOrThrow } from "@/lib/validations";
import {
  isValidDeliverableReviewDecision,
  TASK_STATUS_PROGRESS_MAP,
} from "@/modules/projects/validators/project-lifecycle";
import {
  dispatchQueuedEmailsSafely,
  emitNotificationEvents,
} from "@/modules/notifications/services/notification-dispatcher.service";
import { getTaskAssignedUserIds } from "@/modules/notifications/services/notification-recipients.service";
import { writeSecurityAuditLog } from "@/server/auth";
import {
  findDeliverableDetailById,
  findPaginatedDeliverables,
  isPrismaUniqueViolation,
  recalculateProjectProgressTx,
  type DbClientLike,
  type DeliverableSummaryRecord,
  type PaginatedResult,
} from "@/server/repositories";
import {
  assertCanAccessProject,
  assertCanReviewDeliverable,
  assertCanSubmitDeliverable,
} from "@/server/security";
import { runInTransaction, type ServiceContext } from "@/server/services/base-service";
import type { DeliverableDto } from "../types/deliverable.types";
import {
  deliverableListQuerySchema,
  reviewDeliverableSchema,
  submitDeliverableSchema,
  type DeliverableListQueryInput,
  type ReviewDeliverableInput,
  type SubmitDeliverableInput,
} from "../validators/deliverable.validators";

function generateDeliverableCode(): string {
  const year = new Date().getUTCFullYear();
  const suffix = randomBytes(3).toString("hex").toUpperCase();
  return `DLV-${year}-${suffix}`;
}

function toDeliverableDto(record: DeliverableSummaryRecord): DeliverableDto {
  return {
    id: record.id,
    deliverableCode: record.deliverableCode,
    projectId: record.projectId,
    projectCode: record.project.projectCode,
    projectTitle: record.project.title,
    taskId: record.taskId,
    taskCode: record.task.taskCode,
    taskTitle: record.task.title,
    submittedById: record.submittedById,
    submittedByName: record.submittedBy.user.name,
    submittedByDesignation: record.submittedBy.designation,
    deliverableType: record.deliverableType,
    title: record.title,
    description: record.description,
    referenceUrl: record.referenceUrl,
    status: record.status,
    versionNumber: record.versionNumber,
    submittedAt: record.submittedAt.toISOString(),
    approvedAt: record.approvedAt ? record.approvedAt.toISOString() : null,
    clientConfirmedAt: record.clientConfirmedAt ? record.clientConfirmedAt.toISOString() : null,
    reviews: record.reviews.map((r) => ({
      id: r.id,
      reviewType: r.reviewType,
      decision: r.decision,
      feedback: r.feedback,
      revisionCause: r.revisionCause,
      isDeveloperFault: r.isDeveloperFault,
      reviewedAt: r.reviewedAt.toISOString(),
      reviewerName: r.reviewer.user.name,
      reviewerDesignation: r.reviewer.designation,
    })),
  };
}

export async function listDeliverables(
  db: DbClientLike,
  ctx: ServiceContext,
  rawQuery: Partial<DeliverableListQueryInput> = {},
): Promise<PaginatedResult<DeliverableDto>> {
  const query = parseOrThrow(deliverableListQuerySchema, rawQuery);
  if (query.projectId) {
    await assertCanAccessProject(db, ctx.actor, query.projectId, { ipAddress: ctx.ipAddress });
  }

  const result = await findPaginatedDeliverables(db, ctx.actor, {
    projectId: query.projectId,
    taskId: query.taskId,
    status: query.status,
    search: query.search,
    page: query.page,
    pageSize: query.pageSize,
  });

  return {
    items: result.items.map(toDeliverableDto),
    pagination: result.pagination,
  };
}

export async function getDeliverableDetail(
  db: DbClientLike,
  ctx: ServiceContext,
  rawDeliverableId: string,
): Promise<DeliverableDto> {
  const deliverableId = parseOrThrow(idSchema, rawDeliverableId);
  const record = await findDeliverableDetailById(db, deliverableId);
  if (!record) {
    throw new NotFoundError("Deliverable not found.");
  }

  await assertCanAccessProject(db, ctx.actor, record.projectId, { ipAddress: ctx.ipAddress });
  return toDeliverableDto(record);
}

/**
 * Submits a versioned deliverable against a task (`deliverables:submit` + active task assignment).
 * Preserves all prior deliverable versions (`versionNumber = max + 1`), checks Sales Brief verification,
 * advances task to `SUBMITTED_UNDER_REVIEW` if eligible, and notifies the Project Manager.
 */
export async function submitDeliverable(
  db: PrismaClient,
  ctx: ServiceContext,
  rawInput: SubmitDeliverableInput,
): Promise<DeliverableDto> {
  const input = parseOrThrow(submitDeliverableSchema, rawInput);
  await assertCanSubmitDeliverable(db, ctx.actor, input.taskId, { ipAddress: ctx.ipAddress });

  if (!ctx.actor.employeeId) {
    throw new ForbiddenError("Active employee profile is required to submit deliverables.");
  }

  const now = new Date();
  let createdDeliverableId: string | null = null;
  let queuedEmailIds: string[] = [];

  for (let attempt = 0; attempt < 3; attempt++) {
    const deliverableCode = generateDeliverableCode();
    try {
      const txOut = await runInTransaction(db, async (tx) => {
        await tx.$queryRaw`SELECT "id" FROM "tasks" WHERE "id" = ${input.taskId}::uuid FOR UPDATE`;

        const task = await tx.task.findUnique({
          where: { id: input.taskId },
          select: {
            id: true,
            taskCode: true,
            title: true,
            projectId: true,
            statusId: true,
            status: { select: { code: true } },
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
            deliverables: {
              orderBy: [{ versionNumber: "desc" }],
              take: 1,
              select: { versionNumber: true },
            },
          },
        });
        if (!task) throw new NotFoundError("Task not found.");

        if (task.project.status === "CANCELLED" || task.project.status === "DELIVERED") {
          throw new ConflictError(
            `Cannot submit deliverables for a project with status ${task.project.status}.`,
          );
        }
        if (!task.project.verifiedSalesBriefId) {
          throw new ConflictError(
            "Sales Manager must verify the Initial Client Sales Brief before submitting deliverables.",
          );
        }

        const nextVersion = (task.deliverables[0]?.versionNumber ?? 0) + 1;

        const created = await tx.deliverable.create({
          data: {
            deliverableCode,
            projectId: task.projectId,
            taskId: task.id,
            submittedById: ctx.actor.employeeId!,
            deliverableType: input.deliverableType,
            title: input.title,
            description: input.description,
            referenceUrl: input.referenceUrl,
            status: "SUBMITTED",
            versionNumber: nextVersion,
            submittedAt: now,
          },
          select: { id: true, deliverableCode: true, versionNumber: true },
        });

        // Advance active development task to SUBMITTED_UNDER_REVIEW if not already approved
        if (["TODO", "IN_PROGRESS", "REVISION_REQUIRED"].includes(task.status.code)) {
          const submittedStatus = await tx.taskStatus.findUnique({
            where: { code: "SUBMITTED_UNDER_REVIEW" },
            select: { id: true },
          });
          if (submittedStatus) {
            await tx.task.update({
              where: { id: task.id },
              data: {
                statusId: submittedStatus.id,
                progressPercent: TASK_STATUS_PROGRESS_MAP.SUBMITTED_UNDER_REVIEW,
                submittedAt: now,
              },
            });
            await tx.taskStatusHistory.create({
              data: {
                taskId: task.id,
                changedById: ctx.actor.employeeId!,
                oldStatusId: task.statusId,
                newStatusId: submittedStatus.id,
                remarks: `Deliverable ${created.deliverableCode} (v${created.versionNumber}) submitted`,
                changedAt: now,
              },
            });
            await recalculateProjectProgressTx(tx, task.projectId);
          }
        }

        await tx.projectActivity.create({
          data: {
            projectId: task.projectId,
            actorId: ctx.actor.employeeId!,
            eventType: "DELIVERABLE_SUBMITTED",
            entityType: "DELIVERABLE",
            entityId: created.id,
            description: `Submitted deliverable ${created.deliverableCode} v${created.versionNumber} for ${task.taskCode}: ${input.title}.`,
            createdAt: now,
          },
        });

        const emitted = await emitNotificationEvents(tx, [
          {
            recipientUserIds: task.project.assignments.map((pm) => pm.employee.userId),
            actorUserId: ctx.actor.userId,
            projectId: task.projectId,
            eventType: "DELIVERABLE_SUBMITTED",
            title: `Deliverable Submitted: ${created.deliverableCode} (v${created.versionNumber})`,
            message: `${ctx.actor.name} submitted "${input.title}" for task ${task.taskCode} on ${task.project.projectCode}.`,
            entityType: "DELIVERABLE",
            entityId: created.id,
            actionUrl: `/deliverables/${created.id}`,
            dedupeKey: `v${created.versionNumber}`,
          },
        ]);

        await writeSecurityAuditLog(tx, {
          actorId: ctx.actor.userId,
          entityType: "DELIVERABLE",
          entityId: created.id,
          action: "DELIVERABLE_SUBMITTED",
          ipAddress: ctx.ipAddress,
          newValues: {
            deliverableCode: created.deliverableCode,
            taskId: task.id,
            projectId: task.projectId,
            versionNumber: created.versionNumber,
          },
        });

        return { id: created.id, emailDeliveryIds: emitted.emailDeliveryIds };
      });
      createdDeliverableId = txOut.id;
      queuedEmailIds = txOut.emailDeliveryIds;
      break;
    } catch (error) {
      if (isPrismaUniqueViolation(error) && attempt < 2) {
        continue;
      }
      throw error;
    }
  }

  if (!createdDeliverableId) {
    throw new ConflictError("Unable to generate unique deliverable code. Please retry.");
  }

  await dispatchQueuedEmailsSafely(db, queuedEmailIds);

  const loaded = await findDeliverableDetailById(db, createdDeliverableId);
  if (!loaded) throw new NotFoundError("Created deliverable could not be loaded.");
  return toDeliverableDto(loaded);
}

/**
 * Reviews a submitted deliverable (`deliverables:review`):
 * - Submitter cannot approve/review their own deliverable.
 * - Approved deliverables cannot be silently overwritten.
 * - Updates deliverable status, preserves `DeliverableReview`, updates Project status/task if needed, and notifies submitter.
 */
export async function reviewDeliverable(
  db: PrismaClient,
  ctx: ServiceContext,
  rawDeliverableId: string,
  rawInput: ReviewDeliverableInput,
): Promise<DeliverableDto> {
  const deliverableId = parseOrThrow(idSchema, rawDeliverableId);
  const input = parseOrThrow(reviewDeliverableSchema, rawInput);

  await assertCanReviewDeliverable(db, ctx.actor, deliverableId, { ipAddress: ctx.ipAddress });
  if (!ctx.actor.employeeId) {
    throw new ForbiddenError("Active employee profile is required.");
  }

  const now = new Date();
  let queuedEmailIds: string[] = [];
  await runInTransaction(db, async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "deliverables" WHERE "id" = ${deliverableId}::uuid FOR UPDATE`;

    const existing = await tx.deliverable.findUnique({
      where: { id: deliverableId },
      select: {
        id: true,
        deliverableCode: true,
        versionNumber: true,
        title: true,
        status: true,
        projectId: true,
        taskId: true,
        submittedBy: { select: { userId: true } },
        project: { select: { projectCode: true } },
        task: { select: { id: true, taskCode: true, statusId: true, status: { select: { code: true } } } },
      },
    });
    if (!existing) throw new NotFoundError("Deliverable not found.");

    if (existing.status === "APPROVED") {
      throw new ConflictError("Approved deliverables are immutable and cannot be modified.");
    }
    if (!isValidDeliverableReviewDecision(existing.status, input.decision)) {
      throw new BadRequestError(
        `Cannot transition deliverable from ${existing.status} to ${input.decision}.`,
      );
    }

    await tx.deliverable.update({
      where: { id: deliverableId },
      data: {
        status: input.decision,
        ...(input.decision === "APPROVED" ? { approvedAt: now } : {}),
      },
    });

    const revisionCause =
      input.decision === "REVISION_REQUIRED"
        ? (input.revisionCause ?? "DEVELOPER_DEFECT")
        : null;
    const isDeveloperFault =
      input.decision === "REVISION_REQUIRED"
        ? typeof input.isDeveloperFault === "boolean"
          ? input.isDeveloperFault
          : revisionCause !== "SCOPE_CHANGE" && revisionCause !== "CLIENT_REQUEST"
        : false;

    await tx.deliverableReview.create({
      data: {
        deliverableId,
        reviewerId: ctx.actor.employeeId!,
        reviewType: input.reviewType,
        decision: input.decision,
        feedback: input.feedback,
        revisionCause,
        isDeveloperFault,
        reviewedAt: now,
      },
    });

    if (input.decision === "REVISION_REQUIRED" && existing.task.status.code === "SUBMITTED_UNDER_REVIEW") {
      const revStatus = await tx.taskStatus.findUnique({
        where: { code: "REVISION_REQUIRED" },
        select: { id: true },
      });
      if (revStatus) {
        await tx.task.update({
          where: { id: existing.taskId },
          data: {
            statusId: revStatus.id,
            progressPercent: TASK_STATUS_PROGRESS_MAP.REVISION_REQUIRED,
          },
        });
        await tx.taskStatusHistory.create({
          data: {
            taskId: existing.taskId,
            changedById: ctx.actor.employeeId!,
            oldStatusId: existing.task.statusId,
            newStatusId: revStatus.id,
            remarks: `Deliverable ${existing.deliverableCode} revision requested: ${input.feedback}`,
            changedAt: now,
          },
        });
        await recalculateProjectProgressTx(tx, existing.projectId);
      }
    }

    await tx.projectActivity.create({
      data: {
        projectId: existing.projectId,
        actorId: ctx.actor.employeeId!,
        eventType: "DELIVERABLE_REVIEWED",
        entityType: "DELIVERABLE",
        entityId: deliverableId,
        description: `Reviewed ${existing.deliverableCode} v${existing.versionNumber} -> ${input.decision}: ${input.feedback}`,
        createdAt: now,
      },
    });

    const taskAssigneeUserIds = await getTaskAssignedUserIds(tx, existing.taskId);
    const emitted = await emitNotificationEvents(tx, [
      {
        recipientUserIds: [existing.submittedBy.userId, ...taskAssigneeUserIds],
        actorUserId: ctx.actor.userId,
        projectId: existing.projectId,
        eventType:
          input.decision === "APPROVED" ? "DELIVERABLE_APPROVED" : "DELIVERABLE_REVISION_REQUESTED",
        title: `Deliverable ${input.decision}: ${existing.deliverableCode}`,
        message: `${ctx.actor.name} reviewed "${existing.title}" (${existing.deliverableCode} v${existing.versionNumber}) as ${input.decision}.`,
        emailSummary: `${ctx.actor.name} reviewed deliverable "${existing.title}" (${existing.deliverableCode} v${existing.versionNumber}) on ${existing.project.projectCode} with decision: ${input.decision}.`,
        entityType: "DELIVERABLE",
        entityId: deliverableId,
        actionUrl: `/deliverables/${deliverableId}`,
        dedupeKey: `review-${input.decision.toLowerCase()}-v${existing.versionNumber}`,
      },
    ]);
    queuedEmailIds = emitted.emailDeliveryIds;

    await writeSecurityAuditLog(tx, {
      actorId: ctx.actor.userId,
      entityType: "DELIVERABLE",
      entityId: deliverableId,
      action: "DELIVERABLE_REVIEWED",
      ipAddress: ctx.ipAddress,
      oldValues: { status: existing.status },
      newValues: {
        status: input.decision,
        reviewType: input.reviewType,
      },
    });
  });

  await dispatchQueuedEmailsSafely(db, queuedEmailIds);

  const loaded = await findDeliverableDetailById(db, deliverableId);
  if (!loaded) throw new NotFoundError("Reviewed deliverable could not be loaded.");
  return toDeliverableDto(loaded);
}
