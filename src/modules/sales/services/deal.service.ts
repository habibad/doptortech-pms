import "server-only";
import { randomBytes } from "node:crypto";
import type { PrismaClient } from "@/generated/prisma/client";
import { BadRequestError, ConflictError, NotFoundError } from "@/lib/errors";
import { idSchema, parseOrThrow } from "@/lib/validations";
import {
  dispatchQueuedEmailsSafely,
  emitNotificationEvents,
} from "@/modules/notifications/services/notification-dispatcher.service";
import {
  getActiveUserIdsWithPermission,
  getQueryAssignedUserIds,
} from "@/modules/notifications/services/notification-recipients.service";
import { writeSecurityAuditLog } from "@/server/auth";
import {
  findDealDetailById,
  findPaginatedDeals,
  isPrismaUniqueViolation,
  type DbClientLike,
  type DealSummaryRecord,
  type PaginatedResult,
} from "@/server/repositories";
import { assertCanMutateQuery, PERMISSION_CODES } from "@/server/security";
import {
  enforceServicePermission,
  runInTransaction,
  type ServiceContext,
} from "@/server/services/base-service";
import type { DealSummaryDto } from "../types/sales.types";
import {
  convertQueryToDealSchema,
  dealListQuerySchema,
  updateDealOutcomeSchema,
  type ConvertQueryToDealInput,
  type DealListQueryInput,
  type UpdateDealOutcomeInput,
} from "../validators/sales.validators";

function generateDealCode(): string {
  const year = new Date().getUTCFullYear();
  const suffix = randomBytes(3).toString("hex").toUpperCase();
  return `DL-${year}-${suffix}`;
}

export function toDealSummaryDto(record: DealSummaryRecord): DealSummaryDto {
  const activeAssignment = record.query.assignments[0];
  const launchedProject = record.projects[0] ?? null;

  return {
    id: record.id,
    dealCode: record.dealCode,
    queryId: record.queryId,
    queryCode: record.query.queryCode,
    querySubject: record.query.subject,
    clientId: record.query.client.id,
    clientName: record.query.client.companyName,
    clientCountry: record.query.client.country,
    leadSourceName: record.query.leadSource.name,
    assignedSalesName: activeAssignment?.employee.user.name ?? null,
    acceptedProposal: record.acceptedProposal
      ? {
          id: record.acceptedProposal.id,
          proposalCode: record.acceptedProposal.proposalCode,
          versionNumber: record.acceptedProposal.versionNumber,
          totalAmount: record.acceptedProposal.totalAmount.toString(),
          currency: record.acceptedProposal.currency,
          scopeSummary: record.acceptedProposal.scopeSummary,
        }
      : null,
    confirmedBudget: record.confirmedBudget.toString(),
    currency: record.currency,
    status: record.status,
    notes: record.notes,
    lossReason: record.lossReason,
    confirmedAt: record.confirmedAt.toISOString(),
    lostAt: record.lostAt ? record.lostAt.toISOString() : null,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
    services: record.services.map((s) => ({
      id: s.id,
      serviceId: s.serviceId,
      serviceName: s.service.name,
      agreedScope: s.agreedScope,
      agreedAmount: s.agreedAmount.toString(),
    })),
    launchedProject,
  };
}

export async function listDeals(
  db: DbClientLike,
  ctx: ServiceContext,
  rawQuery: Partial<DealListQueryInput> = {},
): Promise<PaginatedResult<DealSummaryDto>> {
  await enforceServicePermission(db, ctx, PERMISSION_CODES.QUERIES_READ, {
    entityType: "DEAL",
    operation: "list_deals",
  });

  const query = parseOrThrow(dealListQuerySchema, rawQuery);
  const result = await findPaginatedDeals(db, {
    search: query.search,
    status: query.status,
    page: query.page,
    pageSize: query.pageSize,
  });

  return {
    items: result.items.map(toDealSummaryDto),
    pagination: result.pagination,
  };
}

export async function getDealById(
  db: DbClientLike,
  ctx: ServiceContext,
  rawDealId: string,
): Promise<DealSummaryDto> {
  const dealId = parseOrThrow(idSchema, rawDealId);
  await enforceServicePermission(db, ctx, PERMISSION_CODES.QUERIES_READ, {
    entityType: "DEAL",
    entityId: dealId,
    operation: "read_deal_detail",
  });

  const deal = await findDealDetailById(db, dealId);
  if (!deal) {
    throw new NotFoundError("Deal record not found.");
  }
  return toDealSummaryDto(deal);
}

/**
 * Converts a ClientQuery into a Deal (CONFIRMED or LOST), preventing duplicate active conversions.
 * Confirmed deals transition the Query to `WON` and Client from `PROSPECT` -> `ACTIVE`, ready for future Phase 2.4B Project Launch.
 */
export async function convertQueryToDeal(
  db: PrismaClient | DbClientLike,
  ctx: ServiceContext,
  rawInput: ConvertQueryToDealInput,
): Promise<DealSummaryDto> {
  const input = parseOrThrow(convertQueryToDealSchema, rawInput);
  await assertCanMutateQuery(db, ctx.actor, input.queryId, { ipAddress: ctx.ipAddress });

  const query = await db.clientQuery.findUnique({
    where: { id: input.queryId },
    select: {
      id: true,
      queryCode: true,
      status: true,
      clientId: true,
      currency: true,
      estimatedBudget: true,
      client: { select: { id: true, status: true, companyName: true } },
      deal: { select: { id: true, dealCode: true } },
      services: {
        select: {
          serviceId: true,
          service: { select: { name: true } },
        },
      },
    },
  });

  if (!query) {
    throw new NotFoundError("Client query not found.");
  }
  if (query.deal) {
    throw new ConflictError(
      `Query ${query.queryCode} has already been converted to Deal ${query.deal.dealCode}. Duplicate conversion is not allowed.`,
    );
  }
  if (query.status === "UNQUALIFIED" || query.status === "LOST") {
    throw new ConflictError(`Cannot convert a query with status ${query.status} to a deal.`);
  }

  let proposal: {
    id: string;
    proposalCode: string;
    totalAmount: { toString(): string };
    currency: string;
    status: string;
    items: Array<{ serviceId: string; scopeDescription: string; amount: { toString(): string } }>;
  } | null = null;

  if (input.acceptedProposalId) {
    proposal = await db.proposal.findFirst({
      where: { id: input.acceptedProposalId, queryId: query.id },
      select: {
        id: true,
        proposalCode: true,
        totalAmount: true,
        currency: true,
        status: true,
        items: {
          select: { serviceId: true, scopeDescription: true, amount: true },
        },
      },
    });
    if (!proposal) {
      throw new BadRequestError("Selected proposal does not belong to this query.");
    }
    if (input.outcome === "CONFIRMED" && proposal.status === "DECLINED") {
      throw new BadRequestError("A declined proposal cannot be confirmed as a winning deal.");
    }
  }

  if (input.services && input.services.length > 0) {
    const svcIds = Array.from(new Set(input.services.map((s) => s.serviceId)));
    const found = await db.service.findMany({
      where: { id: { in: svcIds }, isActive: true },
      select: { id: true },
    });
    if (found.length !== svcIds.length) {
      throw new BadRequestError("One or more deal service items are invalid.");
    }
  }

  const now = new Date();
  const confirmedAt = input.confirmedAt ?? now;
  const dealBudget =
    input.confirmedBudget !== undefined
      ? input.confirmedBudget
      : proposal
        ? Number(proposal.totalAmount.toString())
        : 0;
  const dealCurrency = input.currency || proposal?.currency || query.currency;

  const dealServicesData =
    input.services && input.services.length > 0
      ? input.services.map((s) => ({
          serviceId: s.serviceId,
          agreedScope: s.agreedScope,
          agreedAmount: s.agreedAmount,
        }))
      : proposal && proposal.items.length > 0
        ? Array.from(
            proposal.items
              .reduce((map, item) => {
                const existing = map.get(item.serviceId);
                const amt = Number(item.amount.toString());
                if (existing) {
                  existing.agreedAmount += amt;
                  existing.agreedScope = `${existing.agreedScope}; ${item.scopeDescription}`;
                } else {
                  map.set(item.serviceId, {
                    serviceId: item.serviceId,
                    agreedScope: item.scopeDescription,
                    agreedAmount: amt,
                  });
                }
                return map;
              }, new Map<string, { serviceId: string; agreedScope: string; agreedAmount: number }>())
              .values(),
          )
        : query.services.map((s) => ({
            serviceId: s.serviceId,
            agreedScope: `Agreed delivery for ${s.service.name}`,
            agreedAmount: 0,
          }));

  let createdDealId: string | null = null;
  let queuedEmailIds: string[] = [];
  for (let attempt = 0; attempt < 3; attempt++) {
    const dealCode = generateDealCode();
    try {
      const txOut = await runInTransaction(db, async (tx) => {
        if (input.outcome === "CONFIRMED" && proposal && proposal.status !== "ACCEPTED") {
          await tx.proposal.update({
            where: { id: proposal.id },
            data: { status: "ACCEPTED", acceptedAt: now },
          });

          await writeSecurityAuditLog(tx, {
            actorId: ctx.actor.userId,
            entityType: "PROPOSAL",
            entityId: proposal.id,
            action: "PROPOSAL_UPDATED",
            ipAddress: ctx.ipAddress,
            oldValues: { status: proposal.status },
            newValues: { status: "ACCEPTED", reason: `Accepted via deal ${dealCode}` },
          });
        }

        const deal = await tx.deal.create({
          data: {
            dealCode,
            queryId: query.id,
            acceptedProposalId: input.outcome === "CONFIRMED" ? proposal!.id : proposal?.id ?? null,
            confirmedBudget: input.outcome === "CONFIRMED" ? dealBudget : 0,
            currency: dealCurrency,
            status: input.outcome,
            notes: input.notes,
            lossReason: input.outcome === "LOST" ? input.lossReason : null,
            confirmedAt,
            lostAt: input.outcome === "LOST" ? now : null,
            services: {
              createMany: {
                data: dealServicesData,
              },
            },
          },
          select: { id: true, dealCode: true },
        });

        const nextQueryStatus = input.outcome === "CONFIRMED" ? "WON" : "LOST";
        await tx.clientQuery.update({
          where: { id: query.id },
          data: { status: nextQueryStatus },
        });

        if (input.outcome === "CONFIRMED" && query.client.status === "PROSPECT") {
          await tx.client.update({
            where: { id: query.client.id },
            data: { status: "ACTIVE" },
          });
        }

        await tx.queryActivity.create({
          data: {
            queryId: query.id,
            employeeId: ctx.actor.employeeId!,
            activityType: input.outcome === "CONFIRMED" ? "DEAL_CONFIRMED" : "DEAL_LOST",
            description:
              input.outcome === "CONFIRMED"
                ? `Deal ${deal.dealCode} CONFIRMED (${dealBudget} ${dealCurrency}) against ${proposal!.proposalCode}.`
                : `Deal ${deal.dealCode} marked LOST. Reason: ${input.lossReason}`,
            activityAt: now,
          },
        });

        const [assignedSalesIds, salesMgrIds, assignerIds] = await Promise.all([
          getQueryAssignedUserIds(tx, query.id),
          getActiveUserIdsWithPermission(tx, PERMISSION_CODES.QUERIES_ASSIGN),
          input.outcome === "CONFIRMED"
            ? getActiveUserIdsWithPermission(tx, PERMISSION_CODES.PROJECTS_LAUNCH)
            : Promise.resolve([]),
        ]);

        const emitted = await emitNotificationEvents(tx, [
          {
            recipientUserIds: [...assignedSalesIds, ...salesMgrIds, ...assignerIds],
            actorUserId: ctx.actor.userId,
            eventType: input.outcome === "CONFIRMED" ? "DEAL_CONFIRMED" : "DEAL_LOST",
            title:
              input.outcome === "CONFIRMED"
                ? `Deal Confirmed: ${deal.dealCode}`
                : `Deal Marked Lost: ${deal.dealCode}`,
            message:
              input.outcome === "CONFIRMED"
                ? `Deal ${deal.dealCode} for ${query.client.companyName} (${dealBudget} ${dealCurrency}) is confirmed and ready for Project Launch.`
                : `Deal ${deal.dealCode} (${query.client.companyName}) was marked LOST. Reason: ${input.lossReason}`,
            entityType: "DEAL",
            entityId: deal.id,
            actionUrl:
              input.outcome === "CONFIRMED" ? "/projects/launches" : `/sales/deals/${deal.id}`,
            dedupeKey: input.outcome.toLowerCase(),
          },
        ]);

        await writeSecurityAuditLog(tx, {
          actorId: ctx.actor.userId,
          entityType: "DEAL",
          entityId: deal.id,
          action: "DEAL_CREATED",
          ipAddress: ctx.ipAddress,
          newValues: {
            dealCode: deal.dealCode,
            queryId: query.id,
            status: input.outcome,
            confirmedBudget: input.outcome === "CONFIRMED" ? dealBudget : 0,
            currency: dealCurrency,
          },
        });

        await writeSecurityAuditLog(tx, {
          actorId: ctx.actor.userId,
          entityType: "DEAL",
          entityId: deal.id,
          action: input.outcome === "CONFIRMED" ? "DEAL_CONFIRMED" : "DEAL_LOST",
          ipAddress: ctx.ipAddress,
          newValues: {
            dealCode: deal.dealCode,
            queryId: query.id,
            acceptedProposalId: proposal?.id ?? null,
            ...(input.lossReason ? { lossReason: input.lossReason } : {}),
          },
        });

        await writeSecurityAuditLog(tx, {
          actorId: ctx.actor.userId,
          entityType: "CLIENT_QUERY",
          entityId: query.id,
          action: "QUERY_STATUS_CHANGED",
          ipAddress: ctx.ipAddress,
          oldValues: { status: query.status },
          newValues: { status: nextQueryStatus, dealCode: deal.dealCode },
        });

        return { id: deal.id, emailDeliveryIds: emitted.emailDeliveryIds };
      });
      createdDealId = txOut.id;
      queuedEmailIds = txOut.emailDeliveryIds;
      break;
    } catch (error) {
      if (isPrismaUniqueViolation(error)) {
        // Distinguish duplicate deal_code vs duplicate query_id/accepted_proposal_id conversion
        const existingDealForQuery = await db.deal.findUnique({
          where: { queryId: query.id },
          select: { dealCode: true },
        });
        if (existingDealForQuery) {
          throw new ConflictError(
            `Query ${query.queryCode} already converted to Deal ${existingDealForQuery.dealCode}.`,
          );
        }
        if (attempt < 2) continue;
      }
      throw error;
    }
  }

  if (!createdDealId) {
    throw new ConflictError("Could not allocate a unique deal code. Please retry.");
  }

  await dispatchQueuedEmailsSafely(db, queuedEmailIds);

  const loaded = await findDealDetailById(db, createdDealId);
  if (!loaded) {
    throw new NotFoundError("Created deal could not be loaded.");
  }
  return toDealSummaryDto(loaded);
}

/**
 * Updates pre-launch Deal status or notes (`CONFIRMED` / `PENDING_SCOPE` / `LOST` / `CANCELLED`).
 * Deals already `LAUNCHED` into Projects cannot be reverted from the CRM pipeline.
 */
export async function updateDealOutcome(
  db: PrismaClient | DbClientLike,
  ctx: ServiceContext,
  rawDealId: string,
  rawInput: UpdateDealOutcomeInput,
): Promise<DealSummaryDto> {
  const dealId = parseOrThrow(idSchema, rawDealId);
  const existing = await findDealDetailById(db, dealId);
  if (!existing) {
    throw new NotFoundError("Deal record not found.");
  }

  await assertCanMutateQuery(db, ctx.actor, existing.queryId, { ipAddress: ctx.ipAddress });
  const input = parseOrThrow(updateDealOutcomeSchema, rawInput);

  if (existing.status === "LAUNCHED" || existing.projects.length > 0) {
    throw new ConflictError("Deals already launched into a Project cannot be altered in CRM.");
  }

  if (input.status === "CONFIRMED" && !existing.acceptedProposal) {
    throw new BadRequestError("A Deal without an accepted proposal cannot be marked CONFIRMED.");
  }

  if (input.status === "LOST" && !input.lossReason && !existing.lossReason) {
    throw new BadRequestError("Please specify a loss reason when marking a deal as LOST.");
  }

  const now = new Date();

  await runInTransaction(db, async (tx) => {
    await tx.deal.update({
      where: { id: dealId },
      data: {
        status: input.status,
        ...(input.notes !== undefined ? { notes: input.notes } : {}),
        ...(input.lossReason !== undefined ? { lossReason: input.lossReason } : {}),
        ...(input.status === "LOST" ? { lostAt: existing.lostAt ?? now } : {}),
      },
    });

    if (input.status === "LOST" || input.status === "CANCELLED") {
      await tx.clientQuery.update({
        where: { id: existing.queryId },
        data: { status: "LOST" },
      });
    } else if (input.status === "CONFIRMED") {
      await tx.clientQuery.update({
        where: { id: existing.queryId },
        data: { status: "WON" },
      });
    }

    if (input.status !== existing.status) {
      await writeSecurityAuditLog(tx, {
        actorId: ctx.actor.userId,
        entityType: "DEAL",
        entityId: dealId,
        action: input.status === "CONFIRMED" ? "DEAL_CONFIRMED" : "DEAL_LOST",
        ipAddress: ctx.ipAddress,
        oldValues: { status: existing.status },
        newValues: {
          status: input.status,
          ...(input.lossReason ? { lossReason: input.lossReason } : {}),
        },
      });
    }
  });

  const loaded = await findDealDetailById(db, dealId);
  if (!loaded) {
    throw new NotFoundError("Updated deal could not be loaded.");
  }
  return toDealSummaryDto(loaded);
}
