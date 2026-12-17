import "server-only";
import { randomBytes } from "node:crypto";
import type { PrismaClient } from "@/generated/prisma/client";
import { ConflictError, ForbiddenError, NotFoundError } from "@/lib/errors";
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
  findApprovedCancellationsForRefund,
  findPaginatedRefunds,
  findRefundDetailById,
  isPrismaUniqueViolation,
  type DbClientLike,
  type PaginatedResult,
  type RefundDetailRecord,
} from "@/server/repositories";
import { assertCanManageRefunds, PERMISSION_CODES } from "@/server/security";
import { runInTransaction, type ServiceContext } from "@/server/services/base-service";
import type { RefundDto, RefundMetadataDto } from "../types/refund.types";
import {
  createRefundRequestSchema,
  refundListQuerySchema,
  transitionRefundSchema,
  type CreateRefundRequestInput,
  type RefundListQueryInput,
  type TransitionRefundInput,
} from "../validators/refund.validators";

function generateRefundCode(): string {
  const year = new Date().getUTCFullYear();
  const suffix = randomBytes(3).toString("hex").toUpperCase();
  return `RFD-${year}-${suffix}`;
}

function toCents(value: number | string | { toString(): string }): number {
  return Math.round(Number(value.toString()) * 100);
}

function toRefundDto(record: RefundDetailRecord): RefundDto {
  return {
    id: record.id,
    refundCode: record.refundCode,
    cancellationId: record.cancellationId,
    cancellationCode: record.cancellation.cancellationCode,
    projectId: record.cancellation.projectId,
    projectCode: record.cancellation.project.projectCode,
    projectTitle: record.cancellation.project.title,
    clientId: record.cancellation.project.client.id,
    clientName: record.cancellation.project.client.companyName,
    approvedCancellationRefundLimit: record.cancellation.approvedRefundAmount.toString(),
    originalProjectValue: record.cancellation.originalProjectValue.toString(),
    refundAmount: record.refundAmount.toString(),
    currency: record.currency,
    refundPercentage: record.refundPercentage.toString(),
    refundReason: record.refundReason,
    paymentMethod: record.paymentMethod,
    paymentReference: record.paymentReference,
    failureReason: record.failureReason,
    rejectionReason: record.rejectionReason,
    status: record.status,
    requestedByName: record.requestedBy?.user.name ?? null,
    approvedByName: record.approvedBy?.user.name ?? null,
    processedByName: record.processedBy?.user.name ?? null,
    approvedAt: record.approvedAt ? record.approvedAt.toISOString() : null,
    processedAt: record.processedAt ? record.processedAt.toISOString() : null,
    createdAt: record.createdAt.toISOString(),
    events: record.events.map((e) => ({
      id: e.id,
      eventType: e.eventType,
      amount: e.amount.toString(),
      currency: e.currency,
      paymentMethod: e.paymentMethod,
      paymentReference: e.paymentReference,
      notes: e.notes,
      actorName: e.actor.user.name,
      actorDesignation: e.actor.designation,
      createdAt: e.createdAt.toISOString(),
    })),
  };
}

export async function getRefundMetadata(
  db: DbClientLike,
  ctx: ServiceContext,
): Promise<RefundMetadataDto> {
  await assertCanManageRefunds(db, ctx.actor, undefined, { ipAddress: ctx.ipAddress });
  const rows = await findApprovedCancellationsForRefund(db);

  return {
    eligibleCancellations: rows.map((c) => {
      const limitCents = toCents(c.approvedRefundAmount);
      const reservedCents = c.refunds
        .filter((r) => r.status !== "REJECTED" && r.status !== "FAILED")
        .reduce((sum, r) => sum + toCents(r.refundAmount), 0);
      const processedCents = c.refunds
        .filter((r) => r.status === "PROCESSED")
        .reduce((sum, r) => sum + toCents(r.refundAmount), 0);
      const remainingCents = Math.max(0, limitCents - reservedCents);

      return {
        id: c.id,
        cancellationCode: c.cancellationCode,
        projectId: c.project.id,
        projectCode: c.project.projectCode,
        projectTitle: c.project.title,
        clientName: c.project.client.companyName,
        originalProjectValue: c.originalProjectValue.toString(),
        approvedRefundAmount: c.approvedRefundAmount.toString(),
        reservedOrProcessedRefundAmount: (reservedCents / 100).toFixed(2),
        processedRefundAmount: (processedCents / 100).toFixed(2),
        remainingRefundableAmount: (remainingCents / 100).toFixed(2),
        currency: c.currency,
      };
    }),
  };
}

export async function listRefunds(
  db: DbClientLike,
  ctx: ServiceContext,
  rawQuery: Partial<RefundListQueryInput> = {},
): Promise<PaginatedResult<RefundDto>> {
  await assertCanManageRefunds(db, ctx.actor, undefined, { ipAddress: ctx.ipAddress });
  const query = parseOrThrow(refundListQuerySchema, rawQuery);
  const res = await findPaginatedRefunds(db, query);
  return {
    items: res.items.map(toRefundDto),
    pagination: res.pagination,
  };
}

export async function getRefundDetail(
  db: DbClientLike,
  ctx: ServiceContext,
  rawRefundId: string,
): Promise<RefundDto> {
  const refundId = parseOrThrow(idSchema, rawRefundId);
  await assertCanManageRefunds(db, ctx.actor, refundId, { ipAddress: ctx.ipAddress });
  const record = await findRefundDetailById(db, refundId);
  if (!record) {
    throw new NotFoundError("Refund record not found.");
  }
  return toRefundDto(record);
}

/**
 * Creates a staged/partial refund request (`PENDING`) against an `APPROVED` project cancellation.
 * Uses `SELECT ... FOR UPDATE` on `project_cancellations` + PostgreSQL trigger `trg_validate_cumulative_refunds`
 * to prevent concurrent refund requests from exceeding the approved refund amount.
 */
export async function createRefundRequest(
  db: PrismaClient,
  ctx: ServiceContext,
  rawInput: CreateRefundRequestInput,
): Promise<RefundDto> {
  const input = parseOrThrow(createRefundRequestSchema, rawInput);
  await assertCanManageRefunds(db, ctx.actor, input.cancellationId, { ipAddress: ctx.ipAddress });

  if (!ctx.actor.employeeId) {
    throw new ForbiddenError("Active employee profile is required to create refund requests.");
  }

  const now = new Date();
  let createdId: string | null = null;
  let queuedEmailIds: string[] = [];

  for (let attempt = 0; attempt < 3; attempt++) {
    const refundCode = generateRefundCode();
    try {
      const txOut = await runInTransaction(db, async (tx) => {
        await tx.$queryRaw`SELECT "id" FROM "project_cancellations" WHERE "id" = ${input.cancellationId}::uuid FOR UPDATE`;

        const cancellation = await tx.projectCancellation.findUnique({
          where: { id: input.cancellationId },
          select: {
            id: true,
            cancellationCode: true,
            projectId: true,
            approvalStatus: true,
            originalProjectValue: true,
            approvedRefundAmount: true,
            currency: true,
            project: { select: { projectCode: true, title: true } },
            refunds: { select: { refundAmount: true, status: true } },
          },
        });
        if (!cancellation) throw new NotFoundError("Cancellation record not found.");
        if (cancellation.approvalStatus !== "APPROVED") {
          throw new ConflictError(
            `Refunds can only be requested for APPROVED cancellations (current: ${cancellation.approvalStatus}).`,
          );
        }

        const approvedLimitCents = toCents(cancellation.approvedRefundAmount);
        if (approvedLimitCents <= 0) {
          throw new ConflictError("This cancellation has $0.00 approved refund capacity.");
        }

        const existingReservedCents = cancellation.refunds
          .filter((r) => r.status !== "REJECTED" && r.status !== "FAILED")
          .reduce((sum, r) => sum + toCents(r.refundAmount), 0);
        const requestedCents = toCents(input.refundAmount);

        if (existingReservedCents + requestedCents > approvedLimitCents) {
          const remaining = ((approvedLimitCents - existingReservedCents) / 100).toFixed(2);
          throw new ConflictError(
            `Refund amount (${cancellation.currency} ${input.refundAmount.toFixed(2)}) exceeds remaining approved refundable balance (${cancellation.currency} ${remaining}).`,
          );
        }

        const origCents = toCents(cancellation.originalProjectValue);
        const refundPercentage =
          origCents > 0 ? Math.min(100, Number(((requestedCents / origCents) * 100).toFixed(2))) : 0;

        const created = await tx.refund.create({
          data: {
            refundCode,
            cancellationId: cancellation.id,
            requestedById: ctx.actor.employeeId!,
            refundAmount: input.refundAmount,
            currency: cancellation.currency,
            refundPercentage,
            refundReason: input.refundReason,
            paymentMethod: input.paymentMethod ?? null,
            paymentReference: input.paymentReference ?? null,
            status: "PENDING",
          },
          select: { id: true },
        });

        await tx.refundTransactionEvent.create({
          data: {
            refundId: created.id,
            actorId: ctx.actor.employeeId!,
            eventType: "REQUESTED",
            amount: input.refundAmount,
            currency: cancellation.currency,
            paymentMethod: input.paymentMethod ?? null,
            paymentReference: input.paymentReference ?? null,
            notes: input.refundReason,
            createdAt: now,
          },
        });

        await tx.projectActivity.create({
          data: {
            projectId: cancellation.projectId,
            actorId: ctx.actor.employeeId!,
            eventType: "REFUND_REQUESTED",
            entityType: "REFUND",
            entityId: created.id,
            description: `Requested staged refund ${refundCode} for ${cancellation.currency} ${input.refundAmount.toFixed(2)} under ${cancellation.cancellationCode}.`,
            createdAt: now,
          },
        });

        const refundAdmins = await getActiveUserIdsWithPermission(tx, PERMISSION_CODES.REFUNDS_PROCESS);
        const emitted = await emitNotificationEvents(tx, [
          {
            recipientUserIds: refundAdmins,
            actorUserId: ctx.actor.userId,
            projectId: cancellation.projectId,
            eventType: "REFUND_REQUESTED",
            title: `Refund Requested: ${refundCode} (${cancellation.currency} ${input.refundAmount.toFixed(2)})`,
            message: `${ctx.actor.name} requested a refund of ${cancellation.currency} ${input.refundAmount.toFixed(2)} for ${cancellation.project.projectCode} (${cancellation.cancellationCode}).`,
            entityType: "REFUND",
            entityId: created.id,
            actionUrl: `/refunds`,
            dedupeKey: "requested",
          },
        ]);

        await writeSecurityAuditLog(tx, {
          actorId: ctx.actor.userId,
          entityType: "REFUND",
          entityId: created.id,
          action: "REFUND_REQUESTED",
          ipAddress: ctx.ipAddress,
          newValues: {
            refundCode,
            cancellationId: cancellation.id,
            refundAmount: input.refundAmount,
            currency: cancellation.currency,
          },
        });

        return { id: created.id, emailDeliveryIds: emitted.emailDeliveryIds };
      });
      createdId = txOut.id;
      queuedEmailIds = txOut.emailDeliveryIds;
      break;
    } catch (error) {
      if (isPrismaUniqueViolation(error) && attempt < 2) {
        continue;
      }
      throw error;
    }
  }

  if (!createdId) {
    throw new ConflictError("Unable to create refund request cleanly. Please retry.");
  }

  await dispatchQueuedEmailsSafely(db, queuedEmailIds);
  const loaded = await findRefundDetailById(db, createdId);
  if (!loaded) throw new NotFoundError("Created refund could not be loaded.");
  return toRefundDto(loaded);
}

/**
 * Advances a Refund through its controlled financial lifecycle:
 * `APPROVE` (PENDING -> UNDER_REVIEW),
 * `PROCESS` (PENDING|UNDER_REVIEW -> PROCESSED, requires payment confirmation),
 * `MARK_FAILED` (PENDING|UNDER_REVIEW -> FAILED, preserves failed attempt & releases capacity),
 * `REJECT` (PENDING|UNDER_REVIEW -> REJECTED, preserves rejected record & releases capacity).
 */
export async function transitionRefundStatus(
  db: PrismaClient,
  ctx: ServiceContext,
  rawRefundId: string,
  rawInput: TransitionRefundInput,
): Promise<RefundDto> {
  const refundId = parseOrThrow(idSchema, rawRefundId);
  const input = parseOrThrow(transitionRefundSchema, rawInput);
  await assertCanManageRefunds(db, ctx.actor, refundId, { ipAddress: ctx.ipAddress });

  if (!ctx.actor.employeeId) {
    throw new ForbiddenError("Active employee profile is required.");
  }

  const now = new Date();
  let queuedEmailIds: string[] = [];

  await runInTransaction(db, async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "refunds" WHERE "id" = ${refundId}::uuid FOR UPDATE`;

    const existing = await tx.refund.findUnique({
      where: { id: refundId },
      include: {
        requestedBy: { select: { userId: true } },
        cancellation: {
          select: {
            id: true,
            cancellationCode: true,
            projectId: true,
            approvedRefundAmount: true,
            approvalStatus: true,
            project: { select: { projectCode: true, title: true } },
          },
        },
      },
    });
    if (!existing) throw new NotFoundError("Refund record not found.");

    await tx.$queryRaw`SELECT "id" FROM "project_cancellations" WHERE "id" = ${existing.cancellationId}::uuid FOR UPDATE`;

    if (existing.status === "PROCESSED" || existing.status === "REJECTED" || existing.status === "FAILED") {
      throw new ConflictError(`Refund ${existing.refundCode} is terminal (${existing.status}) and immutable.`);
    }

    if (input.action === "APPROVE") {
      if (existing.status !== "PENDING") {
        throw new ConflictError(`Only PENDING refunds can be approved for processing (current: ${existing.status}).`);
      }

      await tx.refund.update({
        where: { id: refundId },
        data: {
          status: "UNDER_REVIEW",
          approvedById: ctx.actor.employeeId!,
          approvedAt: now,
        },
      });
      await tx.refundTransactionEvent.create({
        data: {
          refundId,
          actorId: ctx.actor.employeeId!,
          eventType: "APPROVED",
          amount: existing.refundAmount,
          currency: existing.currency,
          notes: input.notes ?? "Approved for manual payout processing.",
          createdAt: now,
        },
      });

      const emitted = await emitNotificationEvents(tx, [
        {
          recipientUserIds: existing.requestedBy ? [existing.requestedBy.userId] : [],
          actorUserId: ctx.actor.userId,
          projectId: existing.cancellation.projectId,
          eventType: "REFUND_APPROVED",
          title: `Refund Approved for Processing: ${existing.refundCode}`,
          message: `${ctx.actor.name} approved refund ${existing.refundCode} (${existing.currency} ${existing.refundAmount.toString()}).`,
          entityType: "REFUND",
          entityId: refundId,
          actionUrl: `/refunds`,
          dedupeKey: "approved",
        },
      ]);
      queuedEmailIds = emitted.emailDeliveryIds;

      await writeSecurityAuditLog(tx, {
        actorId: ctx.actor.userId,
        entityType: "REFUND",
        entityId: refundId,
        action: "REFUND_APPROVED",
        ipAddress: ctx.ipAddress,
        oldValues: { status: existing.status },
        newValues: { status: "UNDER_REVIEW" },
      });
      return;
    }

    if (input.action === "PROCESS") {
      const siblingRefunds = await tx.refund.findMany({
        where: {
          cancellationId: existing.cancellationId,
          id: { not: refundId },
          status: { notIn: ["REJECTED", "FAILED"] },
        },
        select: { refundAmount: true },
      });
      const existingReserved = siblingRefunds.reduce((s, r) => s + toCents(r.refundAmount), 0);
      const thisCents = toCents(existing.refundAmount);
      const limitCents = toCents(existing.cancellation.approvedRefundAmount);
      if (existingReserved + thisCents > limitCents) {
        throw new ConflictError("Cumulative refund amount exceeds approved cancellation refund limit.");
      }

      await tx.refund.update({
        where: { id: refundId },
        data: {
          status: "PROCESSED",
          approvedById: existing.approvedById ?? ctx.actor.employeeId!,
          approvedAt: existing.approvedAt ?? now,
          processedById: ctx.actor.employeeId!,
          processedAt: now,
          paymentMethod: input.paymentMethod!,
          paymentReference: input.paymentReference!,
        },
      });
      await tx.refundTransactionEvent.create({
        data: {
          refundId,
          actorId: ctx.actor.employeeId!,
          eventType: "PROCESSED",
          amount: existing.refundAmount,
          currency: existing.currency,
          paymentMethod: input.paymentMethod!,
          paymentReference: input.paymentReference!,
          notes: input.notes ?? "Manual refund payout confirmed.",
          createdAt: now,
        },
      });
      await tx.projectActivity.create({
        data: {
          projectId: existing.cancellation.projectId,
          actorId: ctx.actor.employeeId!,
          eventType: "REFUND_PROCESSED",
          entityType: "REFUND",
          entityId: refundId,
          description: `Processed refund ${existing.refundCode} (${existing.currency} ${existing.refundAmount.toString()}) via ${input.paymentMethod} [${input.paymentReference}].`,
          createdAt: now,
        },
      });

      const mgrIds = await getProjectAssignedUserIds(tx, existing.cancellation.projectId, [
        "PROJECT_MANAGER",
        "SALES_MANAGER",
      ]);
      const emitted = await emitNotificationEvents(tx, [
        {
          recipientUserIds: [
            ...(existing.requestedBy ? [existing.requestedBy.userId] : []),
            ...mgrIds,
          ],
          actorUserId: ctx.actor.userId,
          projectId: existing.cancellation.projectId,
          eventType: "REFUND_PROCESSED",
          title: `Refund Processed: ${existing.refundCode}`,
          message: `Refund ${existing.refundCode} (${existing.currency} ${existing.refundAmount.toString()}) for ${existing.cancellation.project.projectCode} was processed (${input.paymentReference}).`,
          entityType: "REFUND",
          entityId: refundId,
          actionUrl: `/refunds`,
          dedupeKey: "processed",
        },
      ]);
      queuedEmailIds = emitted.emailDeliveryIds;

      await writeSecurityAuditLog(tx, {
        actorId: ctx.actor.userId,
        entityType: "REFUND",
        entityId: refundId,
        action: "REFUND_PROCESSED",
        ipAddress: ctx.ipAddress,
        oldValues: { status: existing.status },
        newValues: {
          status: "PROCESSED",
          paymentMethod: input.paymentMethod,
          paymentReference: input.paymentReference,
        },
      });
      return;
    }

    if (input.action === "MARK_FAILED") {
      await tx.refund.update({
        where: { id: refundId },
        data: {
          status: "FAILED",
          failureReason: input.notes!,
          processedAt: null,
        },
      });
      await tx.refundTransactionEvent.create({
        data: {
          refundId,
          actorId: ctx.actor.employeeId!,
          eventType: "FAILED",
          amount: existing.refundAmount,
          currency: existing.currency,
          paymentMethod: input.paymentMethod ?? existing.paymentMethod,
          paymentReference: input.paymentReference ?? existing.paymentReference,
          notes: input.notes!,
          createdAt: now,
        },
      });

      const refundAdmins = await getActiveUserIdsWithPermission(tx, PERMISSION_CODES.REFUNDS_PROCESS);
      const emitted = await emitNotificationEvents(tx, [
        {
          recipientUserIds: [
            ...(existing.requestedBy ? [existing.requestedBy.userId] : []),
            ...refundAdmins,
          ],
          actorUserId: ctx.actor.userId,
          projectId: existing.cancellation.projectId,
          eventType: "REFUND_FAILED",
          title: `Refund Attempt Failed: ${existing.refundCode}`,
          message: `Refund ${existing.refundCode} failed (${input.notes}) and was excluded from processed totals.`,
          entityType: "REFUND",
          entityId: refundId,
          actionUrl: `/refunds`,
          dedupeKey: "failed",
        },
      ]);
      queuedEmailIds = emitted.emailDeliveryIds;

      await writeSecurityAuditLog(tx, {
        actorId: ctx.actor.userId,
        entityType: "REFUND",
        entityId: refundId,
        action: "REFUND_FAILED",
        ipAddress: ctx.ipAddress,
        oldValues: { status: existing.status },
        newValues: { status: "FAILED", failureReason: input.notes },
      });
      return;
    }

    // REJECT
    await tx.refund.update({
      where: { id: refundId },
      data: {
        status: "REJECTED",
        rejectionReason: input.notes!,
        processedAt: null,
      },
    });
    await tx.refundTransactionEvent.create({
      data: {
        refundId,
        actorId: ctx.actor.employeeId!,
        eventType: "REJECTED",
        amount: existing.refundAmount,
        currency: existing.currency,
        notes: input.notes!,
        createdAt: now,
      },
    });

    const emitted = await emitNotificationEvents(tx, [
      {
        recipientUserIds: existing.requestedBy ? [existing.requestedBy.userId] : [],
        actorUserId: ctx.actor.userId,
        projectId: existing.cancellation.projectId,
        eventType: "REFUND_REJECTED",
        title: `Refund Rejected: ${existing.refundCode}`,
        message: `Refund ${existing.refundCode} was rejected: ${input.notes}`,
        entityType: "REFUND",
        entityId: refundId,
        actionUrl: `/refunds`,
        dedupeKey: "rejected",
      },
    ]);
    queuedEmailIds = emitted.emailDeliveryIds;

    await writeSecurityAuditLog(tx, {
      actorId: ctx.actor.userId,
      entityType: "REFUND",
      entityId: refundId,
      action: "REFUND_REJECTED",
      ipAddress: ctx.ipAddress,
      oldValues: { status: existing.status },
      newValues: { status: "REJECTED", rejectionReason: input.notes },
    });
  });

  await dispatchQueuedEmailsSafely(db, queuedEmailIds);
  const loaded = await findRefundDetailById(db, refundId);
  if (!loaded) throw new NotFoundError("Updated refund could not be loaded.");
  return toRefundDto(loaded);
}
