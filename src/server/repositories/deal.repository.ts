import "server-only";
import type { DealStatus, Prisma } from "@/generated/prisma/client";
import {
  buildPaginationMeta,
  normalizePagination,
  type DbClientLike,
  type PaginatedResult,
} from "@/server/repositories/base-repository";

export const DEAL_SUMMARY_SELECT = {
  id: true,
  dealCode: true,
  queryId: true,
  acceptedProposalId: true,
  confirmedBudget: true,
  currency: true,
  status: true,
  notes: true,
  lossReason: true,
  confirmedAt: true,
  lostAt: true,
  createdAt: true,
  updatedAt: true,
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
          country: true,
        },
      },
      leadSource: {
        select: {
          id: true,
          name: true,
        },
      },
      assignments: {
        where: { assignmentStatus: "ACTIVE", endedAt: null },
        take: 1,
        select: {
          employee: {
            select: {
              id: true,
              user: { select: { name: true, email: true } },
            },
          },
        },
      },
    },
  },
  acceptedProposal: {
    select: {
      id: true,
      proposalCode: true,
      versionNumber: true,
      totalAmount: true,
      currency: true,
      scopeSummary: true,
    },
  },
  services: {
    select: {
      id: true,
      serviceId: true,
      agreedScope: true,
      agreedAmount: true,
      service: {
        select: {
          id: true,
          name: true,
        },
      },
    },
  },
  projects: {
    take: 1,
    orderBy: [{ createdAt: "desc" }],
    select: {
      id: true,
      projectCode: true,
      title: true,
      status: true,
    },
  },
} satisfies Prisma.DealSelect;

export type DealSummaryRecord = Prisma.DealGetPayload<{
  select: typeof DEAL_SUMMARY_SELECT;
}>;

export interface DealListFilters {
  search?: string;
  status?: DealStatus;
  page?: number;
  pageSize?: number;
}

export async function findPaginatedDeals(
  db: DbClientLike,
  filters: DealListFilters = {},
): Promise<PaginatedResult<DealSummaryRecord>> {
  const { page, pageSize, skip, take } = normalizePagination({
    page: filters.page,
    pageSize: filters.pageSize,
  });

  const conditions: Prisma.DealWhereInput[] = [];
  if (filters.status) conditions.push({ status: filters.status });

  const q = filters.search?.trim();
  if (q) {
    conditions.push({
      OR: [
        { dealCode: { contains: q, mode: "insensitive" } },
        { query: { queryCode: { contains: q, mode: "insensitive" } } },
        { query: { client: { companyName: { contains: q, mode: "insensitive" } } } },
      ],
    });
  }

  const where: Prisma.DealWhereInput = conditions.length > 0 ? { AND: conditions } : {};

  const [total, items] = await Promise.all([
    db.deal.count({ where }),
    db.deal.findMany({
      where,
      select: DEAL_SUMMARY_SELECT,
      orderBy: [{ confirmedAt: "desc" }, { createdAt: "desc" }],
      skip,
      take,
    }),
  ]);

  return {
    items,
    pagination: buildPaginationMeta(total, page, pageSize),
  };
}

export async function findDealDetailById(
  db: DbClientLike,
  dealId: string,
): Promise<DealSummaryRecord | null> {
  return db.deal.findUnique({
    where: { id: dealId },
    select: DEAL_SUMMARY_SELECT,
  });
}
