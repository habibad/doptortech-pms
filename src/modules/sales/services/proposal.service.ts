import "server-only";
import { randomBytes } from "node:crypto";
import type { PrismaClient } from "@/generated/prisma/client";
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from "@/lib/errors";
import { idSchema, parseOrThrow } from "@/lib/validations";
import { isValidProposalStatusTransition } from "@/modules/clients/validators/crm-lifecycle";
import { writeSecurityAuditLog } from "@/server/auth";
import {
  findPaginatedProposals,
  findProposalDetailById,
  isPrismaUniqueViolation,
  type DbClientLike,
  type PaginatedResult,
  type ProposalSummaryRecord,
} from "@/server/repositories";
import { assertCanMutateQuery, PERMISSION_CODES } from "@/server/security";
import {
  enforceServicePermission,
  runInTransaction,
  type ServiceContext,
} from "@/server/services/base-service";
import type { ProposalSummaryDto } from "../types/sales.types";
import {
  createProposalSchema,
  proposalListQuerySchema,
  updateProposalSchema,
  type CreateProposalInput,
  type ProposalListQueryInput,
  type UpdateProposalInput,
} from "../validators/sales.validators";

function generateProposalCode(): string {
  const year = new Date().getUTCFullYear();
  const suffix = randomBytes(3).toString("hex").toUpperCase();
  return `PRP-${year}-${suffix}`;
}

function sumCurrencyAmounts(amounts: number[]): number {
  const cents = amounts.reduce((acc, amt) => acc + Math.round(amt * 100), 0);
  return cents / 100;
}

export function toProposalSummaryDto(record: ProposalSummaryRecord): ProposalSummaryDto {
  return {
    id: record.id,
    proposalCode: record.proposalCode,
    queryId: record.queryId,
    queryCode: record.query.queryCode,
    querySubject: record.query.subject,
    queryStatus: record.query.status,
    clientId: record.query.client.id,
    clientName: record.query.client.companyName,
    versionNumber: record.versionNumber,
    scopeSummary: record.scopeSummary,
    totalAmount: record.totalAmount.toString(),
    currency: record.currency,
    status: record.status,
    validUntil: record.validUntil ? record.validUntil.toISOString().slice(0, 10) : null,
    notes: record.notes,
    sentAt: record.sentAt ? record.sentAt.toISOString() : null,
    acceptedAt: record.acceptedAt ? record.acceptedAt.toISOString() : null,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
    createdByName: record.createdBy.user.name,
    createdByEmail: record.createdBy.user.email,
    items: record.items.map((item) => ({
      id: item.id,
      serviceId: item.serviceId,
      serviceName: item.service.name,
      scopeDescription: item.scopeDescription,
      amount: item.amount.toString(),
    })),
    deal: record.deal,
  };
}

export async function listProposals(
  db: DbClientLike,
  ctx: ServiceContext,
  rawQuery: Partial<ProposalListQueryInput> = {},
): Promise<PaginatedResult<ProposalSummaryDto>> {
  await enforceServicePermission(db, ctx, PERMISSION_CODES.QUERIES_READ, {
    entityType: "PROPOSAL",
    operation: "list_proposals",
  });

  const query = parseOrThrow(proposalListQuerySchema, rawQuery);
  const result = await findPaginatedProposals(db, {
    search: query.search,
    status: query.status,
    queryId: query.queryId,
    page: query.page,
    pageSize: query.pageSize,
  });

  return {
    items: result.items.map(toProposalSummaryDto),
    pagination: result.pagination,
  };
}

export async function getProposalById(
  db: DbClientLike,
  ctx: ServiceContext,
  rawProposalId: string,
): Promise<ProposalSummaryDto> {
  const proposalId = parseOrThrow(idSchema, rawProposalId);
  await enforceServicePermission(db, ctx, PERMISSION_CODES.QUERIES_READ, {
    entityType: "PROPOSAL",
    entityId: proposalId,
    operation: "read_proposal_detail",
  });

  const record = await findProposalDetailById(db, proposalId);
  if (!record) {
    throw new NotFoundError("Proposal not found.");
  }
  return toProposalSummaryDto(record);
}

/**
 * Creates a versioned Proposal linked to a ClientQuery (`versionNumber = max + 1`).
 */
export async function createProposal(
  db: PrismaClient | DbClientLike,
  ctx: ServiceContext,
  rawInput: CreateProposalInput,
): Promise<ProposalSummaryDto> {
  const input = parseOrThrow(createProposalSchema, rawInput);
  await assertCanMutateQuery(db, ctx.actor, input.queryId, { ipAddress: ctx.ipAddress });

  if (!ctx.actor.employeeId) {
    throw new ForbiddenError("An active employee profile is required to create proposals.");
  }

  const query = await db.clientQuery.findUnique({
    where: { id: input.queryId },
    select: {
      id: true,
      queryCode: true,
      status: true,
      deal: { select: { id: true, dealCode: true } },
      proposals: {
        orderBy: [{ versionNumber: "desc" }],
        take: 1,
        select: { versionNumber: true },
      },
    },
  });
  if (!query) {
    throw new NotFoundError("Client query not found.");
  }
  if (query.deal) {
    throw new ConflictError(
      `Query ${query.queryCode} has already been converted to Deal ${query.deal.dealCode}.`,
    );
  }
  if (query.status === "LOST" || query.status === "UNQUALIFIED") {
    throw new ConflictError(`Cannot create a proposal for a query with status ${query.status}.`);
  }

  const serviceIds = Array.from(new Set(input.items.map((item) => item.serviceId)));
  const activeServices = await db.service.findMany({
    where: { id: { in: serviceIds }, isActive: true },
    select: { id: true, name: true },
  });
  if (activeServices.length !== serviceIds.length) {
    throw new BadRequestError("One or more proposal service items are invalid or inactive.");
  }

  const totalAmount = sumCurrencyAmounts(input.items.map((i) => i.amount));
  const nextVersion = (query.proposals[0]?.versionNumber ?? 0) + 1;
  const now = new Date();
  const initialStatus = input.sendImmediately ? "SENT" : "DRAFT";

  let createdProposalId: string | null = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    const proposalCode = generateProposalCode();
    try {
      createdProposalId = await runInTransaction(db, async (tx) => {
        const created = await tx.proposal.create({
          data: {
            proposalCode,
            queryId: query.id,
            createdById: ctx.actor.employeeId!,
            versionNumber: nextVersion,
            scopeSummary: input.scopeSummary,
            totalAmount,
            currency: input.currency,
            status: initialStatus,
            validUntil: input.validUntil ?? null,
            notes: input.notes,
            sentAt: input.sendImmediately ? now : null,
            items: {
              createMany: {
                data: input.items.map((item) => ({
                  serviceId: item.serviceId,
                  scopeDescription: item.scopeDescription,
                  amount: item.amount,
                })),
              },
            },
          },
          select: { id: true, proposalCode: true },
        });

        await tx.queryActivity.create({
          data: {
            queryId: query.id,
            employeeId: ctx.actor.employeeId!,
            activityType: "PROPOSAL_CREATED",
            description: `Created proposal ${created.proposalCode} (v${nextVersion}) for ${totalAmount} ${input.currency} [${initialStatus}].`,
            activityAt: now,
          },
        });

        if (
          input.sendImmediately &&
          ["NEW", "ASSIGNED", "CONTACTED", "QUALIFIED", "NEGOTIATION"].includes(query.status)
        ) {
          await tx.clientQuery.update({
            where: { id: query.id },
            data: { status: "PROPOSAL_SENT" },
          });

          await writeSecurityAuditLog(tx, {
            actorId: ctx.actor.userId,
            entityType: "CLIENT_QUERY",
            entityId: query.id,
            action: "QUERY_STATUS_CHANGED",
            ipAddress: ctx.ipAddress,
            oldValues: { status: query.status },
            newValues: { status: "PROPOSAL_SENT", reason: `Proposal ${created.proposalCode} sent` },
          });
        }

        await writeSecurityAuditLog(tx, {
          actorId: ctx.actor.userId,
          entityType: "PROPOSAL",
          entityId: created.id,
          action: "PROPOSAL_CREATED",
          ipAddress: ctx.ipAddress,
          newValues: {
            proposalCode: created.proposalCode,
            queryId: query.id,
            versionNumber: nextVersion,
            totalAmount,
            currency: input.currency,
            status: initialStatus,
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

  if (!createdProposalId) {
    throw new ConflictError("Unable to allocate a unique proposal code. Please retry.");
  }

  const loaded = await findProposalDetailById(db, createdProposalId);
  if (!loaded) {
    throw new NotFoundError("Created proposal could not be loaded.");
  }
  return toProposalSummaryDto(loaded);
}

/**
 * Updates a DRAFT proposal or transitions proposal status along the validated lifecycle.
 * Non-draft proposals forbid overwriting commercial line items so commercial history stays intact.
 */
export async function updateProposal(
  db: PrismaClient | DbClientLike,
  ctx: ServiceContext,
  rawProposalId: string,
  rawInput: UpdateProposalInput,
): Promise<ProposalSummaryDto> {
  const proposalId = parseOrThrow(idSchema, rawProposalId);
  const existing = await findProposalDetailById(db, proposalId);
  if (!existing) {
    throw new NotFoundError("Proposal not found.");
  }

  await assertCanMutateQuery(db, ctx.actor, existing.queryId, { ipAddress: ctx.ipAddress });
  const input = parseOrThrow(updateProposalSchema, rawInput);

  if (existing.deal && input.status && input.status !== existing.status) {
    throw new ConflictError("Proposals already linked to a Deal cannot change status.");
  }

  const isEditingContent =
    input.items !== undefined ||
    input.scopeSummary !== undefined ||
    input.currency !== undefined ||
    input.validUntil !== undefined ||
    input.notes !== undefined;

  if (isEditingContent && existing.status !== "DRAFT") {
    throw new ConflictError(
      "Only DRAFT proposals can modify commercial scope or pricing. Create a new proposal version instead.",
    );
  }

  if (input.status && input.status !== existing.status) {
    if (!isValidProposalStatusTransition(existing.status, input.status)) {
      throw new BadRequestError(
        `Invalid proposal status transition from ${existing.status} to ${input.status}.`,
      );
    }
  }

  if (input.items) {
    const serviceIds = Array.from(new Set(input.items.map((item) => item.serviceId)));
    const activeServices = await db.service.findMany({
      where: { id: { in: serviceIds }, isActive: true },
      select: { id: true },
    });
    if (activeServices.length !== serviceIds.length) {
      throw new BadRequestError("One or more proposal service items are invalid or inactive.");
    }
  }

  const now = new Date();
  const nextStatus = input.status ?? existing.status;
  const nextTotalAmount = input.items
    ? sumCurrencyAmounts(input.items.map((i) => i.amount))
    : Number(existing.totalAmount);

  await runInTransaction(db, async (tx) => {
    await tx.proposal.update({
      where: { id: proposalId },
      data: {
        status: nextStatus,
        ...(input.scopeSummary !== undefined ? { scopeSummary: input.scopeSummary } : {}),
        ...(input.currency !== undefined ? { currency: input.currency } : {}),
        ...(input.validUntil !== undefined ? { validUntil: input.validUntil } : {}),
        ...(input.notes !== undefined ? { notes: input.notes } : {}),
        ...(input.items ? { totalAmount: nextTotalAmount } : {}),
        ...(nextStatus === "SENT" && !existing.sentAt ? { sentAt: now } : {}),
        ...(nextStatus === "ACCEPTED" && !existing.acceptedAt ? { acceptedAt: now } : {}),
      },
    });

    if (input.items) {
      await tx.proposalItem.deleteMany({ where: { proposalId } });
      await tx.proposalItem.createMany({
        data: input.items.map((item) => ({
          proposalId,
          serviceId: item.serviceId,
          scopeDescription: item.scopeDescription,
          amount: item.amount,
        })),
      });
    }

    if (
      nextStatus === "SENT" &&
      ["NEW", "ASSIGNED", "CONTACTED", "QUALIFIED", "NEGOTIATION"].includes(existing.query.status)
    ) {
      await tx.clientQuery.update({
        where: { id: existing.queryId },
        data: { status: "PROPOSAL_SENT" },
      });

      await writeSecurityAuditLog(tx, {
        actorId: ctx.actor.userId,
        entityType: "CLIENT_QUERY",
        entityId: existing.queryId,
        action: "QUERY_STATUS_CHANGED",
        ipAddress: ctx.ipAddress,
        oldValues: { status: existing.query.status },
        newValues: { status: "PROPOSAL_SENT", reason: `Proposal ${existing.proposalCode} sent` },
      });
    }

    await tx.queryActivity.create({
      data: {
        queryId: existing.queryId,
        employeeId: ctx.actor.employeeId!,
        activityType: "PROPOSAL_UPDATED",
        description: `Updated ${existing.proposalCode} (v${existing.versionNumber}): status ${existing.status} -> ${nextStatus}.`,
        activityAt: now,
      },
    });

    await writeSecurityAuditLog(tx, {
      actorId: ctx.actor.userId,
      entityType: "PROPOSAL",
      entityId: proposalId,
      action: "PROPOSAL_UPDATED",
      ipAddress: ctx.ipAddress,
      oldValues: {
        status: existing.status,
        totalAmount: existing.totalAmount.toString(),
      },
      newValues: {
        status: nextStatus,
        totalAmount: nextTotalAmount,
      },
    });
  });

  const loaded = await findProposalDetailById(db, proposalId);
  if (!loaded) {
    throw new NotFoundError("Updated proposal could not be loaded.");
  }
  return toProposalSummaryDto(loaded);
}
