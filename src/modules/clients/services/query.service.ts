import "server-only";
import { randomBytes } from "node:crypto";
import type { PrismaClient } from "@/generated/prisma/client";
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from "@/lib/errors";
import { idSchema, parseOrThrow } from "@/lib/validations";
import {
  dispatchQueuedEmailsSafely,
  emitNotificationEvents,
} from "@/modules/notifications/services/notification-dispatcher.service";
import { writeSecurityAuditLog } from "@/server/auth";
import {
  findPaginatedQueries,
  findQueryDetailById,
  findQueryMetadataOptions,
  isPrismaUniqueViolation,
  type DbClientLike,
  type PaginatedResult,
  type QuerySummaryRecord,
} from "@/server/repositories";
import {
  assertCanAssignQuerySales,
  assertCanMutateQuery,
  hasPermission,
  PERMISSION_CODES,
} from "@/server/security";
import {
  enforceServiceAnyPermission,
  enforceServicePermission,
  runInTransaction,
  type ServiceContext,
} from "@/server/services/base-service";
import type {
  QueryDetailDto,
  QueryMetadataDto,
  QuerySummaryDto,
} from "../types/crm.types";
import {
  isProfileTrackedLeadSource,
  isValidQueryStatusTransition,
} from "../validators/crm-lifecycle";
import {
  assignQuerySalesSchema,
  createQuerySchema,
  queryListQuerySchema,
  transitionQueryStatusSchema,
  updateQuerySchema,
  updateQuerySourceProfileSchema,
  type AssignQuerySalesInput,
  type CreateQueryInput,
  type QueryListQueryInput,
  type TransitionQueryStatusInput,
  type UpdateQueryInput,
  type UpdateQuerySourceProfileInput,
} from "../validators/crm.validators";

const SALES_ELIGIBLE_ROLES = new Set(["SALES_MEMBER", "SALES_MANAGER", "ADMIN_CEO"]);

function generateQueryCode(): string {
  const year = new Date().getUTCFullYear();
  const suffix = randomBytes(3).toString("hex").toUpperCase();
  return `QRY-${year}-${suffix}`;
}

export function toQuerySummaryDto(record: QuerySummaryRecord): QuerySummaryDto {
  const active = record.assignments[0];
  return {
    id: record.id,
    queryCode: record.queryCode,
    subject: record.subject,
    requirements: record.requirements,
    estimatedBudget: record.estimatedBudget.toString(),
    currency: record.currency,
    status: record.status,
    receivedAt: record.receivedAt.toISOString(),
    qualifiedAt: record.qualifiedAt ? record.qualifiedAt.toISOString() : null,
    nextFollowUpAt: record.nextFollowUpAt ? record.nextFollowUpAt.toISOString() : null,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
    client: record.client,
    clientContact: record.clientContact,
    leadSource: record.leadSource,
    sourceProfileName: record.sourceProfileName ?? null,
    services: record.services.map((s) => s.service),
    activeAssignment: active
      ? {
          id: active.id,
          assignedAt: active.assignedAt.toISOString(),
          employeeId: active.employee.id,
          name: active.employee.user.name,
          email: active.employee.user.email,
          designation: active.employee.designation,
        }
      : null,
    deal: record.deal
      ? {
          id: record.deal.id,
          dealCode: record.deal.dealCode,
          status: record.deal.status,
          confirmedBudget: record.deal.confirmedBudget.toString(),
          currency: record.deal.currency,
          confirmedAt: record.deal.confirmedAt.toISOString(),
        }
      : null,
    proposalsCount: record._count.proposals,
    activitiesCount: record._count.activities,
    negotiationsCount: record._count.negotiations,
  };
}

/**
 * Returns active lead sources, services, active/prospect clients, and eligible sales assignees.
 */
export async function getQueryMetadata(
  db: DbClientLike,
  ctx: ServiceContext,
): Promise<QueryMetadataDto> {
  await enforceServiceAnyPermission(
    db,
    ctx,
    [PERMISSION_CODES.QUERIES_READ, PERMISSION_CODES.QUERIES_CREATE],
    { entityType: "CLIENT_QUERY", operation: "read_query_metadata" },
  );

  const meta = await findQueryMetadataOptions(db);

  return {
    leadSources: meta.leadSources,
    sourceProfiles: meta.sourceProfiles,
    services: meta.services,
    clients: meta.clients,
    salesEmployees: meta.salesEmployees.map((emp) => ({
      employeeId: emp.id,
      userId: emp.userId,
      name: emp.user.name,
      email: emp.user.email,
      designation: emp.designation,
      roles: emp.user.userRoles.map((ur) => ur.role.code),
    })),
  };
}

/**
 * Lists paginated client queries using PostgreSQL filters and live RBAC `queries:read`.
 */
export async function listQueries(
  db: DbClientLike,
  ctx: ServiceContext,
  rawQuery: Partial<QueryListQueryInput> = {},
): Promise<PaginatedResult<QuerySummaryDto>> {
  await enforceServicePermission(db, ctx, PERMISSION_CODES.QUERIES_READ, {
    entityType: "CLIENT_QUERY",
    operation: "list_queries",
  });

  const query = parseOrThrow(queryListQuerySchema, rawQuery);
  const result = await findPaginatedQueries(db, {
    search: query.search,
    status: query.status,
    leadSourceId: query.leadSourceId,
    sourceProfileName: query.sourceProfileName,
    clientId: query.clientId,
    assignedEmployeeId: query.assignedEmployeeId,
    page: query.page,
    pageSize: query.pageSize,
  });

  return {
    items: result.items.map(toQuerySummaryDto),
    pagination: result.pagination,
  };
}

/**
 * Fetches full detail for a ClientQuery including contacts, assignment history, proposals, negotiations, and activities.
 */
export async function getQueryById(
  db: DbClientLike,
  ctx: ServiceContext,
  rawQueryId: string,
): Promise<QueryDetailDto> {
  const queryId = parseOrThrow(idSchema, rawQueryId);

  await enforceServicePermission(db, ctx, PERMISSION_CODES.QUERIES_READ, {
    entityType: "CLIENT_QUERY",
    entityId: queryId,
    operation: "read_query_detail",
  });

  const record = await findQueryDetailById(db, queryId);
  if (!record) {
    throw new NotFoundError("Client query not found.");
  }

  return {
    ...toQuerySummaryDto(record),
    clientContacts: record.client.contacts,
    activities: record.activities.map((a) => ({
      id: a.id,
      activityType: a.activityType,
      description: a.description,
      activityAt: a.activityAt.toISOString(),
      employeeName: a.employee.user.name,
      employeeEmail: a.employee.user.email,
      employeeDesignation: a.employee.designation,
    })),
    assignmentHistory: record.assignments.map((asg) => ({
      id: asg.id,
      assignedAt: asg.assignedAt.toISOString(),
      endedAt: asg.endedAt ? asg.endedAt.toISOString() : null,
      assignmentStatus: asg.assignmentStatus,
      employeeId: asg.employee.id,
      employeeName: asg.employee.user.name,
      employeeEmail: asg.employee.user.email,
      employeeDesignation: asg.employee.designation,
      assignedByName: asg.assignedBy.user.name,
    })),
    proposals: record.proposals.map((p) => ({
      id: p.id,
      proposalCode: p.proposalCode,
      versionNumber: p.versionNumber,
      scopeSummary: p.scopeSummary,
      totalAmount: p.totalAmount.toString(),
      currency: p.currency,
      status: p.status,
      validUntil: p.validUntil ? p.validUntil.toISOString().slice(0, 10) : null,
      notes: p.notes,
      sentAt: p.sentAt ? p.sentAt.toISOString() : null,
      acceptedAt: p.acceptedAt ? p.acceptedAt.toISOString() : null,
      createdAt: p.createdAt.toISOString(),
      createdByName: p.createdBy.user.name,
      items: p.items.map((item) => ({
        id: item.id,
        serviceId: item.serviceId,
        serviceName: item.service.name,
        scopeDescription: item.scopeDescription,
        amount: item.amount.toString(),
      })),
    })),
    negotiations: record.negotiations.map((n) => ({
      id: n.id,
      queryId: record.id,
      proposalId: n.proposalId,
      proposalCode: n.proposal?.proposalCode ?? null,
      proposalVersion: n.proposal?.versionNumber ?? null,
      previousAmount: n.previousAmount ? n.previousAmount.toString() : null,
      revisedAmount: n.revisedAmount ? n.revisedAmount.toString() : null,
      currency: n.currency,
      scopeNotes: n.scopeNotes,
      discussionSummary: n.discussionSummary,
      agreedTerms: n.agreedTerms,
      negotiatedAt: n.negotiatedAt.toISOString(),
      recordedByName: n.recordedBy.user.name,
      recordedByEmail: n.recordedBy.user.email,
    })),
    clientInteractions: record.clientInteractions.map((ci) => ({
      id: ci.id,
      channel: ci.channel,
      direction: ci.direction,
      subject: ci.subject,
      summary: ci.summary,
      occurredAt: ci.occurredAt.toISOString(),
      nextFollowUpAt: ci.nextFollowUpAt ? ci.nextFollowUpAt.toISOString() : null,
      contactName: ci.clientContact?.name ?? null,
      handledByName: ci.handledBy.user.name,
    })),
  };
}

/**
 * Creates a new ClientQuery starting cleanly at status `NEW`, linking Services, Activity, and Audit Log.
 */
export async function createQuery(
  db: PrismaClient | DbClientLike,
  ctx: ServiceContext,
  rawInput: CreateQueryInput,
): Promise<QuerySummaryDto> {
  await enforceServicePermission(db, ctx, PERMISSION_CODES.QUERIES_CREATE, {
    entityType: "CLIENT_QUERY",
    operation: "create_query",
  });

  if (!ctx.actor.employeeId) {
    throw new ForbiddenError("An active employee profile is required to create client queries.");
  }

  const input = parseOrThrow(createQuerySchema, rawInput);

  const [client, leadSource, validServices, validContact] = await Promise.all([
    db.client.findUnique({
      where: { id: input.clientId },
      select: { id: true, status: true, companyName: true },
    }),
    db.leadSource.findFirst({
      where: { id: input.leadSourceId, isActive: true },
      select: { id: true, name: true },
    }),
    db.service.findMany({
      where: { id: { in: input.serviceIds }, isActive: true },
      select: { id: true, name: true },
    }),
    input.clientContactId
      ? db.clientContact.findFirst({
          where: { id: input.clientContactId, clientId: input.clientId },
          select: { id: true },
        })
      : Promise.resolve(null),
  ]);

  if (!client || client.status === "INACTIVE") {
    throw new BadRequestError("Selected client does not exist or is inactive.");
  }
  if (!leadSource) {
    throw new BadRequestError("Selected lead source does not exist or is inactive.");
  }
  if (validServices.length !== input.serviceIds.length) {
    throw new BadRequestError("One or more requested services are invalid or inactive.");
  }
  if (input.clientContactId && !validContact) {
    throw new BadRequestError("Selected contact does not belong to the chosen client.");
  }

  const receivedAt = input.receivedAt ?? new Date();
  const normalizedProfileName = isProfileTrackedLeadSource(leadSource.name)
    ? (input.sourceProfileName ?? null)
    : null;

  let createdQueryId: string | null = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    const queryCode = generateQueryCode();
    try {
      createdQueryId = await runInTransaction(db, async (tx) => {
        const created = await tx.clientQuery.create({
          data: {
            queryCode,
            clientId: client.id,
            clientContactId: input.clientContactId,
            leadSourceId: leadSource.id,
            sourceProfileName: normalizedProfileName,
            subject: input.subject,
            requirements: input.requirements,
            estimatedBudget: input.estimatedBudget,
            currency: input.currency,
            status: "NEW",
            receivedAt,
            nextFollowUpAt: input.nextFollowUpAt ?? null,
            services: {
              createMany: {
                data: validServices.map((s) => ({ serviceId: s.id })),
              },
            },
          },
          select: { id: true, queryCode: true },
        });

        await tx.queryActivity.create({
          data: {
            queryId: created.id,
            employeeId: ctx.actor.employeeId!,
            activityType: "QUERY_CREATED",
            description: `Query ${created.queryCode} logged for ${client.companyName} via ${leadSource.name}${normalizedProfileName ? ` (Profile: ${normalizedProfileName})` : ""}.`,
          },
        });

        await writeSecurityAuditLog(tx, {
          actorId: ctx.actor.userId,
          entityType: "CLIENT_QUERY",
          entityId: created.id,
          action: "QUERY_CREATED",
          ipAddress: ctx.ipAddress,
          newValues: {
            queryCode: created.queryCode,
            clientId: client.id,
            leadSource: leadSource.name,
            sourceProfileName: normalizedProfileName,
            estimatedBudget: input.estimatedBudget,
            currency: input.currency,
            status: "NEW",
            serviceNames: validServices.map((s) => s.name),
          },
        });

        return created.id;
      });
      break;
    } catch (error) {
      if (isPrismaUniqueViolation(error) && attempt < 2) {
        continue;
      }
      throw error;
    }
  }

  if (!createdQueryId) {
    throw new ConflictError("Could not allocate a unique query code. Please retry.");
  }

  const loaded = await findQueryDetailById(db, createdQueryId);
  if (!loaded) {
    throw new NotFoundError("Created client query could not be loaded.");
  }
  return toQuerySummaryDto(loaded);
}

/**
 * Updates mutable ClientQuery metadata (subject, requirements, budget, source, services, follow-up).
 * Status changes and Sales Member assignments use dedicated validated endpoints.
 */
export async function updateQuery(
  db: PrismaClient | DbClientLike,
  ctx: ServiceContext,
  rawQueryId: string,
  rawInput: UpdateQueryInput,
): Promise<QuerySummaryDto> {
  const queryId = parseOrThrow(idSchema, rawQueryId);
  await assertCanMutateQuery(db, ctx.actor, queryId, { ipAddress: ctx.ipAddress });

  const input = parseOrThrow(updateQuerySchema, rawInput);
  const existing = await findQueryDetailById(db, queryId);
  if (!existing) {
    throw new NotFoundError("Client query not found.");
  }

  if (existing.status === "WON" && existing.deal) {
    throw new ConflictError("Won queries linked to a deal cannot be modified directly.");
  }

  const [leadSource, validServices, validContact] = await Promise.all([
    db.leadSource.findFirst({
      where: { id: input.leadSourceId, isActive: true },
      select: { id: true, name: true },
    }),
    db.service.findMany({
      where: { id: { in: input.serviceIds }, isActive: true },
      select: { id: true, name: true },
    }),
    input.clientContactId
      ? db.clientContact.findFirst({
          where: { id: input.clientContactId, clientId: existing.clientId },
          select: { id: true },
        })
      : Promise.resolve(null),
  ]);

  if (!leadSource) {
    throw new BadRequestError("Selected lead source does not exist or is inactive.");
  }
  if (validServices.length !== input.serviceIds.length) {
    throw new BadRequestError("One or more requested services are invalid or inactive.");
  }
  if (input.clientContactId && !validContact) {
    throw new BadRequestError("Selected contact does not belong to this client.");
  }

  const normalizedProfileName = isProfileTrackedLeadSource(leadSource.name)
    ? (input.sourceProfileName !== undefined
        ? input.sourceProfileName
        : existing.sourceProfileName)
    : null;

  await runInTransaction(db, async (tx) => {
    await tx.clientQuery.update({
      where: { id: queryId },
      data: {
        clientContactId: input.clientContactId,
        leadSourceId: leadSource.id,
        sourceProfileName: normalizedProfileName,
        subject: input.subject,
        requirements: input.requirements,
        estimatedBudget: input.estimatedBudget,
        currency: input.currency,
        nextFollowUpAt: input.nextFollowUpAt ?? null,
      },
    });

    await tx.queryService.deleteMany({ where: { queryId } });
    await tx.queryService.createMany({
      data: validServices.map((s) => ({ queryId, serviceId: s.id })),
    });

    await tx.queryActivity.create({
      data: {
        queryId,
        employeeId: ctx.actor.employeeId!,
        activityType: "QUERY_UPDATED",
        description: `Updated query details (source: ${leadSource.name}${normalizedProfileName ? ` / ${normalizedProfileName}` : ""}, budget: ${input.estimatedBudget} ${input.currency}, services: ${validServices.map((s) => s.name).join(", ")}).`,
      },
    });

    await writeSecurityAuditLog(tx, {
      actorId: ctx.actor.userId,
      entityType: "CLIENT_QUERY",
      entityId: queryId,
      action: "QUERY_UPDATED",
      ipAddress: ctx.ipAddress,
      oldValues: {
        subject: existing.subject,
        estimatedBudget: existing.estimatedBudget.toString(),
        currency: existing.currency,
        leadSourceId: existing.leadSourceId,
        sourceProfileName: existing.sourceProfileName,
      },
      newValues: {
        subject: input.subject,
        estimatedBudget: input.estimatedBudget,
        currency: input.currency,
        leadSourceId: leadSource.id,
        sourceProfileName: normalizedProfileName,
      },
    });
  });

  const loaded = await findQueryDetailById(db, queryId);
  if (!loaded) {
    throw new NotFoundError("Updated query could not be loaded.");
  }
  return toQuerySummaryDto(loaded);
}

/**
 * Updates only the Fiverr/Upwork `sourceProfileName` attribution on a query (including WON queries),
 * without altering commercial terms, pricing, status, or linked deals.
 */
export async function updateQuerySourceProfile(
  db: PrismaClient | DbClientLike,
  ctx: ServiceContext,
  rawQueryId: string,
  rawInput: UpdateQuerySourceProfileInput,
): Promise<QuerySummaryDto> {
  const queryId = parseOrThrow(idSchema, rawQueryId);
  await assertCanMutateQuery(db, ctx.actor, queryId, { ipAddress: ctx.ipAddress });

  if (!ctx.actor.employeeId) {
    throw new ForbiddenError("An active employee profile is required.");
  }

  const input = parseOrThrow(updateQuerySourceProfileSchema, rawInput);
  const existing = await findQueryDetailById(db, queryId);
  if (!existing) {
    throw new NotFoundError("Client query not found.");
  }
  if (!isProfileTrackedLeadSource(existing.leadSource.name)) {
    throw new BadRequestError(
      `Profile attribution is only supported for Fiverr and Upwork queries (current source: ${existing.leadSource.name}).`,
    );
  }

  await runInTransaction(db, async (tx) => {
    await tx.clientQuery.update({
      where: { id: queryId },
      data: { sourceProfileName: input.sourceProfileName },
    });

    await tx.queryActivity.create({
      data: {
        queryId,
        employeeId: ctx.actor.employeeId!,
        activityType: "QUERY_UPDATED",
        description: `Attributed ${existing.leadSource.name} profile: ${input.sourceProfileName}.`,
      },
    });

    await writeSecurityAuditLog(tx, {
      actorId: ctx.actor.userId,
      entityType: "CLIENT_QUERY",
      entityId: queryId,
      action: "QUERY_SOURCE_PROFILE_UPDATED",
      ipAddress: ctx.ipAddress,
      oldValues: { sourceProfileName: existing.sourceProfileName },
      newValues: { sourceProfileName: input.sourceProfileName },
    });
  });

  const loaded = await findQueryDetailById(db, queryId);
  if (!loaded) {
    throw new NotFoundError("Updated query could not be loaded.");
  }
  return toQuerySummaryDto(loaded);
}

/**
 * Assigns or reassigns an active sales-eligible employee to a ClientQuery (`queries:assign`).
 * Preserves full `query_assignments` history, transitions `NEW -> ASSIGNED`, sends in-app notification, and writes audit log.
 */
export async function assignQuerySalesMember(
  db: PrismaClient | DbClientLike,
  ctx: ServiceContext,
  rawQueryId: string,
  rawInput: AssignQuerySalesInput,
): Promise<QueryDetailDto> {
  const queryId = parseOrThrow(idSchema, rawQueryId);
  await assertCanAssignQuerySales(db, ctx.actor, queryId, { ipAddress: ctx.ipAddress });

  const input = parseOrThrow(assignQuerySalesSchema, rawInput);
  const existingQuery = await findQueryDetailById(db, queryId);
  if (!existingQuery) {
    throw new NotFoundError("Client query not found.");
  }

  if (existingQuery.status === "WON" || existingQuery.status === "LOST") {
    throw new ConflictError("Cannot assign a Sales Member to a closed (WON/LOST) query.");
  }

  const targetEmployee = await db.employee.findUnique({
    where: { id: input.employeeId },
    select: {
      id: true,
      userId: true,
      isActive: true,
      designation: true,
      user: {
        select: {
          id: true,
          name: true,
          email: true,
          isActive: true,
          userRoles: {
            select: { role: { select: { code: true } } },
          },
        },
      },
    },
  });

  if (!targetEmployee || !targetEmployee.isActive || !targetEmployee.user.isActive) {
    throw new BadRequestError("Target employee does not exist or is inactive.");
  }

  const targetRoles = targetEmployee.user.userRoles.map((ur) => ur.role.code);
  const isSalesEligible = targetRoles.some((code) => SALES_ELIGIBLE_ROLES.has(code));
  if (!isSalesEligible) {
    throw new BadRequestError(
      "Only active employees holding a Sales Member, Sales Manager, or Admin role can be assigned to a query.",
    );
  }

  const now = new Date();
  const previousActive = existingQuery.assignments.find(
    (a) => a.assignmentStatus === "ACTIVE" && a.endedAt === null,
  );

  if (previousActive && previousActive.employee.id === targetEmployee.id) {
    throw new ConflictError(`${targetEmployee.user.name} is already actively assigned to this query.`);
  }

  let queuedEmailIds: string[] = [];
  await runInTransaction(db, async (tx) => {
    let previousUserId: string | null = null;
    if (previousActive) {
      const prevEmp = await tx.employee.findUnique({
        where: { id: previousActive.employee.id },
        select: { userId: true },
      });
      previousUserId = prevEmp?.userId ?? null;

      await tx.queryAssignment.updateMany({
        where: {
          queryId,
          assignmentStatus: "ACTIVE",
          endedAt: null,
        },
        data: {
          endedAt: now,
          assignmentStatus: "REASSIGNED",
        },
      });
    }

    const createdAssignment = await tx.queryAssignment.create({
      data: {
        queryId,
        employeeId: targetEmployee.id,
        assignedById: ctx.actor.employeeId!,
        assignedAt: now,
        assignmentStatus: "ACTIVE",
      },
      select: { id: true },
    });

    const transitionedToAssigned = existingQuery.status === "NEW";
    if (transitionedToAssigned) {
      await tx.clientQuery.update({
        where: { id: queryId },
        data: { status: "ASSIGNED" },
      });

      await writeSecurityAuditLog(tx, {
        actorId: ctx.actor.userId,
        entityType: "CLIENT_QUERY",
        entityId: queryId,
        action: "QUERY_STATUS_CHANGED",
        ipAddress: ctx.ipAddress,
        oldValues: { status: "NEW" },
        newValues: { status: "ASSIGNED", reason: "Sales member assigned" },
      });
    }

    await tx.queryActivity.create({
      data: {
        queryId,
        employeeId: ctx.actor.employeeId!,
        activityType: "QUERY_ASSIGNED",
        description: previousActive
          ? `Reassigned from ${previousActive.employee.user.name} to ${targetEmployee.user.name}.${input.notes ? ` Note: ${input.notes}` : ""}`
          : `Assigned to ${targetEmployee.user.name}.${input.notes ? ` Note: ${input.notes}` : ""}`,
        activityAt: now,
      },
    });

    const notifyEvents = [
      {
        recipientUserIds: [targetEmployee.userId],
        actorUserId: ctx.actor.userId,
        eventType: previousActive ? "QUERY_REASSIGNED" : "QUERY_ASSIGNED",
        title: previousActive
          ? `Query Reassigned to You: ${existingQuery.queryCode}`
          : `New Query Assignment: ${existingQuery.queryCode}`,
        message: `You were assigned to "${existingQuery.subject}" (${existingQuery.client.companyName}).`,
        entityType: "CLIENT_QUERY",
        entityId: queryId,
        actionUrl: `/sales/queries/${queryId}`,
        dedupeKey: `assign-${createdAssignment.id}`,
      },
    ];

    if (previousUserId && previousUserId !== targetEmployee.userId) {
      notifyEvents.push({
        recipientUserIds: [previousUserId],
        actorUserId: ctx.actor.userId,
        eventType: "QUERY_REASSIGNED",
        title: `Query Reassigned: ${existingQuery.queryCode}`,
        message: `${existingQuery.queryCode} ("${existingQuery.subject}") was reassigned to ${targetEmployee.user.name}.`,
        entityType: "CLIENT_QUERY",
        entityId: queryId,
        actionUrl: `/sales/queries/${queryId}`,
        dedupeKey: `reassign-out-${createdAssignment.id}`,
      });
    }

    const emitted = await emitNotificationEvents(tx, notifyEvents);
    queuedEmailIds = emitted.emailDeliveryIds;

    await writeSecurityAuditLog(tx, {
      actorId: ctx.actor.userId,
      entityType: "CLIENT_QUERY",
      entityId: queryId,
      action: "QUERY_ASSIGNED",
      ipAddress: ctx.ipAddress,
      oldValues: previousActive
        ? {
            employeeId: previousActive.employee.id,
            employeeName: previousActive.employee.user.name,
          }
        : undefined,
      newValues: {
        employeeId: targetEmployee.id,
        employeeName: targetEmployee.user.name,
        assignedByEmployeeId: ctx.actor.employeeId,
        ...(input.notes ? { notes: input.notes } : {}),
      },
    });
  });

  await dispatchQueuedEmailsSafely(db, queuedEmailIds);

  return getQueryById(db, ctx, queryId);
}

/**
 * Transitions a ClientQuery through the validated server-side CRM pipeline state machine.
 */
export async function transitionQueryStatus(
  db: PrismaClient | DbClientLike,
  ctx: ServiceContext,
  rawQueryId: string,
  rawInput: TransitionQueryStatusInput,
): Promise<QueryDetailDto> {
  const queryId = parseOrThrow(idSchema, rawQueryId);
  await assertCanMutateQuery(db, ctx.actor, queryId, { ipAddress: ctx.ipAddress });

  const input = parseOrThrow(transitionQueryStatusSchema, rawInput);
  const existing = await findQueryDetailById(db, queryId);
  if (!existing) {
    throw new NotFoundError("Client query not found.");
  }

  const allowReopen =
    hasPermission(ctx.actor, PERMISSION_CODES.QUERIES_ASSIGN) ||
    hasPermission(ctx.actor, PERMISSION_CODES.SYSTEM_MANAGE);

  if (!isValidQueryStatusTransition(existing.status, input.status, { allowReopenFromLost: allowReopen })) {
    throw new BadRequestError(
      `Invalid query status transition from ${existing.status} to ${input.status}.`,
    );
  }

  const now = new Date();
  const nextQualifiedAt =
    input.status === "QUALIFIED"
      ? (input.qualifiedAt ?? existing.qualifiedAt ?? now)
      : existing.qualifiedAt;

  await runInTransaction(db, async (tx) => {
    await tx.clientQuery.update({
      where: { id: queryId },
      data: {
        status: input.status,
        qualifiedAt: nextQualifiedAt,
      },
    });

    await tx.queryActivity.create({
      data: {
        queryId,
        employeeId: ctx.actor.employeeId!,
        activityType: "QUERY_STATUS_CHANGED",
        description: `Status transitioned from ${existing.status} to ${input.status}.${input.reason ? ` Reason: ${input.reason}` : ""}`,
        activityAt: now,
      },
    });

    await writeSecurityAuditLog(tx, {
      actorId: ctx.actor.userId,
      entityType: "CLIENT_QUERY",
      entityId: queryId,
      action: "QUERY_STATUS_CHANGED",
      ipAddress: ctx.ipAddress,
      oldValues: { status: existing.status },
      newValues: {
        status: input.status,
        ...(nextQualifiedAt ? { qualifiedAt: nextQualifiedAt.toISOString() } : {}),
        ...(input.reason ? { reason: input.reason } : {}),
      },
    });
  });

  return getQueryById(db, ctx, queryId);
}
