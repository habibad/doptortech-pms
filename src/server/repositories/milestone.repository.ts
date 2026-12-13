import "server-only";
import type { MilestoneStatus, Prisma } from "@/generated/prisma/client";
import type { AuthorizationContext } from "@/server/security/permissions";
import {
  buildPaginationMeta,
  normalizePagination,
  type DbClientLike,
  type PaginatedResult,
  type PaginationParams,
} from "./base-repository";
import { buildProjectReadScopeWhere } from "./domain-repository-patterns";

export const MILESTONE_SUMMARY_SELECT = {
  id: true,
  projectId: true,
  title: true,
  description: true,
  startDate: true,
  deadline: true,
  status: true,
  displayOrder: true,
  createdAt: true,
  updatedAt: true,
  project: {
    select: {
      id: true,
      projectCode: true,
      title: true,
      status: true,
    },
  },
  _count: {
    select: { tasks: true },
  },
  tasks: {
    select: {
      id: true,
      taskCode: true,
      title: true,
      parentTaskId: true,
      weight: true,
      progressPercent: true,
      deadline: true,
      priority: true,
      status: { select: { code: true, name: true } },
    },
    orderBy: [{ deadline: "asc" as const }],
  },
} satisfies Prisma.MilestoneSelect;

export type MilestoneSummaryRecord = Prisma.MilestoneGetPayload<{
  select: typeof MILESTONE_SUMMARY_SELECT;
}>;

export interface MilestoneListFilters extends PaginationParams {
  projectId?: string;
  status?: MilestoneStatus;
  search?: string;
}

export async function findPaginatedMilestones(
  db: DbClientLike,
  actor: AuthorizationContext,
  filters: MilestoneListFilters = {},
): Promise<PaginatedResult<MilestoneSummaryRecord>> {
  const { page, pageSize, skip, take } = normalizePagination(filters);
  const projectScope = buildProjectReadScopeWhere(actor);
  const search = filters.search?.trim();

  const where: Prisma.MilestoneWhereInput = {
    project: projectScope,
    ...(filters.projectId ? { projectId: filters.projectId } : {}),
    ...(filters.status ? { status: filters.status } : {}),
    ...(search
      ? {
          OR: [
            { title: { contains: search, mode: "insensitive" as const } },
            { project: { title: { contains: search, mode: "insensitive" as const } } },
            { project: { projectCode: { contains: search, mode: "insensitive" as const } } },
          ],
        }
      : {}),
  };

  const [total, items] = await Promise.all([
    db.milestone.count({ where }),
    db.milestone.findMany({
      where,
      select: MILESTONE_SUMMARY_SELECT,
      orderBy: [{ deadline: "asc" }, { displayOrder: "asc" }],
      skip,
      take,
    }),
  ]);

  return {
    items,
    pagination: buildPaginationMeta(total, page, pageSize),
  };
}

export async function findMilestoneDetailById(
  db: DbClientLike,
  milestoneId: string,
): Promise<MilestoneSummaryRecord | null> {
  return db.milestone.findUnique({
    where: { id: milestoneId },
    select: MILESTONE_SUMMARY_SELECT,
  });
}
