import "server-only";
import { randomBytes } from "node:crypto";
import type { PrismaClient } from "@/generated/prisma/client";
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from "@/lib/errors";
import { idSchema, parseOrThrow } from "@/lib/validations";
import {
  dispatchQueuedEmailsSafely,
  emitNotificationEvents,
  type NotificationDispatchEvent,
} from "@/modules/notifications/services/notification-dispatcher.service";
import {
  getActiveUserIdsWithPermission,
  getProjectAssignedUserIds,
} from "@/modules/notifications/services/notification-recipients.service";
import { writeSecurityAuditLog } from "@/server/auth";
import {
  findCancellationDetailById,
  findCancellationMetadata,
  findPaginatedCancellations,
  isPrismaUniqueViolation,
  type CancellationDetailRecord,
  type CancellationSummaryRecord,
  type DbClientLike,
  type PaginatedResult,
} from "@/server/repositories";
import {
  assertCanAccessProject,
  assertCanApproveOrRejectCancellation,
  assertCanEditResponsibilityAllocations,
  assertCanRequestCancellation,
  assertCanViewCancellations,
  PERMISSION_CODES,
} from "@/server/security";
import { runInTransaction, type ServiceContext } from "@/server/services/base-service";
import type {
  CancellationDetailDto,
  CancellationMetadataDto,
  CancellationSummaryDto,
} from "../types/cancellation.types";
import {
  approveCancellationSchema,
  cancellationListQuerySchema,
  rejectCancellationSchema,
  requestCancellationSchema,
  upsertResponsibilityAllocationsSchema,
  type ApproveCancellationInput,
  type CancellationListQueryInput,
  type RejectCancellationInput,
  type RequestCancellationInput,
  type UpsertResponsibilityAllocationsInput,
} from "../validators/cancellation.validators";

function generateCancellationCode(): string {
  const year = new Date().getUTCFullYear();
  const suffix = randomBytes(3).toString("hex").toUpperCase();
  return `CAN-${year}-${suffix}`;
}

function toCents(value: number | string | { toString(): string }): number {
  return Math.round(Number(value.toString()) * 100);
}

function toBasisPoints(value: number | string | { toString(): string }): number {
  return Math.round(Number(value.toString()) * 100);
}

function toCancellationSummaryDto(record: CancellationSummaryRecord): CancellationSummaryDto {
  const approvedRefundCents = toCents(record.approvedRefundAmount);
  const processedCents = record.refunds
    .filter((r) => r.status === "PROCESSED")
    .reduce((sum, r) => sum + toCents(r.refundAmount), 0);
  const reservedCents = record.refunds
    .filter((r) => r.status !== "REJECTED" && r.status !== "FAILED")
    .reduce((sum, r) => sum + toCents(r.refundAmount), 0);
  const remainingCents = Math.max(0, approvedRefundCents - reservedCents);

  const totalShareBp = record.allocations.reduce(
    (sum, a) => sum + toBasisPoints(a.responsibilityShare),
    0,
  );

  return {
    id: record.id,
    cancellationCode: record.cancellationCode,
    projectId: record.projectId,
    projectCode: record.project.projectCode,
    projectTitle: record.project.title,
    projectStatus: record.project.status,
    clientId: record.project.client.id,
    clientName: record.project.client.companyName,
    reasonId: record.reasonId,
    reasonCode: record.reason.reasonCode,
    reasonName: record.reason.reasonName,
    cancellationDetails: record.cancellationDetails,
    evidenceReference: record.evidenceReference,
    rejectionReason: record.rejectionReason,
    originalProjectValue: record.originalProjectValue.toString(),
    approvedRefundAmount: record.approvedRefundAmount.toString(),
    totalProcessedRefund: (processedCents / 100).toFixed(2),
    totalReservedRefund: (reservedCents / 100).toFixed(2),
    remainingRefundableAmount: (remainingCents / 100).toFixed(2),
    currency: record.currency,
    approvalStatus: record.approvalStatus,
    requestedById: record.requestedById,
    requestedByName: record.requestedBy.user.name,
    approvedById: record.approvedById,
    approvedByName: record.approvedBy?.user.name ?? null,
    rejectedById: record.rejectedById,
    rejectedByName: record.rejectedBy?.user.name ?? null,
    requestedAt: record.requestedAt.toISOString(),
    approvedAt: record.approvedAt ? record.approvedAt.toISOString() : null,
    rejectedAt: record.rejectedAt ? record.rejectedAt.toISOString() : null,
    cancelledAt: record.cancelledAt ? record.cancelledAt.toISOString() : null,
    totalResponsibilityShare: (totalShareBp / 100).toFixed(2),
    allocations: record.allocations.map((a) => ({
      id: a.id,
      employeeId: a.employeeId,
      employeeName: a.employee.user.name,
      employeeEmail: a.employee.user.email,
      designation: a.employee.designation,
      responsibilityShare: a.responsibilityShare.toString(),
      justification: a.justification,
      status: a.status,
      reviewedAt: a.reviewedAt ? a.reviewedAt.toISOString() : null,
      reviewedByName: a.reviewedBy?.user.name ?? null,
    })),
    refundsCount: record.refunds.length,
  };
}

function toCancellationDetailDto(record: CancellationDetailRecord): CancellationDetailDto {
  return {
    ...toCancellationSummaryDto(record),
    refunds: record.refunds.map((r) => ({
      id: r.id,
      refundCode: r.refundCode,
      refundAmount: r.refundAmount.toString(),
      currency: r.currency,
      refundPercentage: r.refundPercentage.toString(),
      status: r.status,
      paymentMethod: r.paymentMethod,
      paymentReference: r.paymentReference,
      processedAt: r.processedAt ? r.processedAt.toISOString() : null,
      createdAt: r.createdAt.toISOString(),
    })),
    allocationHistory: record.allocationHistory.map((h) => ({
      id: h.id,
      employeeId: h.employeeId,
      action: h.action,
      oldShare: h.oldShare ? h.oldShare.toString() : null,
      newShare: h.newShare ? h.newShare.toString() : null,
      justification: h.justification,
      changedByName: h.changedBy.user.name,
      changedByDesignation: h.changedBy.designation,
      createdAt: h.createdAt.toISOString(),
    })),
  };
}

export async function getCancellationMetadata(
  db: DbClientLike,
  ctx: ServiceContext,
): Promise<CancellationMetadataDto> {
  await assertCanViewCancellations(db, ctx.actor, { ipAddress: ctx.ipAddress });
  const meta = await findCancellationMetadata(db, ctx.actor);
  return {
    reasons: meta.reasons,
    eligibleProjects: meta.eligibleProjects.map((p) => ({
      id: p.id,
      projectCode: p.projectCode,
      title: p.title,
      budget: p.budget.toString(),
      currency: p.currency,
      status: p.status,
      clientName: p.client.companyName,
    })),
    employees: meta.activeEmployees.map((e) => ({
      id: e.id,
      name: e.user.name,
      email: e.user.email,
      designation: e.designation,
    })),
  };
}

export async function listCancellations(
  db: DbClientLike,
  ctx: ServiceContext,
  rawQuery: Partial<CancellationListQueryInput> = {},
): Promise<PaginatedResult<CancellationSummaryDto>> {
  await assertCanViewCancellations(db, ctx.actor, { ipAddress: ctx.ipAddress });
  const query = parseOrThrow(cancellationListQuerySchema, rawQuery);
  if (query.projectId) {
    await assertCanAccessProject(db, ctx.actor, query.projectId, { ipAddress: ctx.ipAddress });
  }

  const result = await findPaginatedCancellations(db, ctx.actor, query);
  return {
    items: result.items.map(toCancellationSummaryDto),
    pagination: result.pagination,
  };
}

export async function getCancellationDetail(
  db: DbClientLike,
  ctx: ServiceContext,
  rawCancellationId: string,
): Promise<CancellationDetailDto> {
  await assertCanViewCancellations(db, ctx.actor, { ipAddress: ctx.ipAddress });
  const cancellationId = parseOrThrow(idSchema, rawCancellationId);
  const record = await findCancellationDetailById(db, cancellationId);
  if (!record) {
    throw new NotFoundError("Cancellation case not found.");
  }

  await assertCanAccessProject(db, ctx.actor, record.projectId, { ipAddress: ctx.ipAddress });
  return toCancellationDetailDto(record);
}

/**
 * Initiates a controlled Project Cancellation request (`PENDING_ADMIN_APPROVAL`).
 * Never immediately cancels the project or deletes project data; Admin/CEO approval with
 * 100% responsibility allocation is required separately.
 */
export async function requestProjectCancellation(
  db: PrismaClient,
  ctx: ServiceContext,
  rawInput: RequestCancellationInput,
): Promise<CancellationDetailDto> {
  const input = parseOrThrow(requestCancellationSchema, rawInput);
  await assertCanRequestCancellation(db, ctx.actor, input.projectId, { ipAddress: ctx.ipAddress });

  if (!ctx.actor.employeeId) {
    throw new ForbiddenError("Active employee profile is required.");
  }

  const reason = await db.cancellationReason.findFirst({
    where: { id: input.reasonId, isActive: true },
    select: { id: true, reasonCode: true, reasonName: true },
  });
  if (!reason) {
    throw new BadRequestError("Selected cancellation reason is invalid or inactive.");
  }

  const allocationList = input.allocations ?? [];
  if (allocationList.length > 0) {
    const empIds = allocationList.map((a) => a.employeeId);
    const activeEmps = await db.employee.findMany({
      where: { id: { in: empIds }, isActive: true, user: { isActive: true } },
      select: { id: true },
    });
    if (activeEmps.length !== empIds.length) {
      throw new BadRequestError("All allocated employees must be active employees.");
    }
  }

  const now = new Date();
  let createdId: string | null = null;
  let queuedEmailIds: string[] = [];

  for (let attempt = 0; attempt < 3; attempt++) {
    const cancellationCode = generateCancellationCode();
    try {
      const txOut = await runInTransaction(db, async (tx) => {
        await tx.$queryRaw`SELECT "id" FROM "projects" WHERE "id" = ${input.projectId}::uuid FOR UPDATE`;

        const project = await tx.project.findUnique({
          where: { id: input.projectId },
          select: {
            id: true,
            projectCode: true,
            title: true,
            status: true,
            budget: true,
            currency: true,
          },
        });
        if (!project) throw new NotFoundError("Project not found.");
        if (project.status === "CANCELLED") {
          throw new ConflictError("This project is already cancelled.");
        }
        if (project.status === "DELIVERED") {
          throw new ConflictError("Delivered projects cannot be cancelled through this workflow.");
        }

        const existingActive = await tx.projectCancellation.findFirst({
          where: {
            projectId: project.id,
            approvalStatus: { in: ["PENDING_ADMIN_APPROVAL", "APPROVED"] },
          },
          select: { cancellationCode: true, approvalStatus: true },
        });
        if (existingActive) {
          throw new ConflictError(
            `An active or approved cancellation (${existingActive.cancellationCode}) already exists for this project.`,
          );
        }

        const originalValueCents = toCents(project.budget);
        const requestedRefundCents = toCents(input.approvedRefundAmount ?? 0);
        if (requestedRefundCents > originalValueCents) {
          throw new BadRequestError(
            `Proposed refund amount cannot exceed original project value (${project.currency} ${project.budget.toString()}).`,
          );
        }

        const created = await tx.projectCancellation.create({
          data: {
            cancellationCode,
            projectId: project.id,
            reasonId: reason.id,
            requestedById: ctx.actor.employeeId!,
            cancellationDetails: input.cancellationDetails,
            evidenceReference: input.evidenceReference ?? null,
            originalProjectValue: project.budget,
            approvedRefundAmount: input.approvedRefundAmount ?? 0,
            currency: project.currency,
            approvalStatus: "PENDING_ADMIN_APPROVAL",
            requestedAt: now,
          },
          select: { id: true },
        });

        if (allocationList.length > 0) {
          await tx.responsibilityAllocation.createMany({
            data: allocationList.map((a) => ({
              cancellationId: created.id,
              employeeId: a.employeeId,
              responsibilityShare: a.responsibilityShare,
              justification: a.justification,
              status: "PENDING_REVIEW",
            })),
          });

          await tx.responsibilityAllocationHistory.createMany({
            data: allocationList.map((a) => ({
              cancellationId: created.id,
              employeeId: a.employeeId,
              changedById: ctx.actor.employeeId!,
              action: "ADDED",
              oldShare: null,
              newShare: a.responsibilityShare,
              justification: a.justification,
              createdAt: now,
            })),
          });
        }

        await tx.projectActivity.create({
          data: {
            projectId: project.id,
            actorId: ctx.actor.employeeId!,
            eventType: "CANCELLATION_REQUESTED",
            entityType: "PROJECT_CANCELLATION",
            entityId: created.id,
            description: `Requested project cancellation ${cancellationCode} (${reason.reasonName}) awaiting Admin / CEO approval.`,
            createdAt: now,
          },
        });

        const [approverIds, mgrIds] = await Promise.all([
          getActiveUserIdsWithPermission(tx, PERMISSION_CODES.CANCELLATIONS_APPROVE),
          getProjectAssignedUserIds(tx, project.id, ["PROJECT_MANAGER", "SALES_MANAGER"]),
        ]);

        const emitted = await emitNotificationEvents(tx, [
          {
            recipientUserIds: [...approverIds, ...mgrIds],
            actorUserId: ctx.actor.userId,
            projectId: project.id,
            eventType: "CANCELLATION_REQUESTED",
            title: `Cancellation Requested: ${cancellationCode} (${project.projectCode})`,
            message: `${ctx.actor.name} requested cancellation for ${project.projectCode} (${project.title}) due to ${reason.reasonName}.`,
            entityType: "PROJECT_CANCELLATION",
            entityId: created.id,
            actionUrl: `/cancellations/${created.id}`,
            dedupeKey: "requested",
          },
        ]);

        await writeSecurityAuditLog(tx, {
          actorId: ctx.actor.userId,
          entityType: "PROJECT_CANCELLATION",
          entityId: created.id,
          action: "CANCELLATION_REQUESTED",
          ipAddress: ctx.ipAddress,
          newValues: {
            cancellationCode,
            projectId: project.id,
            reasonCode: reason.reasonCode,
            proposedRefundAmount: input.approvedRefundAmount ?? 0,
            allocationsCount: allocationList.length,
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
    throw new ConflictError("Unable to create cancellation record cleanly. Please retry.");
  }

  await dispatchQueuedEmailsSafely(db, queuedEmailIds);
  const loaded = await findCancellationDetailById(db, createdId);
  if (!loaded) throw new NotFoundError("Created cancellation could not be loaded.");
  return toCancellationDetailDto(loaded);
}

/**
 * Updates employee responsibility allocations on a PENDING_ADMIN_APPROVAL cancellation.
 * Strictly requires individual shares (0 < s <= 100), uniqueness, and exact 100.00% total.
 * Preserves immutable change history in `responsibility_allocation_history`.
 */
export async function updateResponsibilityAllocations(
  db: PrismaClient,
  ctx: ServiceContext,
  rawCancellationId: string,
  rawInput: UpsertResponsibilityAllocationsInput,
): Promise<CancellationDetailDto> {
  const cancellationId = parseOrThrow(idSchema, rawCancellationId);
  const input = parseOrThrow(upsertResponsibilityAllocationsSchema, rawInput);
  await assertCanEditResponsibilityAllocations(db, ctx.actor, cancellationId, {
    ipAddress: ctx.ipAddress,
  });

  if (!ctx.actor.employeeId) {
    throw new ForbiddenError("Active employee profile is required.");
  }

  const empIds = input.allocations.map((a) => a.employeeId);
  const activeEmps = await db.employee.findMany({
    where: { id: { in: empIds }, isActive: true, user: { isActive: true } },
    select: { id: true, userId: true, user: { select: { name: true } } },
  });
  if (activeEmps.length !== empIds.length) {
    throw new BadRequestError("All allocated employees must be active employees.");
  }
  const empById = new Map(activeEmps.map((e) => [e.id, e]));

  const now = new Date();
  let queuedEmailIds: string[] = [];

  await runInTransaction(db, async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "project_cancellations" WHERE "id" = ${cancellationId}::uuid FOR UPDATE`;

    const existing = await tx.projectCancellation.findUnique({
      where: { id: cancellationId },
      include: {
        project: { select: { id: true, projectCode: true, title: true } },
        allocations: true,
      },
    });
    if (!existing) throw new NotFoundError("Cancellation record not found.");
    if (existing.approvalStatus !== "PENDING_ADMIN_APPROVAL") {
      throw new ConflictError(
        `Responsibility allocations cannot be edited when cancellation is ${existing.approvalStatus}.`,
      );
    }

    const oldMap = new Map(existing.allocations.map((a) => [a.employeeId, a]));
    const newMap = new Map(input.allocations.map((a) => [a.employeeId, a]));
    const historyEntries: Array<{
      cancellationId: string;
      employeeId: string;
      changedById: string;
      action: string;
      oldShare: number | null;
      newShare: number | null;
      justification: string;
      createdAt: Date;
    }> = [];

    for (const oldAlloc of existing.allocations) {
      if (!newMap.has(oldAlloc.employeeId)) {
        historyEntries.push({
          cancellationId,
          employeeId: oldAlloc.employeeId,
          changedById: ctx.actor.employeeId!,
          action: "REMOVED",
          oldShare: Number(oldAlloc.responsibilityShare.toString()),
          newShare: null,
          justification: `Removed from allocation set (prior: ${oldAlloc.responsibilityShare.toString()}%).`,
          createdAt: now,
        });
      }
    }

    for (const nextAlloc of input.allocations) {
      const prior = oldMap.get(nextAlloc.employeeId);
      const oldNum = prior ? Number(prior.responsibilityShare.toString()) : null;
      if (!prior) {
        historyEntries.push({
          cancellationId,
          employeeId: nextAlloc.employeeId,
          changedById: ctx.actor.employeeId!,
          action: "ADDED",
          oldShare: null,
          newShare: nextAlloc.responsibilityShare,
          justification: nextAlloc.justification,
          createdAt: now,
        });
      } else if (
        toBasisPoints(oldNum!) !== toBasisPoints(nextAlloc.responsibilityShare) ||
        prior.justification !== nextAlloc.justification
      ) {
        historyEntries.push({
          cancellationId,
          employeeId: nextAlloc.employeeId,
          changedById: ctx.actor.employeeId!,
          action: "UPDATED",
          oldShare: oldNum,
          newShare: nextAlloc.responsibilityShare,
          justification: nextAlloc.justification,
          createdAt: now,
        });
      }
    }

    await tx.responsibilityAllocation.deleteMany({ where: { cancellationId } });
    await tx.responsibilityAllocation.createMany({
      data: input.allocations.map((a) => ({
        cancellationId,
        employeeId: a.employeeId,
        responsibilityShare: a.responsibilityShare,
        justification: a.justification,
        status: "PENDING_REVIEW",
      })),
    });

    if (historyEntries.length > 0) {
      await tx.responsibilityAllocationHistory.createMany({ data: historyEntries });
    }

    await tx.projectActivity.create({
      data: {
        projectId: existing.projectId,
        actorId: ctx.actor.employeeId!,
        eventType: "RESPONSIBILITY_ALLOCATION_UPDATED",
        entityType: "PROJECT_CANCELLATION",
        entityId: cancellationId,
        description: `Submitted 100% responsibility allocation draft (${input.allocations
          .map((a) => `${empById.get(a.employeeId)?.user.name ?? a.employeeId}: ${a.responsibilityShare}%`)
          .join(", ")}) for ${existing.cancellationCode}.`,
        createdAt: now,
      },
    });

    const approverIds = await getActiveUserIdsWithPermission(
      tx,
      PERMISSION_CODES.CANCELLATIONS_APPROVE,
    );
    const allocatedUserIds = activeEmps.map((e) => e.userId);
    const emitted = await emitNotificationEvents(tx, [
      {
        recipientUserIds: [...approverIds, ...allocatedUserIds],
        actorUserId: ctx.actor.userId,
        projectId: existing.projectId,
        eventType: "RESPONSIBILITY_ALLOCATION_SUBMITTED",
        title: `Responsibility Allocation Submitted: ${existing.cancellationCode}`,
        message: `${ctx.actor.name} submitted responsibility allocations totaling 100% on ${existing.cancellationCode} (${existing.project.projectCode}) for Admin review.`,
        entityType: "PROJECT_CANCELLATION",
        entityId: cancellationId,
        actionUrl: `/cancellations/${cancellationId}`,
        dedupeKey: `alloc-${now.getTime()}`,
      },
    ]);
    queuedEmailIds = emitted.emailDeliveryIds;

    await writeSecurityAuditLog(tx, {
      actorId: ctx.actor.userId,
      entityType: "PROJECT_CANCELLATION",
      entityId: cancellationId,
      action: "RESPONSIBILITY_ALLOCATIONS_UPDATED",
      ipAddress: ctx.ipAddress,
      oldValues: {
        allocations: existing.allocations.map((a) => ({
          employeeId: a.employeeId,
          share: a.responsibilityShare.toString(),
        })),
      },
      newValues: {
        allocations: input.allocations,
      },
    });
  });

  await dispatchQueuedEmailsSafely(db, queuedEmailIds);
  const loaded = await findCancellationDetailById(db, cancellationId);
  if (!loaded) throw new NotFoundError("Updated cancellation could not be loaded.");
  return toCancellationDetailDto(loaded);
}

/**
 * Approves a cancellation and locks its 100% responsibility allocations (`cancellations:approve`).
 * Enforces exact 100.00% allocation validation both in application logic and via PostgreSQL trigger
 * `trg_validate_cancellation_approval`, transitions Project status to `CANCELLED`, and notifies stakeholders.
 */
export async function approveCancellation(
  db: PrismaClient,
  ctx: ServiceContext,
  rawCancellationId: string,
  rawInput: ApproveCancellationInput = {},
): Promise<CancellationDetailDto> {
  const cancellationId = parseOrThrow(idSchema, rawCancellationId);
  const input = parseOrThrow(approveCancellationSchema, rawInput);
  await assertCanApproveOrRejectCancellation(db, ctx.actor, cancellationId, {
    ipAddress: ctx.ipAddress,
  });

  const now = new Date();
  let queuedEmailIds: string[] = [];

  await runInTransaction(db, async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "project_cancellations" WHERE "id" = ${cancellationId}::uuid FOR UPDATE`;

    const existing = await tx.projectCancellation.findUnique({
      where: { id: cancellationId },
      include: {
        project: { select: { id: true, projectCode: true, title: true, status: true, budget: true, currency: true } },
        requestedBy: { select: { userId: true } },
        allocations: {
          include: { employee: { select: { userId: true } } },
        },
      },
    });
    if (!existing) throw new NotFoundError("Cancellation record not found.");
    if (existing.approvalStatus !== "PENDING_ADMIN_APPROVAL") {
      throw new ConflictError(
        `Only PENDING_ADMIN_APPROVAL cancellations can be approved (current: ${existing.approvalStatus}).`,
      );
    }

    await tx.$queryRaw`SELECT "id" FROM "projects" WHERE "id" = ${existing.projectId}::uuid FOR UPDATE`;

    if (existing.allocations.length === 0) {
      throw new ConflictError(
        "Responsibility allocations totaling 100% must be recorded before approving cancellation.",
      );
    }

    const totalBp = existing.allocations.reduce(
      (sum, a) => sum + toBasisPoints(a.responsibilityShare),
      0,
    );
    if (totalBp !== 10_000) {
      throw new ConflictError(
        `Responsibility allocation total must equal exactly 100.00% before approval (currently ${(totalBp / 100).toFixed(2)}%).`,
      );
    }

    const finalRefundLimit =
      input.approvedRefundAmount !== undefined
        ? input.approvedRefundAmount
        : Number(existing.approvedRefundAmount.toString());
    if (toCents(finalRefundLimit) > toCents(existing.originalProjectValue)) {
      throw new BadRequestError(
        `Approved refund limit cannot exceed original project value (${existing.currency} ${existing.originalProjectValue.toString()}).`,
      );
    }

    // Approve allocations first (before cancellation triggers lock further edits!)
    await tx.responsibilityAllocation.updateMany({
      where: { cancellationId },
      data: {
        status: "APPROVED",
        reviewedById: ctx.actor.employeeId!,
        reviewedAt: now,
      },
    });

    await tx.responsibilityAllocationHistory.createMany({
      data: existing.allocations.map((a) => ({
        cancellationId,
        employeeId: a.employeeId,
        changedById: ctx.actor.employeeId!,
        action: "APPROVED",
        oldShare: a.responsibilityShare,
        newShare: a.responsibilityShare,
        justification: input.notes ?? a.justification,
        createdAt: now,
      })),
    });

    await tx.projectCancellation.update({
      where: { id: cancellationId },
      data: {
        approvalStatus: "APPROVED",
        approvedById: ctx.actor.employeeId!,
        approvedRefundAmount: finalRefundLimit,
        approvedAt: now,
        cancelledAt: now,
      },
    });

    if (existing.project.status !== "CANCELLED") {
      await tx.project.update({
        where: { id: existing.projectId },
        data: { status: "CANCELLED", cancelledAt: now },
      });

      await tx.projectStatusHistory.create({
        data: {
          projectId: existing.projectId,
          changedById: ctx.actor.employeeId!,
          oldStatus: existing.project.status,
          newStatus: "CANCELLED",
          reason: `Cancellation ${existing.cancellationCode} approved by Admin / CEO`,
          changedAt: now,
        },
      });
    }

    await tx.projectActivity.create({
      data: {
        projectId: existing.projectId,
        actorId: ctx.actor.employeeId!,
        eventType: "CANCELLATION_APPROVED",
        entityType: "PROJECT_CANCELLATION",
        entityId: cancellationId,
        description: `Approved cancellation ${existing.cancellationCode} with 100% KPI responsibility attribution and approved refund cap of ${existing.currency} ${finalRefundLimit.toFixed(2)}.`,
        createdAt: now,
      },
    });

    const teamUserIds = await getProjectAssignedUserIds(tx, existing.projectId);
    const allocatedUserIds = existing.allocations.map((a) => a.employee.userId);
    const events: NotificationDispatchEvent[] = [
      {
        recipientUserIds: [existing.requestedBy.userId, ...teamUserIds],
        actorUserId: ctx.actor.userId,
        projectId: existing.projectId,
        eventType: "CANCELLATION_APPROVED",
        title: `Cancellation Approved: ${existing.cancellationCode} (${existing.project.projectCode})`,
        message: `${ctx.actor.name} approved cancellation ${existing.cancellationCode} for ${existing.project.projectCode} (${existing.project.title}).`,
        entityType: "PROJECT_CANCELLATION",
        entityId: cancellationId,
        actionUrl: `/cancellations/${cancellationId}`,
        dedupeKey: "approved",
      },
      {
        recipientUserIds: allocatedUserIds,
        actorUserId: ctx.actor.userId,
        projectId: existing.projectId,
        eventType: "RESPONSIBILITY_ALLOCATION_APPROVED",
        title: `Responsibility Allocation Finalized: ${existing.cancellationCode}`,
        message: `Admin / CEO finalized responsibility attributions on ${existing.cancellationCode} (${existing.project.projectCode}) for analytical KPI tracking (never a payroll deduction).`,
        entityType: "PROJECT_CANCELLATION",
        entityId: cancellationId,
        actionUrl: `/cancellations/${cancellationId}`,
        dedupeKey: "alloc-approved",
      },
    ];
    const emitted = await emitNotificationEvents(tx, events);
    queuedEmailIds = emitted.emailDeliveryIds;

    await writeSecurityAuditLog(tx, {
      actorId: ctx.actor.userId,
      entityType: "PROJECT_CANCELLATION",
      entityId: cancellationId,
      action: "CANCELLATION_APPROVED",
      ipAddress: ctx.ipAddress,
      oldValues: { status: existing.approvalStatus, projectStatus: existing.project.status },
      newValues: {
        status: "APPROVED",
        projectStatus: "CANCELLED",
        approvedRefundAmount: finalRefundLimit,
      },
    });
    await writeSecurityAuditLog(tx, {
      actorId: ctx.actor.userId,
      entityType: "PROJECT_CANCELLATION",
      entityId: cancellationId,
      action: "RESPONSIBILITY_ALLOCATIONS_APPROVED",
      ipAddress: ctx.ipAddress,
      newValues: {
        allocations: existing.allocations.map((a) => ({
          employeeId: a.employeeId,
          share: a.responsibilityShare.toString(),
        })),
      },
    });
  });

  await dispatchQueuedEmailsSafely(db, queuedEmailIds);
  const loaded = await findCancellationDetailById(db, cancellationId);
  if (!loaded) throw new NotFoundError("Approved cancellation could not be loaded.");
  return toCancellationDetailDto(loaded);
}

/**
 * Rejects a cancellation request (`cancellations:approve`), preserving historical allocations and leaving the Project active.
 */
export async function rejectCancellation(
  db: PrismaClient,
  ctx: ServiceContext,
  rawCancellationId: string,
  rawInput: RejectCancellationInput,
): Promise<CancellationDetailDto> {
  const cancellationId = parseOrThrow(idSchema, rawCancellationId);
  const input = parseOrThrow(rejectCancellationSchema, rawInput);
  await assertCanApproveOrRejectCancellation(db, ctx.actor, cancellationId, {
    ipAddress: ctx.ipAddress,
  });

  const now = new Date();
  let queuedEmailIds: string[] = [];

  await runInTransaction(db, async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "project_cancellations" WHERE "id" = ${cancellationId}::uuid FOR UPDATE`;

    const existing = await tx.projectCancellation.findUnique({
      where: { id: cancellationId },
      include: {
        project: { select: { id: true, projectCode: true, title: true } },
        requestedBy: { select: { userId: true } },
        allocations: true,
      },
    });
    if (!existing) throw new NotFoundError("Cancellation record not found.");
    if (existing.approvalStatus !== "PENDING_ADMIN_APPROVAL") {
      throw new ConflictError(
        `Only PENDING_ADMIN_APPROVAL cancellations can be rejected (current: ${existing.approvalStatus}).`,
      );
    }

    await tx.projectCancellation.update({
      where: { id: cancellationId },
      data: {
        approvalStatus: "REJECTED",
        rejectedById: ctx.actor.employeeId!,
        rejectedAt: now,
        rejectionReason: input.rejectionReason,
      },
    });

    if (existing.allocations.length > 0) {
      await tx.responsibilityAllocationHistory.createMany({
        data: existing.allocations.map((a) => ({
          cancellationId,
          employeeId: a.employeeId,
          changedById: ctx.actor.employeeId!,
          action: "REJECTED",
          oldShare: a.responsibilityShare,
          newShare: a.responsibilityShare,
          justification: `Cancellation rejected: ${input.rejectionReason}`,
          createdAt: now,
        })),
      });
    }

    await tx.projectActivity.create({
      data: {
        projectId: existing.projectId,
        actorId: ctx.actor.employeeId!,
        eventType: "CANCELLATION_REJECTED",
        entityType: "PROJECT_CANCELLATION",
        entityId: cancellationId,
        description: `Rejected cancellation ${existing.cancellationCode}: ${input.rejectionReason}`,
        createdAt: now,
      },
    });

    const mgrIds = await getProjectAssignedUserIds(tx, existing.projectId, [
      "PROJECT_MANAGER",
      "SALES_MANAGER",
    ]);
    const emitted = await emitNotificationEvents(tx, [
      {
        recipientUserIds: [existing.requestedBy.userId, ...mgrIds],
        actorUserId: ctx.actor.userId,
        projectId: existing.projectId,
        eventType: "CANCELLATION_REJECTED",
        title: `Cancellation Rejected: ${existing.cancellationCode}`,
        message: `${ctx.actor.name} rejected cancellation ${existing.cancellationCode} (${existing.project.projectCode}): ${input.rejectionReason}`,
        entityType: "PROJECT_CANCELLATION",
        entityId: cancellationId,
        actionUrl: `/cancellations/${cancellationId}`,
        dedupeKey: "rejected",
      },
    ]);
    queuedEmailIds = emitted.emailDeliveryIds;

    await writeSecurityAuditLog(tx, {
      actorId: ctx.actor.userId,
      entityType: "PROJECT_CANCELLATION",
      entityId: cancellationId,
      action: "CANCELLATION_REJECTED",
      ipAddress: ctx.ipAddress,
      oldValues: { status: "PENDING_ADMIN_APPROVAL" },
      newValues: { status: "REJECTED", rejectionReason: input.rejectionReason },
    });
  });

  await dispatchQueuedEmailsSafely(db, queuedEmailIds);
  const loaded = await findCancellationDetailById(db, cancellationId);
  if (!loaded) throw new NotFoundError("Rejected cancellation could not be loaded.");
  return toCancellationDetailDto(loaded);
}
