import "server-only";
import type { CommunicationChannel, Prisma } from "@/generated/prisma/client";
import {
  buildPaginationMeta,
  normalizePagination,
  type DbClientLike,
  type PaginatedResult,
} from "@/server/repositories/base-repository";

export const CLIENT_INTERACTION_SELECT = {
  id: true,
  queryId: true,
  projectId: true,
  clientId: true,
  clientContactId: true,
  handledById: true,
  channel: true,
  direction: true,
  subject: true,
  summary: true,
  outcome: true,
  referenceUrl: true,
  isManuallyRecorded: true,
  occurredAt: true,
  nextFollowUpAt: true,
  followUpCompletedAt: true,
  createdAt: true,
  updatedAt: true,
  client: {
    select: {
      id: true,
      companyName: true,
    },
  },
  query: {
    select: {
      id: true,
      queryCode: true,
      subject: true,
    },
  },
  project: {
    select: {
      id: true,
      projectCode: true,
      title: true,
    },
  },
  clientContact: {
    select: {
      id: true,
      name: true,
      email: true,
    },
  },
  handledBy: {
    select: {
      id: true,
      designation: true,
      user: {
        select: {
          id: true,
          name: true,
          email: true,
        },
      },
    },
  },
} satisfies Prisma.ClientInteractionSelect;

export type ClientInteractionRecord = Prisma.ClientInteractionGetPayload<{
  select: typeof CLIENT_INTERACTION_SELECT;
}>;

export interface SalesActivityFilters {
  search?: string;
  clientId?: string;
  queryId?: string;
  handledById?: string;
  channel?: CommunicationChannel;
  page?: number;
  pageSize?: number;
}

export async function findPaginatedSalesActivities(
  db: DbClientLike,
  filters: SalesActivityFilters = {},
): Promise<PaginatedResult<ClientInteractionRecord>> {
  const { page, pageSize, skip, take } = normalizePagination({
    page: filters.page,
    pageSize: filters.pageSize,
  });

  const conditions: Prisma.ClientInteractionWhereInput[] = [];
  if (filters.clientId) conditions.push({ clientId: filters.clientId });
  if (filters.queryId) conditions.push({ queryId: filters.queryId });
  if (filters.handledById) conditions.push({ handledById: filters.handledById });
  if (filters.channel) conditions.push({ channel: filters.channel });

  const q = filters.search?.trim();
  if (q) {
    conditions.push({
      OR: [
        { subject: { contains: q, mode: "insensitive" } },
        { summary: { contains: q, mode: "insensitive" } },
        { client: { companyName: { contains: q, mode: "insensitive" } } },
        { clientContact: { name: { contains: q, mode: "insensitive" } } },
      ],
    });
  }

  const where: Prisma.ClientInteractionWhereInput =
    conditions.length > 0 ? { AND: conditions } : {};

  const [total, items] = await Promise.all([
    db.clientInteraction.count({ where }),
    db.clientInteraction.findMany({
      where,
      select: CLIENT_INTERACTION_SELECT,
      orderBy: [{ occurredAt: "desc" }],
      skip,
      take,
    }),
  ]);

  return {
    items,
    pagination: buildPaginationMeta(total, page, pageSize),
  };
}

export async function findSalesActivityById(
  db: DbClientLike,
  interactionId: string,
): Promise<ClientInteractionRecord | null> {
  return db.clientInteraction.findUnique({
    where: { id: interactionId },
    select: CLIENT_INTERACTION_SELECT,
  });
}
