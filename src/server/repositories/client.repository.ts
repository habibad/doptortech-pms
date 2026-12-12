import "server-only";
import type { ClientStatus, ClientType, Prisma } from "@/generated/prisma/client";
import {
  buildPaginationMeta,
  normalizePagination,
  type DbClientLike,
  type PaginatedResult,
} from "@/server/repositories/base-repository";

export const CLIENT_SUMMARY_SELECT = {
  id: true,
  companyName: true,
  clientType: true,
  country: true,
  industry: true,
  website: true,
  notes: true,
  status: true,
  createdAt: true,
  updatedAt: true,
  contacts: {
    orderBy: [{ isPrimary: "desc" as const }, { createdAt: "asc" as const }],
    select: {
      id: true,
      clientId: true,
      name: true,
      email: true,
      phone: true,
      designation: true,
      isPrimary: true,
      createdAt: true,
      updatedAt: true,
    },
  },
  _count: {
    select: {
      queries: true,
      projects: true,
      clientInteractions: true,
    },
  },
} satisfies Prisma.ClientSelect;

export type ClientSummaryRecord = Prisma.ClientGetPayload<{
  select: typeof CLIENT_SUMMARY_SELECT;
}>;

export interface ClientListFilters {
  search?: string;
  status?: ClientStatus;
  clientType?: ClientType;
  page?: number;
  pageSize?: number;
}

/**
 * Queries paginated clients with safe contact projections and query/project counts.
 */
export async function findPaginatedClients(
  db: DbClientLike,
  filters: ClientListFilters = {},
): Promise<PaginatedResult<ClientSummaryRecord>> {
  const { page, pageSize, skip, take } = normalizePagination({
    page: filters.page,
    pageSize: filters.pageSize,
  });

  const conditions: Prisma.ClientWhereInput[] = [];
  if (filters.status) conditions.push({ status: filters.status });
  if (filters.clientType) conditions.push({ clientType: filters.clientType });

  const q = filters.search?.trim();
  if (q) {
    conditions.push({
      OR: [
        { companyName: { contains: q, mode: "insensitive" } },
        { country: { contains: q, mode: "insensitive" } },
        { industry: { contains: q, mode: "insensitive" } },
        {
          contacts: {
            some: {
              OR: [
                { name: { contains: q, mode: "insensitive" } },
                { email: { contains: q, mode: "insensitive" } },
              ],
            },
          },
        },
      ],
    });
  }

  const where: Prisma.ClientWhereInput = conditions.length > 0 ? { AND: conditions } : {};

  const [total, items] = await Promise.all([
    db.client.count({ where }),
    db.client.findMany({
      where,
      select: CLIENT_SUMMARY_SELECT,
      orderBy: [{ status: "asc" }, { companyName: "asc" }],
      skip,
      take,
    }),
  ]);

  return {
    items,
    pagination: buildPaginationMeta(total, page, pageSize),
  };
}

/**
 * Checks whether a non-inactive client already exists for the normalized company name and country.
 */
export async function findActiveClientByCompanyAndCountry(
  db: DbClientLike,
  companyName: string,
  country: string,
  excludeClientId?: string,
) {
  return db.client.findFirst({
    where: {
      ...(excludeClientId ? { id: { not: excludeClientId } } : {}),
      status: { not: "INACTIVE" },
      companyName: { equals: companyName.trim(), mode: "insensitive" },
      country: { equals: country.trim(), mode: "insensitive" },
    },
    select: { id: true, companyName: true, country: true },
  });
}

/**
 * Fetches rich Client detail including contacts, linked queries, projects summary, and interactions.
 */
export async function findClientDetailById(db: DbClientLike, clientId: string) {
  return db.client.findUnique({
    where: { id: clientId },
    select: {
      ...CLIENT_SUMMARY_SELECT,
      queries: {
        orderBy: [{ receivedAt: "desc" }],
        select: {
          id: true,
          queryCode: true,
          subject: true,
          status: true,
          estimatedBudget: true,
          currency: true,
          receivedAt: true,
          leadSource: { select: { name: true } },
        },
      },
      projects: {
        orderBy: [{ launchDate: "desc" }],
        select: {
          id: true,
          projectCode: true,
          title: true,
          status: true,
          budget: true,
          currency: true,
          launchDate: true,
          deadline: true,
        },
      },
      clientInteractions: {
        orderBy: [{ occurredAt: "desc" }],
        take: 25,
        select: {
          id: true,
          channel: true,
          direction: true,
          subject: true,
          summary: true,
          occurredAt: true,
          nextFollowUpAt: true,
          clientContact: { select: { id: true, name: true } },
          handledBy: {
            select: {
              id: true,
              user: { select: { name: true } },
            },
          },
        },
      },
    },
  });
}

export async function findClientContactById(
  db: DbClientLike,
  clientId: string,
  contactId: string,
) {
  return db.clientContact.findFirst({
    where: { id: contactId, clientId },
    select: {
      id: true,
      clientId: true,
      name: true,
      email: true,
      phone: true,
      designation: true,
      isPrimary: true,
      createdAt: true,
      updatedAt: true,
    },
  });
}
