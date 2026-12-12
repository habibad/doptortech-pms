import "server-only";
import type { PrismaClient } from "@/generated/prisma/client";
import { BadRequestError, ForbiddenError, NotFoundError } from "@/lib/errors";
import { idSchema, parseOrThrow } from "@/lib/validations";
import { writeSecurityAuditLog } from "@/server/auth";
import {
  findPaginatedSalesActivities,
  findSalesActivityById,
  type ClientInteractionRecord,
  type DbClientLike,
  type PaginatedResult,
} from "@/server/repositories";
import { assertCanMutateQuery, PERMISSION_CODES } from "@/server/security";
import {
  enforceServicePermission,
  runInTransaction,
  type ServiceContext,
} from "@/server/services/base-service";
import type { SalesActivityDto } from "../types/sales.types";
import {
  createSalesActivitySchema,
  salesActivityListQuerySchema,
  type CreateSalesActivityInput,
  type SalesActivityListQueryInput,
} from "../validators/sales.validators";

function toSalesActivityDto(record: ClientInteractionRecord): SalesActivityDto {
  return {
    id: record.id,
    queryId: record.query?.id ?? null,
    queryCode: record.query?.queryCode ?? null,
    querySubject: record.query?.subject ?? null,
    projectId: record.project?.id ?? null,
    projectCode: record.project?.projectCode ?? null,
    clientId: record.client.id,
    clientName: record.client.companyName,
    clientContactId: record.clientContact?.id ?? null,
    contactName: record.clientContact?.name ?? null,
    handledById: record.handledById,
    handledByName: record.handledBy.user.name,
    handledByDesignation: record.handledBy.designation,
    channel: record.channel,
    direction: record.direction,
    subject: record.subject,
    summary: record.summary,
    occurredAt: record.occurredAt.toISOString(),
    nextFollowUpAt: record.nextFollowUpAt ? record.nextFollowUpAt.toISOString() : null,
    createdAt: record.createdAt.toISOString(),
  };
}

export async function listSalesActivities(
  db: DbClientLike,
  ctx: ServiceContext,
  rawQuery: Partial<SalesActivityListQueryInput> = {},
): Promise<PaginatedResult<SalesActivityDto>> {
  await enforceServicePermission(db, ctx, PERMISSION_CODES.QUERIES_READ, {
    entityType: "CLIENT_INTERACTION",
    operation: "list_sales_activities",
  });

  const query = parseOrThrow(salesActivityListQuerySchema, rawQuery);
  const result = await findPaginatedSalesActivities(db, {
    search: query.search,
    clientId: query.clientId,
    queryId: query.queryId,
    handledById: query.handledById,
    channel: query.channel,
    page: query.page,
    pageSize: query.pageSize,
  });

  return {
    items: result.items.map(toSalesActivityDto),
    pagination: result.pagination,
  };
}

export async function getSalesActivityById(
  db: DbClientLike,
  ctx: ServiceContext,
  rawId: string,
): Promise<SalesActivityDto> {
  const id = parseOrThrow(idSchema, rawId);
  await enforceServicePermission(db, ctx, PERMISSION_CODES.QUERIES_READ, {
    entityType: "CLIENT_INTERACTION",
    entityId: id,
    operation: "read_sales_activity",
  });

  const record = await findSalesActivityById(db, id);
  if (!record) {
    throw new NotFoundError("Sales interaction record not found.");
  }
  return toSalesActivityDto(record);
}

/**
 * Logs a client communication/sales activity against a ClientQuery, preserving audit & follow-up date.
 */
export async function createSalesActivity(
  db: PrismaClient | DbClientLike,
  ctx: ServiceContext,
  rawInput: CreateSalesActivityInput,
): Promise<SalesActivityDto> {
  const input = parseOrThrow(createSalesActivitySchema, rawInput);
  await assertCanMutateQuery(db, ctx.actor, input.queryId, { ipAddress: ctx.ipAddress });

  if (!ctx.actor.employeeId) {
    throw new ForbiddenError("An active employee profile is required to record interactions.");
  }

  const query = await db.clientQuery.findUnique({
    where: { id: input.queryId },
    select: { id: true, clientId: true, clientContactId: true, status: true },
  });
  if (!query) {
    throw new NotFoundError("Client query not found.");
  }

  let resolvedContactId = input.clientContactId ?? query.clientContactId;
  if (input.clientContactId) {
    const contact = await db.clientContact.findFirst({
      where: { id: input.clientContactId, clientId: query.clientId },
      select: { id: true },
    });
    if (!contact) {
      throw new BadRequestError("Selected contact does not belong to the query client.");
    }
    resolvedContactId = contact.id;
  } else if (!resolvedContactId) {
    const fallbackContact = await db.clientContact.findFirst({
      where: { clientId: query.clientId },
      orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }],
      select: { id: true },
    });
    resolvedContactId = fallbackContact?.id ?? null;
  }

  if (!resolvedContactId) {
    throw new BadRequestError(
      "Add at least one contact person to the client before logging a client interaction.",
    );
  }

  const now = new Date();
  const occurredAt = input.occurredAt ?? now;

  const createdId = await runInTransaction(db, async (tx) => {
    const interaction = await tx.clientInteraction.create({
      data: {
        queryId: query.id,
        clientId: query.clientId,
        clientContactId: resolvedContactId,
        handledById: ctx.actor.employeeId!,
        channel: input.channel,
        direction: input.direction,
        subject: input.subject,
        summary: input.summary,
        occurredAt,
        nextFollowUpAt: input.nextFollowUpAt ?? null,
      },
      select: { id: true },
    });

    if (input.nextFollowUpAt) {
      await tx.clientQuery.update({
        where: { id: query.id },
        data: { nextFollowUpAt: input.nextFollowUpAt },
      });
    }

    await tx.queryActivity.create({
      data: {
        queryId: query.id,
        employeeId: ctx.actor.employeeId!,
        activityType: "CLIENT_INTERACTION",
        description: `[${input.channel}/${input.direction}] ${input.subject} — ${input.summary}`,
        activityAt: occurredAt,
      },
    });

    await writeSecurityAuditLog(tx, {
      actorId: ctx.actor.userId,
      entityType: "CLIENT_INTERACTION",
      entityId: interaction.id,
      action: "CLIENT_INTERACTION_RECORDED",
      ipAddress: ctx.ipAddress,
      newValues: {
        queryId: query.id,
        clientId: query.clientId,
        channel: input.channel,
        direction: input.direction,
        subject: input.subject,
      },
    });

    return interaction.id;
  });

  const loaded = await findSalesActivityById(db, createdId);
  if (!loaded) {
    throw new NotFoundError("Created interaction could not be loaded.");
  }
  return toSalesActivityDto(loaded);
}
