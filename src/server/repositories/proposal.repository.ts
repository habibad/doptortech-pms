import "server-only";
import type { Prisma, ProposalStatus } from "@/generated/prisma/client";
import {
  buildPaginationMeta,
  normalizePagination,
  type DbClientLike,
  type PaginatedResult,
} from "@/server/repositories/base-repository";

export const PROPOSAL_SUMMARY_SELECT = {
  id: true,
  proposalCode: true,
  queryId: true,
  createdById: true,
  versionNumber: true,
  scopeSummary: true,
  totalAmount: true,
  currency: true,
  status: true,
  validUntil: true,
  notes: true,
  sentAt: true,
  acceptedAt: true,
  createdAt: true,
  updatedAt: true,
  createdBy: {
    select: {
      id: true,
      user: { select: { name: true, email: true } },
    },
  },
  query: {
    select: {
      id: true,
      queryCode: true,
      subject: true,
      status: true,
      client: {
        select: {
          id: true,
          companyName: true,
        },
      },
    },
  },
  items: {
    select: {
      id: true,
      serviceId: true,
      scopeDescription: true,
      amount: true,
      service: {
        select: {
          id: true,
          name: true,
        },
      },
    },
  },
  deal: {
    select: {
      id: true,
      dealCode: true,
      status: true,
    },
  },
} satisfies Prisma.ProposalSelect;

export type ProposalSummaryRecord = Prisma.ProposalGetPayload<{
  select: typeof PROPOSAL_SUMMARY_SELECT;
}>;

export interface ProposalListFilters {
  search?: string;
  status?: ProposalStatus;
  queryId?: string;
  page?: number;
  pageSize?: number;
}

export async function findPaginatedProposals(
  db: DbClientLike,
  filters: ProposalListFilters = {},
): Promise<PaginatedResult<ProposalSummaryRecord>> {
  const { page, pageSize, skip, take } = normalizePagination({
    page: filters.page,
    pageSize: filters.pageSize,
  });

  const conditions: Prisma.ProposalWhereInput[] = [];
  if (filters.status) conditions.push({ status: filters.status });
  if (filters.queryId) conditions.push({ queryId: filters.queryId });

  const q = filters.search?.trim();
  if (q) {
    conditions.push({
      OR: [
        { proposalCode: { contains: q, mode: "insensitive" } },
        { scopeSummary: { contains: q, mode: "insensitive" } },
        { query: { queryCode: { contains: q, mode: "insensitive" } } },
        { query: { client: { companyName: { contains: q, mode: "insensitive" } } } },
      ],
    });
  }

  const where: Prisma.ProposalWhereInput = conditions.length > 0 ? { AND: conditions } : {};

  const [total, items] = await Promise.all([
    db.proposal.count({ where }),
    db.proposal.findMany({
      where,
      select: PROPOSAL_SUMMARY_SELECT,
      orderBy: [{ createdAt: "desc" }],
      skip,
      take,
    }),
  ]);

  return {
    items,
    pagination: buildPaginationMeta(total, page, pageSize),
  };
}

export async function findProposalDetailById(
  db: DbClientLike,
  proposalId: string,
): Promise<ProposalSummaryRecord | null> {
  return db.proposal.findUnique({
    where: { id: proposalId },
    select: PROPOSAL_SUMMARY_SELECT,
  });
}
