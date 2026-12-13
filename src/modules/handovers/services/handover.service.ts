import "server-only";
import { randomBytes } from "node:crypto";
import type { PrismaClient } from "@/generated/prisma/client";
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from "@/lib/errors";
import { idSchema, parseOrThrow } from "@/lib/validations";
import { writeSecurityAuditLog } from "@/server/auth";
import { sendTransactionalEmail } from "@/server/email/email.service";
import {
  createInAppNotification,
  findHandoverById,
  findHandoverCreationMetadata,
  findPaginatedHandovers,
  isPrismaUniqueViolation,
  type DbClientLike,
  type HandoverRecord,
  type PaginatedResult,
} from "@/server/repositories";
import {
  assertCanAuthorHandover,
  assertCanMutateOutgoingHandover,
  assertCanReadHandover,
  assertCanRespondToHandover,
  PERMISSION_CODES,
} from "@/server/security";
import {
  enforceServicePermission,
  runInTransaction,
  type ServiceContext,
} from "@/server/services/base-service";
import type { HandoverDto, HandoverMetadataDto } from "../types/handover.types";
import {
  acknowledgeHandoverSchema,
  cancelHandoverSchema,
  createHandoverSchema,
  handoverListQuerySchema,
  rejectHandoverSchema,
  reviseHandoverSchema,
  updateHandoverDraftSchema,
  validateMandatoryHandoverContent,
  type AcknowledgeHandoverInput,
  type CancelHandoverInput,
  type CreateHandoverInput,
  type HandoverListQueryInput,
  type RejectHandoverInput,
  type ReviseHandoverInput,
  type UpdateHandoverDraftInput,
} from "../validators/handover.validators";

function generateHandoverCode(): string {
  const year = new Date().getUTCFullYear();
  const suffix = randomBytes(3).toString("hex").toUpperCase();
  return `HND-${year}-${suffix}`;
}

function toHandoverDto(
  record: HandoverRecord,
  emailDispatchStatus?: HandoverDto["emailDispatchStatus"],
): HandoverDto {
  return {
    id: record.id,
    handoverCode: record.handoverCode,
    status: record.status,
    handoverTitle: record.handoverTitle,
    projectId: record.projectId,
    projectCode: record.project.projectCode,
    projectTitle: record.project.title,
    projectStatus: record.project.status,
    clientId: record.project.client.id,
    clientName: record.project.client.companyName,
    outgoingEmployee: {
      id: record.outgoingEmployee.id,
      userId: record.outgoingEmployee.userId,
      name: record.outgoingEmployee.user.name,
      email: record.outgoingEmployee.user.email,
      designation: record.outgoingEmployee.designation,
    },
    incomingEmployee: {
      id: record.incomingEmployee.id,
      userId: record.incomingEmployee.userId,
      name: record.incomingEmployee.user.name,
      email: record.incomingEmployee.user.email,
      designation: record.incomingEmployee.designation,
    },
    acknowledgedBy: record.acknowledgedBy
      ? {
          id: record.acknowledgedBy.id,
          name: record.acknowledgedBy.user.name,
          designation: record.acknowledgedBy.designation,
        }
      : null,
    relatedInteraction: record.relatedInteraction
      ? {
          id: record.relatedInteraction.id,
          channel: record.relatedInteraction.channel,
          direction: record.relatedInteraction.direction,
          subject: record.relatedInteraction.subject,
          occurredAt: record.relatedInteraction.occurredAt.toISOString(),
          nextFollowUpAt: record.relatedInteraction.nextFollowUpAt
            ? record.relatedInteraction.nextFollowUpAt.toISOString()
            : null,
        }
      : null,
    supersedesHandover: record.supersedesHandover
      ? {
          id: record.supersedesHandover.id,
          handoverCode: record.supersedesHandover.handoverCode,
          status: record.supersedesHandover.status,
          handoverAt: record.supersedesHandover.handoverAt.toISOString(),
        }
      : null,
    revisedByHandover: record.revisedByHandover
      ? {
          id: record.revisedByHandover.id,
          handoverCode: record.revisedByHandover.handoverCode,
          status: record.revisedByHandover.status,
          handoverAt: record.revisedByHandover.handoverAt.toISOString(),
        }
      : null,
    lastCommunication: record.lastCommunication,
    conversationStatus: record.conversationStatus,
    latestRequirements: record.latestRequirements,
    pendingActions: record.pendingActions,
    unresolvedIssues: record.unresolvedIssues,
    importantNotes: record.importantNotes,
    referenceLinks: record.referenceLinks,
    nextFollowUpAt: record.nextFollowUpAt ? record.nextFollowUpAt.toISOString() : null,
    handoverAt: record.handoverAt.toISOString(),
    submittedAt: record.submittedAt ? record.submittedAt.toISOString() : null,
    acknowledgedAt: record.acknowledgedAt ? record.acknowledgedAt.toISOString() : null,
    acknowledgementNote: record.acknowledgementNote,
    rejectedAt: record.rejectedAt ? record.rejectedAt.toISOString() : null,
    rejectionReason: record.rejectionReason,
    cancelledAt: record.cancelledAt ? record.cancelledAt.toISOString() : null,
    cancellationReason: record.cancellationReason,
    updatedAt: record.updatedAt.toISOString(),
    ...(emailDispatchStatus ? { emailDispatchStatus } : {}),
  };
}

async function assertEligibleIncomingSalesEmployee(
  db: DbClientLike,
  outgoingEmployeeId: string,
  incomingEmployeeId: string,
) {
  if (outgoingEmployeeId === incomingEmployeeId) {
    throw new BadRequestError("Outgoing and incoming Sales Members must be different employees.");
  }

  const incoming = await db.employee.findUnique({
    where: { id: incomingEmployeeId },
    select: {
      id: true,
      userId: true,
      isActive: true,
      user: {
        select: {
          name: true,
          email: true,
          isActive: true,
          userRoles: { select: { role: { select: { code: true } } } },
        },
      },
    },
  });

  if (!incoming || !incoming.isActive || !incoming.user.isActive) {
    throw new BadRequestError("Designated incoming employee must be an active employee account.");
  }

  const roles = incoming.user.userRoles.map((r) => r.role.code);
  if (!roles.includes("SALES_MEMBER") && !roles.includes("SALES_MANAGER")) {
    throw new BadRequestError(
      "Incoming handover recipient must hold SALES_MEMBER or SALES_MANAGER role.",
    );
  }

  return incoming;
}

async function dispatchHandoverEmailSafely(
  db: PrismaClient,
  params: {
    notificationId: string | null;
    recipientEmail: string;
    subject: string;
    text: string;
  },
): Promise<HandoverDto["emailDispatchStatus"]> {
  const res = await sendTransactionalEmail({
    to: params.recipientEmail,
    subject: params.subject,
    text: params.text,
  });

  if (params.notificationId && res.configured) {
    await db.notificationDelivery
      .create({
        data: {
          notificationId: params.notificationId,
          channel: "EMAIL",
          deliveryStatus: res.delivered ? "SENT" : "FAILED",
          sentAt: res.delivered ? new Date() : null,
          failureReason: res.delivered ? null : (res.reason ?? "SMTP delivery failed"),
        },
      })
      .catch(() => undefined);
  }

  return {
    attempted: res.configured,
    configured: res.configured,
    delivered: res.delivered,
    message: res.delivered
      ? `Email notification sent (${res.messageId ?? "accepted"}).`
      : (res.reason ?? "SMTP transport is not configured; email delivery skipped."),
  };
}

export async function getHandoverMetadata(
  db: DbClientLike,
  ctx: ServiceContext,
): Promise<HandoverMetadataDto> {
  await enforceServicePermission(db, ctx, PERMISSION_CODES.HANDOVERS_SUBMIT, {
    entityType: "SALES_HANDOVER",
    operation: "handover_metadata",
  });

  const data = await findHandoverCreationMetadata(db, ctx.actor);
  return {
    projects: data.projects.map((p) => ({
      id: p.id,
      projectCode: p.projectCode,
      title: p.title,
      status: p.status,
      clientId: p.client.id,
      clientName: p.client.companyName,
      recentInteractions: p.clientInteractions.map((ci) => ({
        id: ci.id,
        channel: ci.channel,
        direction: ci.direction,
        subject: ci.subject,
        occurredAt: ci.occurredAt.toISOString(),
      })),
    })),
    salesCandidates: data.salesCandidates.map((e) => ({
      employeeId: e.id,
      userId: e.userId,
      name: e.user.name,
      email: e.user.email,
      designation: e.designation,
      departmentName: e.department.name,
      roles: e.user.userRoles.map((r) => r.role.code),
    })),
  };
}

export async function listHandovers(
  db: DbClientLike,
  ctx: ServiceContext,
  rawQuery: Partial<HandoverListQueryInput> = {},
): Promise<PaginatedResult<HandoverDto>> {
  await enforceServicePermission(db, ctx, PERMISSION_CODES.HANDOVERS_SUBMIT, {
    entityType: "SALES_HANDOVER",
    operation: "list_handovers",
  });

  const query = parseOrThrow(handoverListQuerySchema, rawQuery);
  const result = await findPaginatedHandovers(db, ctx.actor, query);

  return {
    items: result.items.map((r) => toHandoverDto(r)),
    pagination: result.pagination,
  };
}

export async function getHandoverDetail(
  db: DbClientLike,
  ctx: ServiceContext,
  rawHandoverId: string,
): Promise<HandoverDto> {
  const handoverId = parseOrThrow(idSchema, rawHandoverId);
  await assertCanReadHandover(db, ctx.actor, handoverId, { ipAddress: ctx.ipAddress });

  const record = await findHandoverById(db, handoverId);
  if (!record) {
    throw new NotFoundError("Shift handover record not found.");
  }
  return toHandoverDto(record);
}

export async function createHandover(
  db: PrismaClient,
  ctx: ServiceContext,
  rawInput: CreateHandoverInput,
): Promise<HandoverDto> {
  const input = parseOrThrow(createHandoverSchema, rawInput);
  await assertCanAuthorHandover(db, ctx.actor, input.projectId, { ipAddress: ctx.ipAddress });

  if (!ctx.actor.employeeId) {
    throw new ForbiddenError("Active employee profile is required.");
  }

  const incoming = await assertEligibleIncomingSalesEmployee(
    db,
    ctx.actor.employeeId,
    input.incomingEmployeeId,
  );

  if (input.relatedInteractionId) {
    const interaction = await db.clientInteraction.findFirst({
      where: {
        id: input.relatedInteractionId,
        OR: [
          { projectId: input.projectId },
          { projectId: null },
        ],
      },
      select: { id: true },
    });
    if (!interaction) {
      throw new BadRequestError("Referenced client interaction was not found for this context.");
    }
  }

  const now = new Date();
  let createdId: string | null = null;
  let createdNotificationId: string | null = null;

  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const txOut = await runInTransaction(db, async (tx) => {
        const duplicate = await tx.salesHandoverNote.findFirst({
          where: {
            projectId: input.projectId,
            outgoingEmployeeId: ctx.actor.employeeId!,
            incomingEmployeeId: input.incomingEmployeeId,
            status: { in: ["DRAFT", "SUBMITTED"] },
          },
          select: { id: true, handoverCode: true, status: true },
        });
        if (duplicate) {
          throw new ConflictError(
            `An active ${duplicate.status.toLowerCase()} handover (${duplicate.handoverCode}) already exists for this recipient on this project.`,
          );
        }

        const project = await tx.project.findUnique({
          where: { id: input.projectId },
          select: { id: true, projectCode: true, title: true, status: true },
        });
        if (!project) throw new NotFoundError("Project not found.");
        if (project.status === "CANCELLED") {
          throw new ConflictError("Cannot create shift handover for a cancelled project.");
        }

        const status = input.submitImmediately ? "SUBMITTED" : "DRAFT";
        const handover = await tx.salesHandoverNote.create({
          data: {
            handoverCode: generateHandoverCode(),
            projectId: input.projectId,
            outgoingEmployeeId: ctx.actor.employeeId!,
            incomingEmployeeId: input.incomingEmployeeId,
            relatedInteractionId: input.relatedInteractionId ?? null,
            status,
            handoverTitle: input.handoverTitle ?? null,
            lastCommunication: input.lastCommunication,
            conversationStatus: input.conversationStatus,
            latestRequirements: input.latestRequirements,
            pendingActions: input.pendingActions,
            unresolvedIssues: input.unresolvedIssues ?? null,
            importantNotes: input.importantNotes ?? null,
            referenceLinks: input.referenceLinks ?? null,
            nextFollowUpAt: input.nextFollowUpAt ?? null,
            handoverAt: now,
            submittedAt: input.submitImmediately ? now : null,
          },
          select: { id: true, handoverCode: true },
        });

        await tx.projectActivity.create({
          data: {
            projectId: input.projectId,
            actorId: ctx.actor.employeeId!,
            eventType: input.submitImmediately ? "HANDOVER_SUBMITTED" : "HANDOVER_CREATED",
            entityType: "SALES_HANDOVER",
            entityId: handover.id,
            description: input.submitImmediately
              ? `Submitted shift handover ${handover.handoverCode} to ${incoming.user.name}.`
              : `Saved draft shift handover ${handover.handoverCode} for ${incoming.user.name}.`,
            createdAt: now,
          },
        });

        let notifId: string | null = null;
        if (input.submitImmediately) {
          const notif = await createInAppNotification(tx, {
            userId: incoming.userId,
            projectId: input.projectId,
            eventType: "HANDOVER",
            title: `Shift Handover Assigned: ${handover.handoverCode}`,
            message: `${ctx.actor.name} submitted handover ${handover.handoverCode} for ${project.projectCode} (${project.title}). Explicit acknowledgement is required.`,
            entityType: "SALES_HANDOVER",
            entityId: handover.id,
            actionUrl: `/handovers/${handover.id}`,
          });
          notifId = notif.id;
        }

        await writeSecurityAuditLog(tx, {
          actorId: ctx.actor.userId,
          entityType: "SALES_HANDOVER",
          entityId: handover.id,
          action: input.submitImmediately ? "HANDOVER_SUBMITTED" : "HANDOVER_CREATED",
          ipAddress: ctx.ipAddress,
          newValues: {
            handoverCode: handover.handoverCode,
            projectId: input.projectId,
            incomingEmployeeId: input.incomingEmployeeId,
            status,
          },
        });

        return { id: handover.id, notifId };
      });
      createdId = txOut.id;
      createdNotificationId = txOut.notifId;
      break;
    } catch (error) {
      if (isPrismaUniqueViolation(error) && attempt < 2) {
        const msg = error instanceof Error ? error.message : "";
        if (msg.includes("sales_handover_one_active_per_pair_idx")) {
          throw new ConflictError(
            "An active draft or submitted handover already exists for this project and recipient.",
          );
        }
        continue;
      }
      throw error;
    }
  }

  if (!createdId) {
    throw new ConflictError("Unable to create shift handover record.");
  }

  const loaded = await findHandoverById(db, createdId);
  if (!loaded) throw new NotFoundError("Created handover could not be loaded.");

  let emailStatus: HandoverDto["emailDispatchStatus"];
  if (input.submitImmediately) {
    emailStatus = await dispatchHandoverEmailSafely(db, {
      notificationId: createdNotificationId,
      recipientEmail: incoming.user.email,
      subject: `[DoptorTech PMS] Shift Handover ${loaded.handoverCode} (${loaded.project.projectCode})`,
      text: [
        `Hello ${incoming.user.name},`,
        "",
        `${ctx.actor.name} has submitted shift handover ${loaded.handoverCode} for project ${loaded.project.projectCode} — ${loaded.project.title}.`,
        `Pending Actions: ${loaded.pendingActions}`,
        loaded.nextFollowUpAt
          ? `Promised Follow-Up: ${loaded.nextFollowUpAt.toISOString().slice(0, 10)}`
          : "",
        "",
        "Please sign in to DoptorTech PMS to review the handover and record explicit acknowledgement.",
      ]
        .filter(Boolean)
        .join("\n"),
    });
  }

  return toHandoverDto(loaded, emailStatus);
}

export async function updateHandoverDraft(
  db: PrismaClient,
  ctx: ServiceContext,
  rawHandoverId: string,
  rawInput: UpdateHandoverDraftInput,
): Promise<HandoverDto> {
  const handoverId = parseOrThrow(idSchema, rawHandoverId);
  const input = parseOrThrow(updateHandoverDraftSchema, rawInput);
  await assertCanMutateOutgoingHandover(db, ctx.actor, handoverId, { ipAddress: ctx.ipAddress });

  await runInTransaction(db, async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "sales_handover_notes" WHERE "id" = ${handoverId}::uuid FOR UPDATE`;

    const existing = await tx.salesHandoverNote.findUnique({
      where: { id: handoverId },
      select: {
        id: true,
        handoverCode: true,
        status: true,
        outgoingEmployeeId: true,
        incomingEmployeeId: true,
        projectId: true,
      },
    });
    if (!existing) throw new NotFoundError("Shift handover record not found.");
    if (existing.status !== "DRAFT") {
      throw new ConflictError(
        `Submitted or completed handovers (${existing.status}) are immutable. Create a controlled revision instead.`,
      );
    }

    if (input.incomingEmployeeId && input.incomingEmployeeId !== existing.incomingEmployeeId) {
      await assertEligibleIncomingSalesEmployee(
        tx,
        existing.outgoingEmployeeId,
        input.incomingEmployeeId,
      );
    }

    await tx.salesHandoverNote.update({
      where: { id: handoverId },
      data: {
        ...(input.incomingEmployeeId !== undefined
          ? { incomingEmployeeId: input.incomingEmployeeId }
          : {}),
        ...(input.relatedInteractionId !== undefined
          ? { relatedInteractionId: input.relatedInteractionId }
          : {}),
        ...(input.handoverTitle !== undefined ? { handoverTitle: input.handoverTitle } : {}),
        ...(input.lastCommunication !== undefined
          ? { lastCommunication: input.lastCommunication }
          : {}),
        ...(input.conversationStatus !== undefined
          ? { conversationStatus: input.conversationStatus }
          : {}),
        ...(input.latestRequirements !== undefined
          ? { latestRequirements: input.latestRequirements }
          : {}),
        ...(input.pendingActions !== undefined ? { pendingActions: input.pendingActions } : {}),
        ...(input.unresolvedIssues !== undefined
          ? { unresolvedIssues: input.unresolvedIssues }
          : {}),
        ...(input.importantNotes !== undefined ? { importantNotes: input.importantNotes } : {}),
        ...(input.referenceLinks !== undefined ? { referenceLinks: input.referenceLinks } : {}),
        ...(input.nextFollowUpAt !== undefined ? { nextFollowUpAt: input.nextFollowUpAt } : {}),
      },
    });

    await writeSecurityAuditLog(tx, {
      actorId: ctx.actor.userId,
      entityType: "SALES_HANDOVER",
      entityId: handoverId,
      action: "HANDOVER_UPDATED",
      ipAddress: ctx.ipAddress,
      newValues: { handoverCode: existing.handoverCode },
    });
  });

  const loaded = await findHandoverById(db, handoverId);
  if (!loaded) throw new NotFoundError("Shift handover record could not be loaded.");
  return toHandoverDto(loaded);
}

export async function submitHandover(
  db: PrismaClient,
  ctx: ServiceContext,
  rawHandoverId: string,
): Promise<HandoverDto> {
  const handoverId = parseOrThrow(idSchema, rawHandoverId);
  await assertCanMutateOutgoingHandover(db, ctx.actor, handoverId, { ipAddress: ctx.ipAddress });

  if (!ctx.actor.employeeId) {
    throw new ForbiddenError("Active employee profile is required.");
  }

  const now = new Date();
  let notifId: string | null = null;
  let incomingEmail = "";
  let incomingName = "";

  await runInTransaction(db, async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "sales_handover_notes" WHERE "id" = ${handoverId}::uuid FOR UPDATE`;

    const existing = await tx.salesHandoverNote.findUnique({
      where: { id: handoverId },
      include: {
        project: { select: { projectCode: true, title: true } },
        incomingEmployee: {
          select: { id: true, userId: true, user: { select: { name: true, email: true } } },
        },
      },
    });
    if (!existing) throw new NotFoundError("Shift handover record not found.");
    if (existing.status !== "DRAFT") {
      throw new ConflictError(`Only DRAFT handovers can be submitted (current: ${existing.status}).`);
    }

    const issues = validateMandatoryHandoverContent({
      lastCommunication: existing.lastCommunication,
      conversationStatus: existing.conversationStatus,
      latestRequirements: existing.latestRequirements,
      pendingActions: existing.pendingActions,
      nextFollowUpAt: existing.nextFollowUpAt,
    });
    if (issues.length > 0) {
      throw new BadRequestError(issues[0]!.message);
    }

    await tx.salesHandoverNote.update({
      where: { id: handoverId },
      data: { status: "SUBMITTED", submittedAt: now },
    });

    await tx.projectActivity.create({
      data: {
        projectId: existing.projectId,
        actorId: ctx.actor.employeeId!,
        eventType: "HANDOVER_SUBMITTED",
        entityType: "SALES_HANDOVER",
        entityId: handoverId,
        description: `Submitted shift handover ${existing.handoverCode} to ${existing.incomingEmployee.user.name}.`,
        createdAt: now,
      },
    });

    const notif = await createInAppNotification(tx, {
      userId: existing.incomingEmployee.userId,
      projectId: existing.projectId,
      eventType: "HANDOVER",
      title: `Shift Handover Submitted: ${existing.handoverCode}`,
      message: `${ctx.actor.name} submitted handover ${existing.handoverCode} for ${existing.project.projectCode} (${existing.project.title}).`,
      entityType: "SALES_HANDOVER",
      entityId: handoverId,
      actionUrl: `/handovers/${handoverId}`,
    });
    notifId = notif.id;
    incomingEmail = existing.incomingEmployee.user.email;
    incomingName = existing.incomingEmployee.user.name;

    await writeSecurityAuditLog(tx, {
      actorId: ctx.actor.userId,
      entityType: "SALES_HANDOVER",
      entityId: handoverId,
      action: "HANDOVER_SUBMITTED",
      ipAddress: ctx.ipAddress,
      oldValues: { status: "DRAFT" },
      newValues: { status: "SUBMITTED", handoverCode: existing.handoverCode },
    });
  });

  const loaded = await findHandoverById(db, handoverId);
  if (!loaded) throw new NotFoundError("Submitted handover could not be loaded.");

  const emailStatus = await dispatchHandoverEmailSafely(db, {
    notificationId: notifId,
    recipientEmail: incomingEmail,
    subject: `[DoptorTech PMS] Shift Handover ${loaded.handoverCode} (${loaded.project.projectCode})`,
    text: `Hello ${incomingName},\n\nShift handover ${loaded.handoverCode} for ${loaded.project.projectCode} has been submitted for your explicit acknowledgement.`,
  });

  return toHandoverDto(loaded, emailStatus);
}

export async function acknowledgeHandover(
  db: PrismaClient,
  ctx: ServiceContext,
  rawHandoverId: string,
  rawInput: AcknowledgeHandoverInput = {},
): Promise<HandoverDto> {
  const handoverId = parseOrThrow(idSchema, rawHandoverId);
  const input = parseOrThrow(acknowledgeHandoverSchema, rawInput);
  await assertCanRespondToHandover(db, ctx.actor, handoverId, { ipAddress: ctx.ipAddress });

  if (!ctx.actor.employeeId) {
    throw new ForbiddenError("Active employee profile is required.");
  }

  const now = new Date();
  let notifId: string | null = null;
  let outgoingEmail = "";

  await runInTransaction(db, async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "sales_handover_notes" WHERE "id" = ${handoverId}::uuid FOR UPDATE`;

    const existing = await tx.salesHandoverNote.findUnique({
      where: { id: handoverId },
      include: {
        project: { select: { projectCode: true, title: true } },
        outgoingEmployee: { select: { userId: true, user: { select: { email: true, name: true } } } },
      },
    });
    if (!existing) throw new NotFoundError("Shift handover record not found.");
    if (existing.status !== "SUBMITTED") {
      throw new ConflictError(
        `Only SUBMITTED handovers can be acknowledged (current status: ${existing.status}).`,
      );
    }

    await tx.salesHandoverNote.update({
      where: { id: handoverId },
      data: {
        status: "ACKNOWLEDGED",
        acknowledgedAt: now,
        acknowledgedById: ctx.actor.employeeId!,
        acknowledgementNote: input.acknowledgementNote ?? null,
      },
    });

    await tx.projectActivity.create({
      data: {
        projectId: existing.projectId,
        actorId: ctx.actor.employeeId!,
        eventType: "HANDOVER_ACKNOWLEDGED",
        entityType: "SALES_HANDOVER",
        entityId: handoverId,
        description: `${ctx.actor.name} explicitly acknowledged shift handover ${existing.handoverCode}.`,
        createdAt: now,
      },
    });

    const notif = await createInAppNotification(tx, {
      userId: existing.outgoingEmployee.userId,
      projectId: existing.projectId,
      eventType: "HANDOVER",
      title: `Handover Acknowledged: ${existing.handoverCode}`,
      message: `${ctx.actor.name} acknowledged handover ${existing.handoverCode} for ${existing.project.projectCode}.`,
      entityType: "SALES_HANDOVER",
      entityId: handoverId,
      actionUrl: `/handovers/${handoverId}`,
    });
    notifId = notif.id;
    outgoingEmail = existing.outgoingEmployee.user.email;

    await writeSecurityAuditLog(tx, {
      actorId: ctx.actor.userId,
      entityType: "SALES_HANDOVER",
      entityId: handoverId,
      action: "HANDOVER_ACKNOWLEDGED",
      ipAddress: ctx.ipAddress,
      oldValues: { status: "SUBMITTED" },
      newValues: {
        status: "ACKNOWLEDGED",
        acknowledgedById: ctx.actor.employeeId!,
        acknowledgedAt: now.toISOString(),
      },
    });
  });

  const loaded = await findHandoverById(db, handoverId);
  if (!loaded) throw new NotFoundError("Acknowledged handover could not be loaded.");

  const emailStatus = await dispatchHandoverEmailSafely(db, {
    notificationId: notifId,
    recipientEmail: outgoingEmail,
    subject: `[DoptorTech PMS] Handover ${loaded.handoverCode} Acknowledged`,
    text: `${ctx.actor.name} has explicitly acknowledged shift handover ${loaded.handoverCode} for ${loaded.project.projectCode}.`,
  });

  return toHandoverDto(loaded, emailStatus);
}

export async function rejectHandover(
  db: PrismaClient,
  ctx: ServiceContext,
  rawHandoverId: string,
  rawInput: RejectHandoverInput,
): Promise<HandoverDto> {
  const handoverId = parseOrThrow(idSchema, rawHandoverId);
  const input = parseOrThrow(rejectHandoverSchema, rawInput);
  await assertCanRespondToHandover(db, ctx.actor, handoverId, { ipAddress: ctx.ipAddress });

  if (!ctx.actor.employeeId) {
    throw new ForbiddenError("Active employee profile is required.");
  }

  const now = new Date();
  await runInTransaction(db, async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "sales_handover_notes" WHERE "id" = ${handoverId}::uuid FOR UPDATE`;

    const existing = await tx.salesHandoverNote.findUnique({
      where: { id: handoverId },
      include: {
        project: { select: { projectCode: true } },
        outgoingEmployee: { select: { userId: true } },
      },
    });
    if (!existing) throw new NotFoundError("Shift handover record not found.");
    if (existing.status !== "SUBMITTED") {
      throw new ConflictError(
        `Only SUBMITTED handovers can be rejected (current status: ${existing.status}).`,
      );
    }

    await tx.salesHandoverNote.update({
      where: { id: handoverId },
      data: {
        status: "REJECTED",
        rejectedAt: now,
        rejectionReason: input.rejectionReason,
      },
    });

    await tx.projectActivity.create({
      data: {
        projectId: existing.projectId,
        actorId: ctx.actor.employeeId!,
        eventType: "HANDOVER_REJECTED",
        entityType: "SALES_HANDOVER",
        entityId: handoverId,
        description: `${ctx.actor.name} returned/rejected handover ${existing.handoverCode}: ${input.rejectionReason}`,
        createdAt: now,
      },
    });

    await createInAppNotification(tx, {
      userId: existing.outgoingEmployee.userId,
      projectId: existing.projectId,
      eventType: "HANDOVER",
      title: `Handover Returned/Rejected: ${existing.handoverCode}`,
      message: `${ctx.actor.name} rejected handover ${existing.handoverCode} on ${existing.project.projectCode}: ${input.rejectionReason}`,
      entityType: "SALES_HANDOVER",
      entityId: handoverId,
      actionUrl: `/handovers/${handoverId}`,
    });

    await writeSecurityAuditLog(tx, {
      actorId: ctx.actor.userId,
      entityType: "SALES_HANDOVER",
      entityId: handoverId,
      action: "HANDOVER_REJECTED",
      ipAddress: ctx.ipAddress,
      oldValues: { status: "SUBMITTED" },
      newValues: { status: "REJECTED", rejectionReason: input.rejectionReason },
    });
  });

  const loaded = await findHandoverById(db, handoverId);
  if (!loaded) throw new NotFoundError("Rejected handover could not be loaded.");
  return toHandoverDto(loaded);
}

export async function cancelHandover(
  db: PrismaClient,
  ctx: ServiceContext,
  rawHandoverId: string,
  rawInput: CancelHandoverInput,
): Promise<HandoverDto> {
  const handoverId = parseOrThrow(idSchema, rawHandoverId);
  const input = parseOrThrow(cancelHandoverSchema, rawInput);
  await assertCanMutateOutgoingHandover(db, ctx.actor, handoverId, { ipAddress: ctx.ipAddress });

  if (!ctx.actor.employeeId) {
    throw new ForbiddenError("Active employee profile is required.");
  }

  const now = new Date();
  await runInTransaction(db, async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "sales_handover_notes" WHERE "id" = ${handoverId}::uuid FOR UPDATE`;

    const existing = await tx.salesHandoverNote.findUnique({
      where: { id: handoverId },
      select: {
        id: true,
        handoverCode: true,
        projectId: true,
        status: true,
        incomingEmployee: { select: { userId: true } },
      },
    });
    if (!existing) throw new NotFoundError("Shift handover record not found.");
    if (existing.status !== "DRAFT" && existing.status !== "SUBMITTED") {
      throw new ConflictError(`Cannot cancel handover with status ${existing.status}.`);
    }

    await tx.salesHandoverNote.update({
      where: { id: handoverId },
      data: {
        status: "CANCELLED",
        cancelledAt: now,
        cancellationReason: input.cancellationReason,
      },
    });

    await tx.projectActivity.create({
      data: {
        projectId: existing.projectId,
        actorId: ctx.actor.employeeId!,
        eventType: "HANDOVER_CANCELLED",
        entityType: "SALES_HANDOVER",
        entityId: handoverId,
        description: `Cancelled shift handover ${existing.handoverCode}: ${input.cancellationReason}`,
        createdAt: now,
      },
    });

    if (existing.status === "SUBMITTED") {
      await createInAppNotification(tx, {
        userId: existing.incomingEmployee.userId,
        projectId: existing.projectId,
        eventType: "HANDOVER",
        title: `Handover Cancelled: ${existing.handoverCode}`,
        message: `Shift handover ${existing.handoverCode} was cancelled: ${input.cancellationReason}`,
        entityType: "SALES_HANDOVER",
        entityId: handoverId,
        actionUrl: `/handovers/${handoverId}`,
      });
    }

    await writeSecurityAuditLog(tx, {
      actorId: ctx.actor.userId,
      entityType: "SALES_HANDOVER",
      entityId: handoverId,
      action: "HANDOVER_CANCELLED",
      ipAddress: ctx.ipAddress,
      oldValues: { status: existing.status },
      newValues: { status: "CANCELLED", cancellationReason: input.cancellationReason },
    });
  });

  const loaded = await findHandoverById(db, handoverId);
  if (!loaded) throw new NotFoundError("Cancelled handover could not be loaded.");
  return toHandoverDto(loaded);
}

/**
 * Creates a controlled revision of a SUBMITTED or REJECTED handover without silently altering historical records.
 */
export async function reviseHandover(
  db: PrismaClient,
  ctx: ServiceContext,
  rawHandoverId: string,
  rawInput: ReviseHandoverInput,
): Promise<HandoverDto> {
  const handoverId = parseOrThrow(idSchema, rawHandoverId);
  const input = parseOrThrow(reviseHandoverSchema, rawInput);
  await assertCanMutateOutgoingHandover(db, ctx.actor, handoverId, { ipAddress: ctx.ipAddress });

  if (!ctx.actor.employeeId) {
    throw new ForbiddenError("Active employee profile is required.");
  }

  const now = new Date();
  let revisedId: string | null = null;
  let notifId: string | null = null;
  let recipientEmail = "";
  let recipientName = "";

  await runInTransaction(db, async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "sales_handover_notes" WHERE "id" = ${handoverId}::uuid FOR UPDATE`;

    const existing = await tx.salesHandoverNote.findUnique({
      where: { id: handoverId },
      include: {
        revisedByHandover: { select: { id: true, handoverCode: true } },
        project: { select: { projectCode: true, title: true } },
      },
    });
    if (!existing) throw new NotFoundError("Shift handover record not found.");
    if (existing.revisedByHandover) {
      throw new ConflictError(
        `Handover ${existing.handoverCode} has already been superseded by ${existing.revisedByHandover.handoverCode}.`,
      );
    }
    if (existing.status !== "SUBMITTED" && existing.status !== "REJECTED") {
      throw new ConflictError(
        `Only SUBMITTED or REJECTED handovers can be superseded with a revision (current: ${existing.status}).`,
      );
    }

    const targetIncomingId = input.incomingEmployeeId ?? existing.incomingEmployeeId;
    const incoming = await assertEligibleIncomingSalesEmployee(
      tx,
      existing.outgoingEmployeeId,
      targetIncomingId,
    );
    recipientEmail = incoming.user.email;
    recipientName = incoming.user.name;

    if (existing.status === "SUBMITTED") {
      await tx.salesHandoverNote.update({
        where: { id: existing.id },
        data: {
          status: "CANCELLED",
          cancelledAt: now,
          cancellationReason: "Superseded by controlled handover revision.",
        },
      });
    }

    const nextStatus = input.submitImmediately ? "SUBMITTED" : "DRAFT";
    const revision = await tx.salesHandoverNote.create({
      data: {
        handoverCode: generateHandoverCode(),
        projectId: existing.projectId,
        outgoingEmployeeId: existing.outgoingEmployeeId,
        incomingEmployeeId: targetIncomingId,
        relatedInteractionId: input.relatedInteractionId ?? existing.relatedInteractionId,
        supersedesHandoverId: existing.id,
        status: nextStatus,
        handoverTitle: input.handoverTitle ?? existing.handoverTitle,
        lastCommunication: input.lastCommunication,
        conversationStatus: input.conversationStatus,
        latestRequirements: input.latestRequirements,
        pendingActions: input.pendingActions,
        unresolvedIssues: input.unresolvedIssues ?? null,
        importantNotes: input.importantNotes ?? null,
        referenceLinks: input.referenceLinks ?? null,
        nextFollowUpAt: input.nextFollowUpAt ?? null,
        handoverAt: now,
        submittedAt: input.submitImmediately ? now : null,
      },
      select: { id: true, handoverCode: true },
    });

    await tx.projectActivity.create({
      data: {
        projectId: existing.projectId,
        actorId: ctx.actor.employeeId!,
        eventType: "HANDOVER_REVISED",
        entityType: "SALES_HANDOVER",
        entityId: revision.id,
        description: `Created controlled handover revision ${revision.handoverCode} superseding ${existing.handoverCode}.`,
        createdAt: now,
      },
    });

    if (input.submitImmediately) {
      const notif = await createInAppNotification(tx, {
        userId: incoming.userId,
        projectId: existing.projectId,
        eventType: "HANDOVER",
        title: `Revised Handover Assigned: ${revision.handoverCode}`,
        message: `${ctx.actor.name} submitted revised handover ${revision.handoverCode} (superseding ${existing.handoverCode}) for ${existing.project.projectCode}.`,
        entityType: "SALES_HANDOVER",
        entityId: revision.id,
        actionUrl: `/handovers/${revision.id}`,
      });
      notifId = notif.id;
    }

    await writeSecurityAuditLog(tx, {
      actorId: ctx.actor.userId,
      entityType: "SALES_HANDOVER",
      entityId: revision.id,
      action: "HANDOVER_REVISED",
      ipAddress: ctx.ipAddress,
      oldValues: { supersedesHandoverId: existing.id, priorCode: existing.handoverCode },
      newValues: { handoverCode: revision.handoverCode, status: nextStatus },
    });

    revisedId = revision.id;
  });

  if (!revisedId) {
    throw new ConflictError("Unable to create handover revision.");
  }

  const loaded = await findHandoverById(db, revisedId);
  if (!loaded) throw new NotFoundError("Revised handover could not be loaded.");

  let emailStatus: HandoverDto["emailDispatchStatus"];
  if (input.submitImmediately) {
    emailStatus = await dispatchHandoverEmailSafely(db, {
      notificationId: notifId,
      recipientEmail,
      subject: `[DoptorTech PMS] Revised Shift Handover ${loaded.handoverCode} (${loaded.project.projectCode})`,
      text: `Hello ${recipientName},\n\nRevised shift handover ${loaded.handoverCode} for ${loaded.project.projectCode} has been submitted for your explicit acknowledgement.`,
    });
  }

  return toHandoverDto(loaded, emailStatus);
}
