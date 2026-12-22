import "server-only";
import type { Prisma, QueryStatus } from "@/generated/prisma/client";
import {
  buildPaginationMeta,
  normalizePagination,
  type DbClientLike,
  type PaginatedResult,
} from "@/server/repositories/base-repository";

export const QUERY_SUMMARY_SELECT = {
  id: true,
  queryCode: true,
  clientId: true,
  clientContactId: true,
  leadSourceId: true,
  sourceProfileName: true,
  subject: true,
  requirements: true,
  estimatedBudget: true,
  currency: true,
  status: true,
  receivedAt: true,
  qualifiedAt: true,
  nextFollowUpAt: true,
  createdAt: true,
  updatedAt: true,
  client: {
    select: {
      id: true,
      companyName: true,
      country: true,
      clientType: true,
      industry: true,
      notes: true,
      status: true,
    },
  },
  clientContact: {
    select: {
      id: true,
      name: true,
      email: true,
      phone: true,
      designation: true,
    },
  },
  leadSource: {
    select: {
      id: true,
      name: true,
    },
  },
  services: {
    select: {
      service: {
        select: {
          id: true,
          name: true,
        },
      },
    },
  },
  assignments: {
    where: {
      assignmentStatus: "ACTIVE",
      endedAt: null,
    },
    take: 1,
    select: {
      id: true,
      assignedAt: true,
      employee: {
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
    },
  },
  deal: {
    select: {
      id: true,
      dealCode: true,
      status: true,
      confirmedBudget: true,
      currency: true,
      confirmedAt: true,
    },
  },
  _count: {
    select: {
      proposals: true,
      activities: true,
      negotiations: true,
    },
  },
} satisfies Prisma.ClientQuerySelect;

export type QuerySummaryRecord = Prisma.ClientQueryGetPayload<{
  select: typeof QUERY_SUMMARY_SELECT;
}>;

export interface QueryListFilters {
  search?: string;
  status?: QueryStatus;
  leadSourceId?: string;
  sourceProfileName?: string;
  clientId?: string;
  assignedEmployeeId?: string;
  page?: number;
  pageSize?: number;
}

/**
 * Lists paginated ClientQuery records with client, lead source, requested services, active assignment, and deal summary.
 */
export async function findPaginatedQueries(
  db: DbClientLike,
  filters: QueryListFilters = {},
): Promise<PaginatedResult<QuerySummaryRecord>> {
  const { page, pageSize, skip, take } = normalizePagination({
    page: filters.page,
    pageSize: filters.pageSize,
  });

  const conditions: Prisma.ClientQueryWhereInput[] = [];
  if (filters.status) conditions.push({ status: filters.status });
  if (filters.leadSourceId) conditions.push({ leadSourceId: filters.leadSourceId });
  if (filters.sourceProfileName) {
    conditions.push({
      sourceProfileName: { equals: filters.sourceProfileName, mode: "insensitive" },
    });
  }
  if (filters.clientId) conditions.push({ clientId: filters.clientId });
  if (filters.assignedEmployeeId) {
    conditions.push({
      assignments: {
        some: {
          employeeId: filters.assignedEmployeeId,
          assignmentStatus: "ACTIVE",
          endedAt: null,
        },
      },
    });
  }

  const q = filters.search?.trim();
  if (q) {
    conditions.push({
      OR: [
        { queryCode: { contains: q, mode: "insensitive" } },
        { subject: { contains: q, mode: "insensitive" } },
        { requirements: { contains: q, mode: "insensitive" } },
        { sourceProfileName: { contains: q, mode: "insensitive" } },
        { client: { companyName: { contains: q, mode: "insensitive" } } },
        { clientContact: { name: { contains: q, mode: "insensitive" } } },
      ],
    });
  }

  const where: Prisma.ClientQueryWhereInput = conditions.length > 0 ? { AND: conditions } : {};

  const [total, items] = await Promise.all([
    db.clientQuery.count({ where }),
    db.clientQuery.findMany({
      where,
      select: QUERY_SUMMARY_SELECT,
      orderBy: [{ receivedAt: "desc" }, { createdAt: "desc" }],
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
 * Fetches full ClientQuery detail including activities, assignment history, proposals, negotiations, and client contacts.
 */
export async function findQueryDetailById(db: DbClientLike, queryId: string) {
  return db.clientQuery.findUnique({
    where: { id: queryId },
    select: {
      ...QUERY_SUMMARY_SELECT,
      client: {
        select: {
          id: true,
          companyName: true,
          country: true,
          clientType: true,
          industry: true,
          website: true,
          notes: true,
          status: true,
          contacts: {
            orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }],
            select: {
              id: true,
              name: true,
              email: true,
              phone: true,
              designation: true,
              isPrimary: true,
            },
          },
        },
      },
      activities: {
        orderBy: [{ activityAt: "desc" }],
        select: {
          id: true,
          activityType: true,
          description: true,
          activityAt: true,
          employee: {
            select: {
              id: true,
              designation: true,
              user: { select: { name: true, email: true } },
            },
          },
        },
      },
      assignments: {
        orderBy: [{ assignedAt: "desc" }],
        select: {
          id: true,
          assignedAt: true,
          endedAt: true,
          assignmentStatus: true,
          employee: {
            select: {
              id: true,
              designation: true,
              user: { select: { id: true, name: true, email: true } },
            },
          },
          assignedBy: {
            select: {
              id: true,
              user: { select: { name: true } },
            },
          },
        },
      },
      proposals: {
        orderBy: [{ versionNumber: "desc" }, { createdAt: "desc" }],
        select: {
          id: true,
          proposalCode: true,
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
          createdBy: {
            select: {
              id: true,
              user: { select: { name: true } },
            },
          },
          items: {
            select: {
              id: true,
              serviceId: true,
              scopeDescription: true,
              amount: true,
              service: { select: { id: true, name: true } },
            },
          },
        },
      },
      negotiations: {
        orderBy: [{ negotiatedAt: "desc" }],
        select: {
          id: true,
          proposalId: true,
          previousAmount: true,
          revisedAmount: true,
          currency: true,
          scopeNotes: true,
          discussionSummary: true,
          agreedTerms: true,
          negotiatedAt: true,
          proposal: {
            select: { id: true, proposalCode: true, versionNumber: true },
          },
          recordedBy: {
            select: {
              id: true,
              user: { select: { name: true, email: true } },
            },
          },
        },
      },
      clientInteractions: {
        orderBy: [{ occurredAt: "desc" }],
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

/**
 * Lists active lead sources, active services, active clients, and eligible active Sales employees for CRM forms.
 */
export async function findQueryMetadataOptions(db: DbClientLike) {
  const [leadSources, profileRows, services, clients, salesEmployees] = await Promise.all([
    db.leadSource.findMany({
      where: { isActive: true },
      orderBy: [{ name: "asc" }],
      select: { id: true, name: true },
    }),
    db.clientQuery.findMany({
      where: {
        sourceProfileName: { not: null },
      },
      select: {
        leadSourceId: true,
        sourceProfileName: true,
        leadSource: { select: { name: true } },
        deal: {
          select: {
            status: true,
            projects: { select: { id: true } },
          },
        },
      },
    }),
    db.service.findMany({
      where: { isActive: true },
      orderBy: [{ name: "asc" }],
      select: { id: true, name: true, description: true },
    }),
    db.client.findMany({
      where: { status: { not: "INACTIVE" } },
      orderBy: [{ companyName: "asc" }],
      select: {
        id: true,
        companyName: true,
        country: true,
        status: true,
        contacts: {
          orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }],
          select: { id: true, name: true, email: true, isPrimary: true },
        },
      },
    }),
    db.employee.findMany({
      where: {
        isActive: true,
        user: {
          isActive: true,
          userRoles: {
            some: {
              role: {
                code: { in: ["SALES_MEMBER", "SALES_MANAGER", "ADMIN_CEO"] },
              },
            },
          },
        },
      },
      orderBy: [{ user: { name: "asc" } }],
      select: {
        id: true,
        userId: true,
        designation: true,
        user: {
          select: {
            name: true,
            email: true,
            userRoles: {
              select: { role: { select: { code: true } } },
            },
          },
        },
      },
    }),
  ]);

  const profileMap = new Map<
    string,
    {
      leadSourceId: string;
      leadSourceName: string;
      profileName: string;
      queriesCount: number;
      confirmedDealsCount: number;
      projectsCount: number;
    }
  >();

  for (const row of profileRows) {
    const trimmed = row.sourceProfileName?.trim();
    if (!trimmed) continue;
    const key = `${row.leadSourceId}:${trimmed.toLowerCase()}`;
    const existing = profileMap.get(key) ?? {
      leadSourceId: row.leadSourceId,
      leadSourceName: row.leadSource.name,
      profileName: trimmed,
      queriesCount: 0,
      confirmedDealsCount: 0,
      projectsCount: 0,
    };
    existing.queriesCount += 1;
    if (
      row.deal &&
      (row.deal.status === "CONFIRMED" ||
        row.deal.status === "LAUNCHED" ||
        row.deal.status === "PENDING_SCOPE")
    ) {
      existing.confirmedDealsCount += 1;
    }
    if (row.deal && row.deal.projects.length > 0) {
      existing.projectsCount += row.deal.projects.length;
    }
    profileMap.set(key, existing);
  }

  const sourceProfiles = Array.from(profileMap.values()).sort(
    (a, b) => b.queriesCount - a.queriesCount || a.profileName.localeCompare(b.profileName),
  );

  return { leadSources, sourceProfiles, services, clients, salesEmployees };
}
