import "server-only";
import type { PrismaClient } from "@/generated/prisma/client";
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from "@/lib/errors";
import { idSchema, parseOrThrow } from "@/lib/validations";
import type { QueryNegotiationDto } from "@/modules/clients";
import { writeSecurityAuditLog } from "@/server/auth";
import type { DbClientLike } from "@/server/repositories";
import { assertCanMutateQuery, PERMISSION_CODES } from "@/server/security";
import {
  enforceServicePermission,
  runInTransaction,
  type ServiceContext,
} from "@/server/services/base-service";
import {
  recordNegotiationSchema,
  type RecordNegotiationInput,
} from "../validators/sales.validators";

export async function listNegotiationsForQuery(
  db: DbClientLike,
  ctx: ServiceContext,
  rawQueryId: string,
): Promise<QueryNegotiationDto[]> {
  const queryId = parseOrThrow(idSchema, rawQueryId);
  await enforceServicePermission(db, ctx, PERMISSION_CODES.QUERIES_READ, {
    entityType: "CLIENT_QUERY",
    entityId: queryId,
    operation: "list_query_negotiations",
  });

  const query = await db.clientQuery.findUnique({
    where: { id: queryId },
    select: { id: true },
  });
  if (!query) {
    throw new NotFoundError("Client query not found.");
  }

  const rows = await db.queryNegotiation.findMany({
    where: { queryId },
    orderBy: [{ negotiatedAt: "desc" }],
    select: {
      id: true,
      queryId: true,
      proposalId: true,
      previousAmount: true,
      revisedAmount: true,
      currency: true,
      scopeNotes: true,
      discussionSummary: true,
      agreedTerms: true,
      negotiatedAt: true,
      proposal: {
        select: { proposalCode: true, versionNumber: true },
      },
      recordedBy: {
        select: {
          user: { select: { name: true, email: true } },
        },
      },
    },
  });

  return rows.map((n) => ({
    id: n.id,
    queryId: n.queryId,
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
  }));
}

/**
 * Records a structured pricing/scope negotiation entry against a Query (and optional Proposal version)
 * without overwriting historical proposal figures.
 */
export async function recordNegotiation(
  db: PrismaClient | DbClientLike,
  ctx: ServiceContext,
  rawQueryId: string,
  rawInput: RecordNegotiationInput,
): Promise<QueryNegotiationDto> {
  const queryId = parseOrThrow(idSchema, rawQueryId);
  await assertCanMutateQuery(db, ctx.actor, queryId, { ipAddress: ctx.ipAddress });

  if (!ctx.actor.employeeId) {
    throw new ForbiddenError("An active employee profile is required to record negotiations.");
  }

  const input = parseOrThrow(recordNegotiationSchema, rawInput);
  const query = await db.clientQuery.findUnique({
    where: { id: queryId },
    select: {
      id: true,
      status: true,
      queryCode: true,
      deal: { select: { id: true, dealCode: true } },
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
    throw new ConflictError(`Cannot record negotiation notes on a ${query.status} query.`);
  }

  let linkedProposalAmount: string | null = null;
  if (input.proposalId) {
    const proposal = await db.proposal.findFirst({
      where: { id: input.proposalId, queryId },
      select: { id: true, totalAmount: true },
    });
    if (!proposal) {
      throw new BadRequestError("Referenced proposal does not belong to this query.");
    }
    linkedProposalAmount = proposal.totalAmount.toString();
  }

  const previousAmount =
    input.previousAmount !== null && input.previousAmount !== undefined
      ? input.previousAmount
      : linkedProposalAmount !== null
        ? Number(linkedProposalAmount)
        : null;

  const now = new Date();

  const created = await runInTransaction(db, async (tx) => {
    const entry = await tx.queryNegotiation.create({
      data: {
        queryId,
        proposalId: input.proposalId,
        recordedById: ctx.actor.employeeId!,
        previousAmount,
        revisedAmount: input.revisedAmount,
        currency: input.currency,
        scopeNotes: input.scopeNotes,
        discussionSummary: input.discussionSummary,
        agreedTerms: input.agreedTerms,
        negotiatedAt: now,
      },
      select: {
        id: true,
        queryId: true,
        proposalId: true,
        previousAmount: true,
        revisedAmount: true,
        currency: true,
        scopeNotes: true,
        discussionSummary: true,
        agreedTerms: true,
        negotiatedAt: true,
        proposal: { select: { proposalCode: true, versionNumber: true } },
        recordedBy: { select: { user: { select: { name: true, email: true } } } },
      },
    });

    await tx.queryActivity.create({
      data: {
        queryId,
        employeeId: ctx.actor.employeeId!,
        activityType: "NEGOTIATION_RECORDED",
        description: `Negotiation recorded${input.revisedAmount !== null ? ` (revised pricing: ${input.revisedAmount} ${input.currency})` : ""}: ${input.discussionSummary}`,
        activityAt: now,
      },
    });

    if (
      input.advanceQueryToNegotiation &&
      (query.status === "QUALIFIED" || query.status === "PROPOSAL_SENT")
    ) {
      await tx.clientQuery.update({
        where: { id: queryId },
        data: { status: "NEGOTIATION" },
      });

      await writeSecurityAuditLog(tx, {
        actorId: ctx.actor.userId,
        entityType: "CLIENT_QUERY",
        entityId: queryId,
        action: "QUERY_STATUS_CHANGED",
        ipAddress: ctx.ipAddress,
        oldValues: { status: query.status },
        newValues: { status: "NEGOTIATION", reason: "Negotiation discussion recorded" },
      });
    }

    await writeSecurityAuditLog(tx, {
      actorId: ctx.actor.userId,
      entityType: "QUERY_NEGOTIATION",
      entityId: entry.id,
      action: "NEGOTIATION_RECORDED",
      ipAddress: ctx.ipAddress,
      oldValues: previousAmount !== null ? { previousAmount } : undefined,
      newValues: {
        queryId,
        proposalId: input.proposalId,
        revisedAmount: input.revisedAmount,
        currency: input.currency,
      },
    });

    return entry;
  });

  return {
    id: created.id,
    queryId: created.queryId,
    proposalId: created.proposalId,
    proposalCode: created.proposal?.proposalCode ?? null,
    proposalVersion: created.proposal?.versionNumber ?? null,
    previousAmount: created.previousAmount ? created.previousAmount.toString() : null,
    revisedAmount: created.revisedAmount ? created.revisedAmount.toString() : null,
    currency: created.currency,
    scopeNotes: created.scopeNotes,
    discussionSummary: created.discussionSummary,
    agreedTerms: created.agreedTerms,
    negotiatedAt: created.negotiatedAt.toISOString(),
    recordedByName: created.recordedBy.user.name,
    recordedByEmail: created.recordedBy.user.email,
  };
}
