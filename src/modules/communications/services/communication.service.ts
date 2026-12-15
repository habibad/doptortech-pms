import "server-only";
import type { PrismaClient } from "@/generated/prisma/client";
import { BadRequestError, ForbiddenError, NotFoundError } from "@/lib/errors";
import { idSchema, parseOrThrow } from "@/lib/validations";
import { emitNotificationEvents } from "@/modules/notifications/services/notification-dispatcher.service";
import {
  getActiveUserIdsWithPermission,
  getProjectAssignedUserIds,
  getProjectIncludedDeveloperUserIds,
} from "@/modules/notifications/services/notification-recipients.service";
import { writeSecurityAuditLog } from "@/server/auth";
import {
  findClientInteractionById,
  findCommunicationMetadataOptions,
  findPaginatedClientInteractions,
  findProjectCommunicationSources,
  type ClientInteractionRecord,
  type DbClientLike,
  type PaginatedResult,
} from "@/server/repositories";
import {
  assertCanAccessProject,
  assertCanPostProjectUpdate,
  assertCanRecordClientInteraction,
  hasAnyPermission,
  PERMISSION_CODES,
} from "@/server/security";
import {
  runInTransaction,
  type ServiceContext,
} from "@/server/services/base-service";
import type {
  ClientCommunicationDto,
  CommunicationMetadataDto,
  ProjectCommunicationTimelineItemDto,
} from "../types/communication.types";
import {
  COMMUNICATION_CHANNEL_LABELS,
  communicationListQuerySchema,
  createClientCommunicationSchema,
  createInternalNoteSchema,
  updateFollowUpSchema,
  type CommunicationListQueryInput,
  type CreateClientCommunicationInput,
  type CreateInternalNoteInput,
  type UpdateFollowUpInput,
} from "../validators/communication.validators";

function toClientCommunicationDto(record: ClientInteractionRecord): ClientCommunicationDto {
  return {
    id: record.id,
    projectId: record.project?.id ?? null,
    projectCode: record.project?.projectCode ?? null,
    projectTitle: record.project?.title ?? null,
    queryId: record.query?.id ?? null,
    queryCode: record.query?.queryCode ?? null,
    querySubject: record.query?.subject ?? null,
    clientId: record.client.id,
    clientName: record.client.companyName,
    clientContactId: record.clientContact?.id ?? "",
    contactName: record.clientContact?.name ?? "Unknown Contact",
    contactEmail: record.clientContact?.email ?? "",
    handledById: record.handledById,
    handledByName: record.handledBy.user.name,
    handledByDesignation: record.handledBy.designation,
    channel: record.channel,
    direction: record.direction,
    subject: record.subject,
    summary: record.summary,
    outcome: record.outcome,
    referenceUrl: record.referenceUrl,
    isManuallyRecorded: record.isManuallyRecorded,
    occurredAt: record.occurredAt.toISOString(),
    nextFollowUpAt: record.nextFollowUpAt ? record.nextFollowUpAt.toISOString() : null,
    followUpCompletedAt: record.followUpCompletedAt
      ? record.followUpCompletedAt.toISOString()
      : null,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

export async function getCommunicationMetadata(
  db: DbClientLike,
  ctx: ServiceContext,
): Promise<CommunicationMetadataDto> {
  const allowed = hasAnyPermission(ctx.actor, [
    PERMISSION_CODES.QUERIES_CREATE,
    PERMISSION_CODES.QUERIES_READ,
    PERMISSION_CODES.HANDOVERS_SUBMIT,
    PERMISSION_CODES.PROJECTS_READ_ALL,
    PERMISSION_CODES.PROJECTS_ASSIGN_SALES_MEMBER,
    PERMISSION_CODES.TASKS_MANAGE,
    PERMISSION_CODES.DELIVERABLES_SUBMIT,
    PERMISSION_CODES.SYSTEM_MANAGE,
  ]);
  if (!allowed) {
    throw new ForbiddenError("You do not have permission to view project communication metadata.");
  }

  const data = await findCommunicationMetadataOptions(db, ctx.actor);
  return {
    projects: data.projects.map((p) => ({
      id: p.id,
      projectCode: p.projectCode,
      title: p.title,
      clientId: p.clientId,
      clientName: p.client.companyName,
      queryId: p.deal?.queryId ?? null,
      contacts: p.client.contacts.map((c) => ({
        id: c.id,
        name: c.name,
        email: c.email,
        designation: c.designation,
        isPrimary: c.isPrimary,
      })),
    })),
  };
}

export async function listClientCommunications(
  db: DbClientLike,
  ctx: ServiceContext,
  rawQuery: Partial<CommunicationListQueryInput> = {},
): Promise<PaginatedResult<ClientCommunicationDto>> {
  const allowed = hasAnyPermission(ctx.actor, [
    PERMISSION_CODES.QUERIES_READ,
    PERMISSION_CODES.QUERIES_CREATE,
    PERMISSION_CODES.HANDOVERS_SUBMIT,
    PERMISSION_CODES.PROJECTS_READ_ALL,
    PERMISSION_CODES.PROJECTS_ASSIGN_SALES_MEMBER,
    PERMISSION_CODES.SYSTEM_MANAGE,
  ]);
  if (!allowed) {
    throw new ForbiddenError("You do not have permission to view client communication history.");
  }

  const query = parseOrThrow(communicationListQuerySchema, rawQuery);
  if (query.projectId) {
    await assertCanAccessProject(db, ctx.actor, query.projectId, { ipAddress: ctx.ipAddress });
  }

  const result = await findPaginatedClientInteractions(db, ctx.actor, query);
  return {
    items: result.items.map(toClientCommunicationDto),
    pagination: result.pagination,
  };
}

export async function createClientCommunication(
  db: PrismaClient,
  ctx: ServiceContext,
  rawInput: CreateClientCommunicationInput,
): Promise<ClientCommunicationDto> {
  const input = parseOrThrow(createClientCommunicationSchema, rawInput);
  await assertCanRecordClientInteraction(
    db,
    ctx.actor,
    { projectId: input.projectId, queryId: input.queryId },
    { ipAddress: ctx.ipAddress },
  );

  if (!ctx.actor.employeeId) {
    throw new ForbiddenError("Active employee profile is required.");
  }

  const resolvedProjectId = input.projectId ?? null;
  let resolvedQueryId = input.queryId ?? null;
  let resolvedClientId: string | null = null;
  let preferredContactId: string | null = null;
  let projectMeta: { projectCode: string; title: string } | null = null;

  if (resolvedProjectId) {
    const project = await db.project.findUnique({
      where: { id: resolvedProjectId },
      select: {
        id: true,
        projectCode: true,
        title: true,
        clientId: true,
        deal: { select: { queryId: true } },
      },
    });
    if (!project) throw new NotFoundError("Project not found.");
    resolvedClientId = project.clientId;
    projectMeta = { projectCode: project.projectCode, title: project.title };
    if (!resolvedQueryId && project.deal?.queryId) {
      resolvedQueryId = project.deal.queryId;
    }
  } else if (resolvedQueryId) {
    const query = await db.clientQuery.findUnique({
      where: { id: resolvedQueryId },
      select: { id: true, clientId: true, clientContactId: true },
    });
    if (!query) throw new NotFoundError("Client query not found.");
    resolvedClientId = query.clientId;
    preferredContactId = query.clientContactId;
  }

  if (!resolvedClientId) {
    throw new BadRequestError("Unable to resolve client organization for this communication.");
  }

  let resolvedContactId = input.clientContactId ?? preferredContactId;
  if (input.clientContactId) {
    const contact = await db.clientContact.findFirst({
      where: { id: input.clientContactId, clientId: resolvedClientId },
      select: { id: true },
    });
    if (!contact) {
      throw new BadRequestError("Selected contact does not belong to the target client.");
    }
    resolvedContactId = contact.id;
  } else if (!resolvedContactId) {
    const fallback = await db.clientContact.findFirst({
      where: { clientId: resolvedClientId },
      orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }],
      select: { id: true },
    });
    resolvedContactId = fallback?.id ?? null;
  }

  if (!resolvedContactId) {
    throw new BadRequestError(
      "Register at least one client contact before recording a manual client communication.",
    );
  }

  const now = new Date();
  const occurredAt = input.occurredAt ?? now;

  const createdId = await runInTransaction(db, async (tx) => {
    const created = await tx.clientInteraction.create({
      data: {
        projectId: resolvedProjectId,
        queryId: resolvedQueryId,
        clientId: resolvedClientId!,
        clientContactId: resolvedContactId!,
        handledById: ctx.actor.employeeId!,
        channel: input.channel,
        direction: input.direction,
        subject: input.subject,
        summary: input.summary,
        outcome: input.outcome ?? null,
        referenceUrl: input.referenceUrl ?? null,
        isManuallyRecorded: true,
        occurredAt,
        nextFollowUpAt: input.nextFollowUpAt ?? null,
      },
      select: { id: true },
    });

    if (resolvedQueryId && input.nextFollowUpAt) {
      await tx.clientQuery.update({
        where: { id: resolvedQueryId },
        data: { nextFollowUpAt: input.nextFollowUpAt },
      });
    }

    if (resolvedProjectId) {
      await tx.projectActivity.create({
        data: {
          projectId: resolvedProjectId,
          actorId: ctx.actor.employeeId!,
          eventType: "CLIENT_INTERACTION_RECORDED",
          entityType: "CLIENT_INTERACTION",
          entityId: created.id,
          description: `Manually logged ${COMMUNICATION_CHANNEL_LABELS[input.channel]} (${input.direction.toLowerCase()}): ${input.subject}`,
          createdAt: now,
        },
      });

      const [assignedUserIds, includedDevIds, adminIds] = await Promise.all([
        getProjectAssignedUserIds(tx, resolvedProjectId),
        getProjectIncludedDeveloperUserIds(tx, resolvedProjectId),
        getActiveUserIdsWithPermission(tx, PERMISSION_CODES.SYSTEM_MANAGE),
      ]);
      await emitNotificationEvents(tx, [
        {
          recipientUserIds: [...assignedUserIds, ...includedDevIds, ...adminIds],
          actorUserId: ctx.actor.userId,
          projectId: resolvedProjectId,
          eventType: "CLIENT_INTERACTION_RECORDED",
          title: `Client Interaction Logged (${projectMeta?.projectCode ?? "Project"}): ${input.subject}`,
          message: `${ctx.actor.name} logged a ${COMMUNICATION_CHANNEL_LABELS[input.channel]} (${input.direction.toLowerCase()}) interaction: ${input.subject}.`,
          entityType: "CLIENT_INTERACTION",
          entityId: created.id,
          actionUrl: `/projects/${resolvedProjectId}`,
          dedupeKey: "interaction-logged",
        },
      ]);
    }

    if (resolvedQueryId) {
      await tx.queryActivity.create({
        data: {
          queryId: resolvedQueryId,
          employeeId: ctx.actor.employeeId!,
          activityType: "CLIENT_INTERACTION",
          description: `[Manual ${input.channel}/${input.direction}] ${input.subject} — ${input.summary}`,
          activityAt: occurredAt,
        },
      });
    }

    await writeSecurityAuditLog(tx, {
      actorId: ctx.actor.userId,
      entityType: "CLIENT_INTERACTION",
      entityId: created.id,
      action: "CLIENT_INTERACTION_RECORDED",
      ipAddress: ctx.ipAddress,
      newValues: {
        projectId: resolvedProjectId,
        queryId: resolvedQueryId,
        clientId: resolvedClientId,
        channel: input.channel,
        direction: input.direction,
        isManuallyRecorded: true,
      },
    });

    return created.id;
  });

  const loaded = await findClientInteractionById(db, createdId);
  if (!loaded) throw new NotFoundError("Created client communication record could not be loaded.");
  return toClientCommunicationDto(loaded);
}

/**
 * Updates follow-up status / next follow-up date / outcome without mutating historical interaction text.
 */
export async function updateClientCommunicationFollowUp(
  db: PrismaClient,
  ctx: ServiceContext,
  rawInteractionId: string,
  rawInput: UpdateFollowUpInput,
): Promise<ClientCommunicationDto> {
  const interactionId = parseOrThrow(idSchema, rawInteractionId);
  const input = parseOrThrow(updateFollowUpSchema, rawInput);

  const existing = await db.clientInteraction.findUnique({
    where: { id: interactionId },
    select: {
      id: true,
      projectId: true,
      queryId: true,
      nextFollowUpAt: true,
      followUpCompletedAt: true,
      outcome: true,
    },
  });
  if (!existing) {
    throw new NotFoundError("Client interaction record not found.");
  }

  await assertCanRecordClientInteraction(
    db,
    ctx.actor,
    { projectId: existing.projectId, queryId: existing.queryId },
    { ipAddress: ctx.ipAddress },
  );

  const now = new Date();
  await runInTransaction(db, async (tx) => {
    const nextFollowUpCompletedAt =
      input.markFollowUpCompleted === true
        ? now
        : input.markFollowUpCompleted === false
          ? null
          : existing.followUpCompletedAt;

    await tx.clientInteraction.update({
      where: { id: interactionId },
      data: {
        ...(input.nextFollowUpAt !== undefined ? { nextFollowUpAt: input.nextFollowUpAt } : {}),
        ...(input.markFollowUpCompleted !== undefined
          ? { followUpCompletedAt: nextFollowUpCompletedAt }
          : {}),
        ...(input.outcome !== undefined ? { outcome: input.outcome } : {}),
      },
    });

    if (existing.projectId && input.markFollowUpCompleted !== undefined) {
      await tx.projectActivity.create({
        data: {
          projectId: existing.projectId,
          actorId: ctx.actor.employeeId!,
          eventType: "FOLLOW_UP_UPDATED",
          entityType: "CLIENT_INTERACTION",
          entityId: existing.id,
          description: input.markFollowUpCompleted
            ? "Marked client interaction follow-up completed."
            : "Reopened client interaction follow-up.",
          createdAt: now,
        },
      });
    }

    await writeSecurityAuditLog(tx, {
      actorId: ctx.actor.userId,
      entityType: "CLIENT_INTERACTION",
      entityId: interactionId,
      action: "CLIENT_INTERACTION_UPDATED",
      ipAddress: ctx.ipAddress,
      oldValues: {
        nextFollowUpAt: existing.nextFollowUpAt?.toISOString() ?? null,
        followUpCompletedAt: existing.followUpCompletedAt?.toISOString() ?? null,
        outcome: existing.outcome,
      },
      newValues: {
        nextFollowUpAt:
          input.nextFollowUpAt !== undefined
            ? input.nextFollowUpAt?.toISOString() ?? null
            : existing.nextFollowUpAt?.toISOString() ?? null,
        followUpCompletedAt: nextFollowUpCompletedAt?.toISOString() ?? null,
      },
    });
  });

  const loaded = await findClientInteractionById(db, interactionId);
  if (!loaded) throw new NotFoundError("Updated interaction could not be loaded.");
  return toClientCommunicationDto(loaded);
}

/**
 * Records an internal communication note (`visibility: INTERNAL`) on a Project via `ProjectUpdate`.
 * Internal notes are never marked as client-facing interactions.
 */
export async function createInternalCommunicationNote(
  db: PrismaClient,
  ctx: ServiceContext,
  rawInput: CreateInternalNoteInput,
) {
  const input = parseOrThrow(createInternalNoteSchema, rawInput);
  await assertCanPostProjectUpdate(db, ctx.actor, input.projectId, "SALES_UPDATE", {
    ipAddress: ctx.ipAddress,
  });

  if (!ctx.actor.employeeId) {
    throw new ForbiddenError("Active employee profile is required.");
  }

  const now = new Date();
  return runInTransaction(db, async (tx) => {
    const project = await tx.project.findUnique({
      where: { id: input.projectId },
      select: { projectCode: true, title: true },
    });
    if (!project) throw new NotFoundError("Project not found.");

    const created = await tx.projectUpdate.create({
      data: {
        projectId: input.projectId,
        taskId: input.taskId ?? null,
        authorId: ctx.actor.employeeId!,
        updateType: "SALES_UPDATE",
        visibility: "INTERNAL",
        title: input.title,
        content: input.content,
        nextFollowUpAt: input.nextFollowUpAt ?? null,
        structuredData: { internalCommunicationNote: true },
      },
      select: { id: true, title: true, content: true, createdAt: true },
    });

    await tx.projectActivity.create({
      data: {
        projectId: input.projectId,
        actorId: ctx.actor.employeeId!,
        eventType: "INTERNAL_NOTE_ADDED",
        entityType: "PROJECT_UPDATE",
        entityId: created.id,
        description: `Recorded internal note: ${input.title}`,
        createdAt: now,
      },
    });

    const [assignedUserIds, includedDevIds, adminIds] = await Promise.all([
      getProjectAssignedUserIds(tx, input.projectId),
      getProjectIncludedDeveloperUserIds(tx, input.projectId),
      getActiveUserIdsWithPermission(tx, PERMISSION_CODES.SYSTEM_MANAGE),
    ]);
    await emitNotificationEvents(tx, [
      {
        recipientUserIds: [...assignedUserIds, ...includedDevIds, ...adminIds],
        actorUserId: ctx.actor.userId,
        projectId: input.projectId,
        eventType: "INTERNAL_NOTE_ADDED",
        title: `Project Communication Note (${project.projectCode}): ${input.title}`,
        message: `${ctx.actor.name} posted an internal team note on ${project.projectCode} (${project.title}).`,
        entityType: "PROJECT_UPDATE",
        entityId: created.id,
        actionUrl: `/projects/${input.projectId}`,
        dedupeKey: "internal-note",
      },
    ]);

    await writeSecurityAuditLog(tx, {
      actorId: ctx.actor.userId,
      entityType: "PROJECT_UPDATE",
      entityId: created.id,
      action: "COMMUNICATION_NOTE_CREATED",
      ipAddress: ctx.ipAddress,
      newValues: {
        projectId: input.projectId,
        visibility: "INTERNAL",
        title: input.title,
      },
    });

    return {
      id: created.id,
      projectId: input.projectId,
      title: created.title,
      content: created.content,
      visibility: "INTERNAL" as const,
      createdAt: created.createdAt.toISOString(),
    };
  });
}

/**
 * Returns the unified, strictly chronological communication timeline for an accessible Project,
 * separating client-facing manual interactions from internal notes, developer updates, and handovers.
 */
export async function getProjectCommunicationTimeline(
  db: DbClientLike,
  ctx: ServiceContext,
  rawProjectId: string,
): Promise<{
  project: { id: string; projectCode: string; title: string };
  items: ProjectCommunicationTimelineItemDto[];
}> {
  const projectId = parseOrThrow(idSchema, rawProjectId);
  await assertCanAccessProject(db, ctx.actor, projectId, { ipAddress: ctx.ipAddress });

  const sources = await findProjectCommunicationSources(db, projectId);
  if (!sources) {
    throw new NotFoundError("Project not found.");
  }

  const timeline: ProjectCommunicationTimelineItemDto[] = [];

  for (const ci of sources.interactions) {
    timeline.push({
      id: `interaction-${ci.id}`,
      kind: "CLIENT_FACING_MANUAL",
      isInternalOnly: false,
      isManuallyRecorded: ci.isManuallyRecorded,
      title: ci.subject,
      body: ci.summary,
      channelOrType: `${COMMUNICATION_CHANNEL_LABELS[ci.channel]} (Manual Record)`,
      directionLabel: ci.direction === "INBOUND" ? "Inbound" : "Outbound",
      occurredAt: ci.occurredAt.toISOString(),
      nextFollowUpAt: ci.nextFollowUpAt ? ci.nextFollowUpAt.toISOString() : null,
      followUpCompletedAt: ci.followUpCompletedAt ? ci.followUpCompletedAt.toISOString() : null,
      actorName: ci.handledBy.user.name,
      actorDesignation: ci.handledBy.designation,
      contactName: ci.clientContact?.name ?? null,
      outcome: ci.outcome,
      referenceUrl: ci.referenceUrl,
      relatedCode: ci.query?.queryCode ?? sources.project.projectCode,
    });
  }

  for (const upd of sources.updates) {
    const isClientFacingSummary = upd.visibility === "CLIENT_FACING_SUMMARY";
    const isDev = upd.updateType === "DEVELOPER_UPDATE";
    timeline.push({
      id: `update-${upd.id}`,
      kind: isDev
        ? "DEVELOPER_UPDATE"
        : isClientFacingSummary
          ? "CLIENT_FACING_SUMMARY"
          : "INTERNAL_NOTE",
      isInternalOnly: !isClientFacingSummary,
      isManuallyRecorded: false,
      title: upd.title,
      body: upd.content,
      channelOrType: isDev
        ? "Developer Technical Update"
        : isClientFacingSummary
          ? "Client-Facing Summary Note"
          : "Internal Sales Note",
      directionLabel: "Internal",
      occurredAt: upd.createdAt.toISOString(),
      nextFollowUpAt: upd.nextFollowUpAt ? upd.nextFollowUpAt.toISOString() : null,
      followUpCompletedAt: null,
      actorName: upd.author.user.name,
      actorDesignation: upd.author.designation,
      taskCode: upd.task?.taskCode ?? null,
      hasBlocker: upd.hasBlocker,
    });
  }

  for (const h of sources.handovers) {
    const canReadConfidentialHandover = hasAnyPermission(ctx.actor, [
      PERMISSION_CODES.HANDOVERS_SUBMIT,
      PERMISSION_CODES.TASKS_MANAGE,
      PERMISSION_CODES.PROJECTS_ASSIGN_MANAGERS,
      PERMISSION_CODES.SYSTEM_MANAGE,
    ]);
    const handoverBody = canReadConfidentialHandover
      ? `${h.lastCommunication} | Pending: ${h.pendingActions}`
      : `Sales responsibility transition (${h.status}): ${h.outgoingEmployee.user.name} → ${h.incomingEmployee.user.name}. Detailed handover remarks are restricted to Sales & PM.`;
    timeline.push({
      id: `handover-${h.id}`,
      kind: "SHIFT_HANDOVER",
      isInternalOnly: true,
      isManuallyRecorded: true,
      title: h.handoverTitle ?? `Shift Handover: ${h.outgoingEmployee.user.name} → ${h.incomingEmployee.user.name}`,
      body: handoverBody,
      channelOrType: "Shift Handover",
      directionLabel: "Internal",
      occurredAt: (h.submittedAt ?? h.handoverAt).toISOString(),
      nextFollowUpAt: canReadConfidentialHandover && h.nextFollowUpAt ? h.nextFollowUpAt.toISOString() : null,
      followUpCompletedAt: h.acknowledgedAt ? h.acknowledgedAt.toISOString() : null,
      actorName: `${h.outgoingEmployee.user.name} → ${h.incomingEmployee.user.name}`,
      actorDesignation: h.outgoingEmployee.designation,
      handoverStatus: h.status,
      relatedCode: h.handoverCode,
    });
  }

  for (const act of sources.activities) {
    timeline.push({
      id: `activity-${act.id}`,
      kind: "PROJECT_EVENT",
      isInternalOnly: true,
      isManuallyRecorded: false,
      title: act.eventType.replaceAll("_", " "),
      body: act.description,
      channelOrType: "Project Communication Milestone",
      directionLabel: "Internal",
      occurredAt: act.createdAt.toISOString(),
      nextFollowUpAt: null,
      followUpCompletedAt: null,
      actorName: act.actor.user.name,
      actorDesignation: act.actor.designation,
    });
  }

  timeline.sort((a, b) => Date.parse(b.occurredAt) - Date.parse(a.occurredAt));

  return {
    project: {
      id: sources.project.id,
      projectCode: sources.project.projectCode,
      title: sources.project.title,
    },
    items: timeline,
  };
}
