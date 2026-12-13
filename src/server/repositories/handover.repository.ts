import "server-only";
import type { HandoverStatus, Prisma } from "@/generated/prisma/client";
import { hasPermission, PERMISSION_CODES, type AuthorizationContext } from "@/server/security";
import {
  buildPaginationMeta,
  normalizePagination,
  type DbClientLike,
  type PaginatedResult,
} from "./base-repository";

export const HANDOVER_DETAIL_SELECT = {
  id: true,
  handoverCode: true,
  projectId: true,
  outgoingEmployeeId: true,
  incomingEmployeeId: true,
  relatedInteractionId: true,
  supersedesHandoverId: true,
  status: true,
  handoverTitle: true,
  lastCommunication: true,
  conversationStatus: true,
  latestRequirements: true,
  pendingActions: true,
  unresolvedIssues: true,
  importantNotes: true,
  referenceLinks: true,
  nextFollowUpAt: true,
  handoverAt: true,
  submittedAt: true,
  acknowledgedAt: true,
  acknowledgedById: true,
  acknowledgementNote: true,
  rejectedAt: true,
  rejectionReason: true,
  cancelledAt: true,
  cancellationReason: true,
  updatedAt: true,
  project: {
    select: {
      id: true,
      projectCode: true,
      title: true,
      status: true,
      deadline: true,
      client: {
        select: {
          id: true,
          companyName: true,
        },
      },
    },
  },
  outgoingEmployee: {
    select: {
      id: true,
      userId: true,
      designation: true,
      user: { select: { id: true, name: true, email: true } },
    },
  },
  incomingEmployee: {
    select: {
      id: true,
      userId: true,
      designation: true,
      user: { select: { id: true, name: true, email: true } },
    },
  },
  acknowledgedBy: {
    select: {
      id: true,
      userId: true,
      designation: true,
      user: { select: { id: true, name: true, email: true } },
    },
  },
  relatedInteraction: {
    select: {
      id: true,
      channel: true,
      direction: true,
      subject: true,
      occurredAt: true,
      nextFollowUpAt: true,
    },
  },
  supersedesHandover: {
    select: {
      id: true,
      handoverCode: true,
      status: true,
      handoverAt: true,
    },
  },
  revisedByHandover: {
    select: {
      id: true,
      handoverCode: true,
      status: true,
      handoverAt: true,
    },
  },
} satisfies Prisma.SalesHandoverNoteSelect;

export type HandoverRecord = Prisma.SalesHandoverNoteGetPayload<{
  select: typeof HANDOVER_DETAIL_SELECT;
}>;

export interface HandoverListFilters {
  view?: "all" | "incoming" | "outgoing" | "history";
  status?: HandoverStatus;
  projectId?: string;
  search?: string;
  page?: number;
  pageSize?: number;
}

export function buildHandoverReadScopeWhere(
  actor: AuthorizationContext,
): Prisma.SalesHandoverNoteWhereInput {
  if (
    hasPermission(actor, PERMISSION_CODES.SYSTEM_MANAGE) ||
    hasPermission(actor, PERMISSION_CODES.PROJECTS_ASSIGN_SALES_MEMBER)
  ) {
    return {};
  }

  if (!actor.employeeId) {
    return { id: "00000000-0000-0000-0000-000000000000" };
  }

  return {
    OR: [
      { outgoingEmployeeId: actor.employeeId },
      { incomingEmployeeId: actor.employeeId },
      {
        project: {
          assignments: {
            some: {
              employeeId: actor.employeeId,
              assignmentRole: { in: ["SALES_MEMBER", "SALES_MANAGER"] },
              endedAt: null,
            },
          },
        },
      },
    ],
  };
}

export async function findPaginatedHandovers(
  db: DbClientLike,
  actor: AuthorizationContext,
  filters: HandoverListFilters = {},
): Promise<PaginatedResult<HandoverRecord>> {
  const { page, pageSize, skip, take } = normalizePagination({
    page: filters.page,
    pageSize: filters.pageSize,
  });

  const conditions: Prisma.SalesHandoverNoteWhereInput[] = [buildHandoverReadScopeWhere(actor)];

  if (filters.projectId) {
    conditions.push({ projectId: filters.projectId });
  }
  if (filters.status) {
    conditions.push({ status: filters.status });
  }

  if (filters.view === "incoming") {
    if (!actor.employeeId) {
      conditions.push({ id: "00000000-0000-0000-0000-000000000000" });
    } else {
      conditions.push({
        incomingEmployeeId: actor.employeeId,
        status: { in: ["SUBMITTED", "ACKNOWLEDGED", "REJECTED"] },
      });
    }
  } else if (filters.view === "outgoing") {
    if (!actor.employeeId) {
      conditions.push({ id: "00000000-0000-0000-0000-000000000000" });
    } else {
      conditions.push({ outgoingEmployeeId: actor.employeeId });
    }
  } else if (filters.view === "history") {
    conditions.push({ status: { in: ["ACKNOWLEDGED", "REJECTED", "CANCELLED"] } });
  }

  const search = filters.search?.trim();
  if (search) {
    conditions.push({
      OR: [
        { handoverCode: { contains: search, mode: "insensitive" } },
        { handoverTitle: { contains: search, mode: "insensitive" } },
        { lastCommunication: { contains: search, mode: "insensitive" } },
        { pendingActions: { contains: search, mode: "insensitive" } },
        { project: { title: { contains: search, mode: "insensitive" } } },
        { project: { projectCode: { contains: search, mode: "insensitive" } } },
        { outgoingEmployee: { user: { name: { contains: search, mode: "insensitive" } } } },
        { incomingEmployee: { user: { name: { contains: search, mode: "insensitive" } } } },
      ],
    });
  }

  const where: Prisma.SalesHandoverNoteWhereInput =
    conditions.length === 1 ? conditions[0]! : { AND: conditions };

  const [total, items] = await Promise.all([
    db.salesHandoverNote.count({ where }),
    db.salesHandoverNote.findMany({
      where,
      select: HANDOVER_DETAIL_SELECT,
      orderBy: [{ handoverAt: "desc" }],
      skip,
      take,
    }),
  ]);

  return {
    items,
    pagination: buildPaginationMeta(total, page, pageSize),
  };
}

export async function findHandoverById(
  db: DbClientLike,
  id: string,
): Promise<HandoverRecord | null> {
  return db.salesHandoverNote.findUnique({
    where: { id },
    select: HANDOVER_DETAIL_SELECT,
  });
}

export async function findHandoverCreationMetadata(
  db: DbClientLike,
  actor: AuthorizationContext,
) {
  const hasOversight =
    hasPermission(actor, PERMISSION_CODES.SYSTEM_MANAGE) ||
    hasPermission(actor, PERMISSION_CODES.PROJECTS_ASSIGN_SALES_MEMBER);

  const projectWhere: Prisma.ProjectWhereInput = hasOversight
    ? { status: { not: "CANCELLED" } }
    : actor.employeeId
      ? {
          status: { not: "CANCELLED" },
          assignments: {
            some: {
              employeeId: actor.employeeId,
              assignmentRole: { in: ["SALES_MEMBER", "SALES_MANAGER"] },
              endedAt: null,
            },
          },
        }
      : { id: "00000000-0000-0000-0000-000000000000" };

  const [projects, salesCandidates] = await Promise.all([
    db.project.findMany({
      where: projectWhere,
      orderBy: [{ createdAt: "desc" }],
      take: 100,
      select: {
        id: true,
        projectCode: true,
        title: true,
        status: true,
        client: { select: { id: true, companyName: true } },
        clientInteractions: {
          orderBy: [{ occurredAt: "desc" }],
          take: 10,
          select: {
            id: true,
            channel: true,
            direction: true,
            subject: true,
            occurredAt: true,
          },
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
              role: { code: { in: ["SALES_MEMBER", "SALES_MANAGER"] } },
            },
          },
        },
      },
      orderBy: [{ user: { name: "asc" } }],
      select: {
        id: true,
        userId: true,
        designation: true,
        department: { select: { name: true } },
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            userRoles: { select: { role: { select: { code: true } } } },
          },
        },
      },
    }),
  ]);

  return { projects, salesCandidates };
}
