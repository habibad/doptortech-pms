import "server-only";
import type { CommunicationChannel, CommunicationDirection, Prisma } from "@/generated/prisma/client";
import { hasPermission, PERMISSION_CODES, type AuthorizationContext } from "@/server/security";
import {
  buildPaginationMeta,
  normalizePagination,
  type DbClientLike,
  type PaginatedResult,
} from "./base-repository";
import { CLIENT_INTERACTION_SELECT, type ClientInteractionRecord } from "./sales-activity.repository";

export interface CommunicationListFilters {
  projectId?: string;
  queryId?: string;
  clientId?: string;
  channel?: CommunicationChannel;
  direction?: CommunicationDirection;
  followUpState?: "all" | "pending" | "overdue" | "completed";
  search?: string;
  page?: number;
  pageSize?: number;
}

export function buildInteractionReadScopeWhere(
  actor: AuthorizationContext,
): Prisma.ClientInteractionWhereInput {
  if (
    hasPermission(actor, PERMISSION_CODES.SYSTEM_MANAGE) ||
    hasPermission(actor, PERMISSION_CODES.PROJECTS_READ_ALL) ||
    hasPermission(actor, PERMISSION_CODES.QUERIES_READ)
  ) {
    return {};
  }

  if (!actor.employeeId) {
    return { id: "00000000-0000-0000-0000-000000000000" };
  }

  return {
    OR: [
      { handledById: actor.employeeId },
      {
        project: {
          assignments: {
            some: { employeeId: actor.employeeId, endedAt: null },
          },
        },
      },
    ],
  };
}

export async function findPaginatedClientInteractions(
  db: DbClientLike,
  actor: AuthorizationContext,
  filters: CommunicationListFilters = {},
): Promise<PaginatedResult<ClientInteractionRecord>> {
  const { page, pageSize, skip, take } = normalizePagination({
    page: filters.page,
    pageSize: filters.pageSize,
  });

  const conditions: Prisma.ClientInteractionWhereInput[] = [buildInteractionReadScopeWhere(actor)];
  if (filters.projectId) conditions.push({ projectId: filters.projectId });
  if (filters.queryId) conditions.push({ queryId: filters.queryId });
  if (filters.clientId) conditions.push({ clientId: filters.clientId });
  if (filters.channel) conditions.push({ channel: filters.channel });
  if (filters.direction) conditions.push({ direction: filters.direction });

  const now = new Date();
  if (filters.followUpState === "pending") {
    conditions.push({ nextFollowUpAt: { not: null }, followUpCompletedAt: null });
  } else if (filters.followUpState === "overdue") {
    conditions.push({ nextFollowUpAt: { lt: now }, followUpCompletedAt: null });
  } else if (filters.followUpState === "completed") {
    conditions.push({ followUpCompletedAt: { not: null } });
  }

  const search = filters.search?.trim();
  if (search) {
    conditions.push({
      OR: [
        { subject: { contains: search, mode: "insensitive" } },
        { summary: { contains: search, mode: "insensitive" } },
        { outcome: { contains: search, mode: "insensitive" } },
        { client: { companyName: { contains: search, mode: "insensitive" } } },
        { clientContact: { name: { contains: search, mode: "insensitive" } } },
        { project: { title: { contains: search, mode: "insensitive" } } },
        { project: { projectCode: { contains: search, mode: "insensitive" } } },
      ],
    });
  }

  const where: Prisma.ClientInteractionWhereInput =
    conditions.length === 1 ? conditions[0]! : { AND: conditions };

  const [total, items] = await Promise.all([
    db.clientInteraction.count({ where }),
    db.clientInteraction.findMany({
      where,
      select: CLIENT_INTERACTION_SELECT,
      orderBy: [{ occurredAt: "desc" }, { createdAt: "desc" }],
      skip,
      take,
    }),
  ]);

  return {
    items,
    pagination: buildPaginationMeta(total, page, pageSize),
  };
}

export async function findClientInteractionById(
  db: DbClientLike,
  id: string,
): Promise<ClientInteractionRecord | null> {
  return db.clientInteraction.findUnique({
    where: { id },
    select: CLIENT_INTERACTION_SELECT,
  });
}

export async function findCommunicationMetadataOptions(
  db: DbClientLike,
  actor: AuthorizationContext,
) {
  const hasAll =
    hasPermission(actor, PERMISSION_CODES.SYSTEM_MANAGE) ||
    hasPermission(actor, PERMISSION_CODES.PROJECTS_READ_ALL);

  const projectWhere: Prisma.ProjectWhereInput = hasAll
    ? { status: { not: "CANCELLED" } }
    : actor.employeeId
      ? {
          status: { not: "CANCELLED" },
          assignments: {
            some: { employeeId: actor.employeeId, endedAt: null },
          },
        }
      : { id: "00000000-0000-0000-0000-000000000000" };

  const projects = await db.project.findMany({
    where: projectWhere,
    orderBy: [{ createdAt: "desc" }],
    take: 100,
    select: {
      id: true,
      projectCode: true,
      title: true,
      clientId: true,
      deal: { select: { queryId: true } },
      client: {
        select: {
          id: true,
          companyName: true,
          contacts: {
            orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }],
            select: { id: true, name: true, email: true, designation: true, isPrimary: true },
          },
        },
      },
    },
  });

  return { projects };
}

export async function findProjectCommunicationSources(db: DbClientLike, projectId: string) {
  const project = await db.project.findUnique({
    where: { id: projectId },
    select: {
      id: true,
      projectCode: true,
      title: true,
      clientId: true,
      deal: { select: { queryId: true } },
    },
  });
  if (!project) return null;

  const interactionWhere: Prisma.ClientInteractionWhereInput = project.deal?.queryId
    ? {
        OR: [
          { projectId },
          { queryId: project.deal.queryId, projectId: null },
        ],
      }
    : { projectId };

  const [interactions, updates, handovers, activities] = await Promise.all([
    db.clientInteraction.findMany({
      where: interactionWhere,
      select: CLIENT_INTERACTION_SELECT,
      orderBy: [{ occurredAt: "desc" }],
      take: 100,
    }),
    db.projectUpdate.findMany({
      where: { projectId },
      orderBy: [{ createdAt: "desc" }],
      take: 100,
      select: {
        id: true,
        projectId: true,
        taskId: true,
        updateType: true,
        visibility: true,
        title: true,
        content: true,
        hasBlocker: true,
        nextFollowUpAt: true,
        structuredData: true,
        createdAt: true,
        task: { select: { taskCode: true, title: true } },
        author: {
          select: {
            id: true,
            designation: true,
            user: { select: { name: true } },
          },
        },
      },
    }),
    db.salesHandoverNote.findMany({
      where: { projectId },
      orderBy: [{ handoverAt: "desc" }],
      take: 50,
      select: {
        id: true,
        handoverCode: true,
        handoverTitle: true,
        status: true,
        lastCommunication: true,
        pendingActions: true,
        nextFollowUpAt: true,
        handoverAt: true,
        submittedAt: true,
        acknowledgedAt: true,
        outgoingEmployee: { select: { user: { select: { name: true } }, designation: true } },
        incomingEmployee: { select: { user: { select: { name: true } }, designation: true } },
      },
    }),
    db.projectActivity.findMany({
      where: {
        projectId,
        eventType: {
          in: [
            "SALES_BRIEF_CREATED",
            "SALES_BRIEF_VERIFIED",
            "CLIENT_APPROVAL_RECORDED",
            "PROJECT_DELIVERY_CONFIRMED",
          ],
        },
      },
      orderBy: [{ createdAt: "desc" }],
      take: 50,
      select: {
        id: true,
        eventType: true,
        entityType: true,
        entityId: true,
        description: true,
        createdAt: true,
        actor: { select: { designation: true, user: { select: { name: true } } } },
      },
    }),
  ]);

  return { project, interactions, updates, handovers, activities };
}
