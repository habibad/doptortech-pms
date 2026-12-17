import "server-only";
import type { CancellationApprovalStatus, Prisma } from "@/generated/prisma/client";
import type { AuthorizationContext } from "@/server/security/permissions";
import {
  buildPaginationMeta,
  normalizePagination,
  type DbClientLike,
  type PaginatedResult,
  type PaginationParams,
} from "./base-repository";
import { buildProjectReadScopeWhere } from "./domain-repository-patterns";

export const CANCELLATION_SUMMARY_SELECT = {
  id: true,
  cancellationCode: true,
  projectId: true,
  reasonId: true,
  requestedById: true,
  approvedById: true,
  rejectedById: true,
  cancellationDetails: true,
  evidenceReference: true,
  rejectionReason: true,
  originalProjectValue: true,
  approvedRefundAmount: true,
  currency: true,
  approvalStatus: true,
  requestedAt: true,
  approvedAt: true,
  rejectedAt: true,
  cancelledAt: true,
  project: {
    select: {
      id: true,
      projectCode: true,
      title: true,
      status: true,
      budget: true,
      currency: true,
      client: { select: { id: true, companyName: true } },
    },
  },
  reason: {
    select: { id: true, reasonCode: true, reasonName: true },
  },
  requestedBy: {
    select: { id: true, designation: true, user: { select: { id: true, name: true, email: true } } },
  },
  approvedBy: {
    select: { id: true, designation: true, user: { select: { id: true, name: true, email: true } } },
  },
  rejectedBy: {
    select: { id: true, designation: true, user: { select: { id: true, name: true, email: true } } },
  },
  allocations: {
    orderBy: [{ responsibilityShare: "desc" as const }],
    select: {
      id: true,
      employeeId: true,
      responsibilityShare: true,
      justification: true,
      status: true,
      reviewedAt: true,
      employee: {
        select: { id: true, designation: true, user: { select: { id: true, name: true, email: true } } },
      },
      reviewedBy: {
        select: { id: true, user: { select: { name: true } } },
      },
    },
  },
  refunds: {
    orderBy: [{ createdAt: "desc" as const }],
    select: {
      id: true,
      refundCode: true,
      refundAmount: true,
      currency: true,
      refundPercentage: true,
      status: true,
      paymentMethod: true,
      paymentReference: true,
      processedAt: true,
      createdAt: true,
    },
  },
} satisfies Prisma.ProjectCancellationSelect;

export const CANCELLATION_DETAIL_SELECT = {
  ...CANCELLATION_SUMMARY_SELECT,
  allocationHistory: {
    orderBy: [{ createdAt: "desc" as const }],
    take: 50,
    select: {
      id: true,
      employeeId: true,
      action: true,
      oldShare: true,
      newShare: true,
      justification: true,
      createdAt: true,
      changedBy: {
        select: { id: true, designation: true, user: { select: { name: true } } },
      },
    },
  },
} satisfies Prisma.ProjectCancellationSelect;

export type CancellationSummaryRecord = Prisma.ProjectCancellationGetPayload<{
  select: typeof CANCELLATION_SUMMARY_SELECT;
}>;

export type CancellationDetailRecord = Prisma.ProjectCancellationGetPayload<{
  select: typeof CANCELLATION_DETAIL_SELECT;
}>;

export interface CancellationListFilters extends PaginationParams {
  status?: CancellationApprovalStatus;
  projectId?: string;
  search?: string;
}

export async function findPaginatedCancellations(
  db: DbClientLike,
  actor: AuthorizationContext,
  filters: CancellationListFilters = {},
): Promise<PaginatedResult<CancellationSummaryRecord>> {
  const { page, pageSize, skip, take } = normalizePagination(filters);
  const projectScope = buildProjectReadScopeWhere(actor);
  const search = filters.search?.trim();

  const where: Prisma.ProjectCancellationWhereInput = {
    project: projectScope,
    ...(filters.status ? { approvalStatus: filters.status } : {}),
    ...(filters.projectId ? { projectId: filters.projectId } : {}),
    ...(search
      ? {
          OR: [
            { cancellationCode: { contains: search, mode: "insensitive" as const } },
            { project: { projectCode: { contains: search, mode: "insensitive" as const } } },
            { project: { title: { contains: search, mode: "insensitive" as const } } },
            { project: { client: { companyName: { contains: search, mode: "insensitive" as const } } } },
          ],
        }
      : {}),
  };

  const [total, items] = await Promise.all([
    db.projectCancellation.count({ where }),
    db.projectCancellation.findMany({
      where,
      select: CANCELLATION_SUMMARY_SELECT,
      orderBy: [{ requestedAt: "desc" }],
      skip,
      take,
    }),
  ]);

  return { items, pagination: buildPaginationMeta(total, page, pageSize) };
}

export async function findCancellationDetailById(
  db: DbClientLike,
  cancellationId: string,
): Promise<CancellationDetailRecord | null> {
  return db.projectCancellation.findUnique({
    where: { id: cancellationId },
    select: CANCELLATION_DETAIL_SELECT,
  });
}

export async function findCancellationMetadata(
  db: DbClientLike,
  actor: AuthorizationContext,
) {
  const projectScope = buildProjectReadScopeWhere(actor);
  const [reasons, eligibleProjects, activeEmployees] = await Promise.all([
    db.cancellationReason.findMany({
      where: { isActive: true },
      orderBy: [{ reasonName: "asc" }],
      select: { id: true, reasonCode: true, reasonName: true },
    }),
    db.project.findMany({
      where: {
        ...projectScope,
        status: { notIn: ["CANCELLED", "DELIVERED"] },
        cancellations: {
          none: {
            approvalStatus: { in: ["PENDING_ADMIN_APPROVAL", "APPROVED"] },
          },
        },
      },
      orderBy: [{ createdAt: "desc" }],
      take: 100,
      select: {
        id: true,
        projectCode: true,
        title: true,
        budget: true,
        currency: true,
        status: true,
        client: { select: { companyName: true } },
      },
    }),
    db.employee.findMany({
      where: { isActive: true, user: { isActive: true } },
      orderBy: [{ user: { name: "asc" } }],
      select: {
        id: true,
        designation: true,
        user: { select: { id: true, name: true, email: true } },
      },
    }),
  ]);

  return { reasons, eligibleProjects, activeEmployees };
}
