import "server-only";
import type { DeliverableStatus, Prisma } from "@/generated/prisma/client";
import type { AuthorizationContext } from "@/server/security/permissions";
import {
  buildPaginationMeta,
  normalizePagination,
  type DbClientLike,
  type PaginatedResult,
  type PaginationParams,
} from "./base-repository";
import { buildProjectReadScopeWhere } from "./domain-repository-patterns";

export const DELIVERABLE_SUMMARY_SELECT = {
  id: true,
  deliverableCode: true,
  projectId: true,
  taskId: true,
  submittedById: true,
  deliverableType: true,
  title: true,
  description: true,
  referenceUrl: true,
  status: true,
  versionNumber: true,
  submittedAt: true,
  approvedAt: true,
  clientConfirmedAt: true,
  project: {
    select: {
      id: true,
      projectCode: true,
      title: true,
      status: true,
    },
  },
  task: {
    select: {
      id: true,
      taskCode: true,
      title: true,
    },
  },
  submittedBy: {
    select: {
      id: true,
      designation: true,
      user: { select: { id: true, name: true, email: true } },
    },
  },
  reviews: {
    orderBy: [{ reviewedAt: "desc" as const }],
    select: {
      id: true,
      reviewType: true,
      decision: true,
      feedback: true,
      revisionCause: true,
      isDeveloperFault: true,
      reviewedAt: true,
      reviewer: {
        select: {
          id: true,
          designation: true,
          user: { select: { name: true, email: true } },
        },
      },
    },
  },
} satisfies Prisma.DeliverableSelect;

export type DeliverableSummaryRecord = Prisma.DeliverableGetPayload<{
  select: typeof DELIVERABLE_SUMMARY_SELECT;
}>;

export interface DeliverableListFilters extends PaginationParams {
  projectId?: string;
  taskId?: string;
  status?: DeliverableStatus;
  search?: string;
}

export async function findPaginatedDeliverables(
  db: DbClientLike,
  actor: AuthorizationContext,
  filters: DeliverableListFilters = {},
): Promise<PaginatedResult<DeliverableSummaryRecord>> {
  const { page, pageSize, skip, take } = normalizePagination(filters);
  const projectScope = buildProjectReadScopeWhere(actor);
  const search = filters.search?.trim();

  const where: Prisma.DeliverableWhereInput = {
    project: projectScope,
    ...(filters.projectId ? { projectId: filters.projectId } : {}),
    ...(filters.taskId ? [{ taskId: filters.taskId }][0] : {}),
    ...(filters.status ? { status: filters.status } : {}),
    ...(search
      ? {
          OR: [
            { deliverableCode: { contains: search, mode: "insensitive" as const } },
            { title: { contains: search, mode: "insensitive" as const } },
            { task: { taskCode: { contains: search, mode: "insensitive" as const } } },
            { project: { projectCode: { contains: search, mode: "insensitive" as const } } },
          ],
        }
      : {}),
  };

  const [total, items] = await Promise.all([
    db.deliverable.count({ where }),
    db.deliverable.findMany({
      where,
      select: DELIVERABLE_SUMMARY_SELECT,
      orderBy: [{ submittedAt: "desc" }],
      skip,
      take,
    }),
  ]);

  return {
    items,
    pagination: buildPaginationMeta(total, page, pageSize),
  };
}

export async function findDeliverableDetailById(
  db: DbClientLike,
  deliverableId: string,
): Promise<DeliverableSummaryRecord | null> {
  return db.deliverable.findUnique({
    where: { id: deliverableId },
    select: DELIVERABLE_SUMMARY_SELECT,
  });
}
