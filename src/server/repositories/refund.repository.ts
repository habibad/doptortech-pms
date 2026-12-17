import "server-only";
import type { Prisma, RefundStatus } from "@/generated/prisma/client";
import {
  buildPaginationMeta,
  normalizePagination,
  type DbClientLike,
  type PaginatedResult,
  type PaginationParams,
} from "./base-repository";

export const REFUND_DETAIL_SELECT = {
  id: true,
  refundCode: true,
  cancellationId: true,
  requestedById: true,
  approvedById: true,
  processedById: true,
  refundAmount: true,
  currency: true,
  refundPercentage: true,
  refundReason: true,
  paymentMethod: true,
  paymentReference: true,
  failureReason: true,
  rejectionReason: true,
  status: true,
  approvedAt: true,
  processedAt: true,
  createdAt: true,
  updatedAt: true,
  cancellation: {
    select: {
      id: true,
      cancellationCode: true,
      projectId: true,
      approvedRefundAmount: true,
      originalProjectValue: true,
      currency: true,
      approvalStatus: true,
      project: {
        select: {
          id: true,
          projectCode: true,
          title: true,
          client: { select: { id: true, companyName: true } },
        },
      },
    },
  },
  requestedBy: {
    select: { id: true, designation: true, user: { select: { name: true } } },
  },
  approvedBy: {
    select: { id: true, designation: true, user: { select: { name: true } } },
  },
  processedBy: {
    select: { id: true, designation: true, user: { select: { name: true } } },
  },
  events: {
    orderBy: [{ createdAt: "desc" as const }],
    select: {
      id: true,
      eventType: true,
      amount: true,
      currency: true,
      paymentMethod: true,
      paymentReference: true,
      notes: true,
      createdAt: true,
      actor: {
        select: { id: true, designation: true, user: { select: { name: true } } },
      },
    },
  },
} satisfies Prisma.RefundSelect;

export type RefundDetailRecord = Prisma.RefundGetPayload<{
  select: typeof REFUND_DETAIL_SELECT;
}>;

export interface RefundListFilters extends PaginationParams {
  status?: RefundStatus;
  cancellationId?: string;
  search?: string;
}

export async function findPaginatedRefunds(
  db: DbClientLike,
  filters: RefundListFilters = {},
): Promise<PaginatedResult<RefundDetailRecord>> {
  const { page, pageSize, skip, take } = normalizePagination(filters);
  const search = filters.search?.trim();

  const where: Prisma.RefundWhereInput = {
    ...(filters.status ? { status: filters.status } : {}),
    ...(filters.cancellationId ? { cancellationId: filters.cancellationId } : {}),
    ...(search
      ? {
          OR: [
            { refundCode: { contains: search, mode: "insensitive" as const } },
            { paymentReference: { contains: search, mode: "insensitive" as const } },
            { cancellation: { cancellationCode: { contains: search, mode: "insensitive" as const } } },
            { cancellation: { project: { projectCode: { contains: search, mode: "insensitive" as const } } } },
            { cancellation: { project: { title: { contains: search, mode: "insensitive" as const } } } },
          ],
        }
      : {}),
  };

  const [total, items] = await Promise.all([
    db.refund.count({ where }),
    db.refund.findMany({
      where,
      select: REFUND_DETAIL_SELECT,
      orderBy: [{ createdAt: "desc" }],
      skip,
      take,
    }),
  ]);

  return { items, pagination: buildPaginationMeta(total, page, pageSize) };
}

export async function findRefundDetailById(
  db: DbClientLike,
  refundId: string,
): Promise<RefundDetailRecord | null> {
  return db.refund.findUnique({
    where: { id: refundId },
    select: REFUND_DETAIL_SELECT,
  });
}

export async function findApprovedCancellationsForRefund(db: DbClientLike) {
  return db.projectCancellation.findMany({
    where: {
      approvalStatus: "APPROVED",
      approvedRefundAmount: { gt: 0 },
    },
    orderBy: [{ approvedAt: "desc" }],
    select: {
      id: true,
      cancellationCode: true,
      approvedRefundAmount: true,
      originalProjectValue: true,
      currency: true,
      project: {
        select: {
          id: true,
          projectCode: true,
          title: true,
          client: { select: { companyName: true } },
        },
      },
      refunds: {
        select: {
          refundAmount: true,
          status: true,
        },
      },
    },
  });
}
