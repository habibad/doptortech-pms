import "server-only";
import { Prisma, type PrismaClient } from "@/generated/prisma/client";
import { DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE } from "@/lib/constants";

/**
 * Shared Prisma database handle supporting either root PrismaClient or transactional clients.
 */
export type DbClientLike = PrismaClient | Prisma.TransactionClient;

export interface PaginationParams {
  page?: number;
  pageSize?: number;
}

export interface PaginationMeta {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface PaginatedResult<T> {
  items: T[];
  pagination: PaginationMeta;
}

/**
 * Normalizes page / pageSize bounds and computes Prisma skip/take values.
 */
export function normalizePagination(params: PaginationParams = {}): {
  page: number;
  pageSize: number;
  skip: number;
  take: number;
} {
  const page = Number.isFinite(params.page) && (params.page ?? 0) >= 1 ? Math.floor(params.page!) : 1;
  const rawSize =
    Number.isFinite(params.pageSize) && (params.pageSize ?? 0) >= 1
      ? Math.floor(params.pageSize!)
      : DEFAULT_PAGE_SIZE;
  const pageSize = Math.min(rawSize, MAX_PAGE_SIZE);

  return {
    page,
    pageSize,
    skip: (page - 1) * pageSize,
    take: pageSize,
  };
}

/**
 * Builds consistent pagination metadata from total row count and normalized bounds.
 */
export function buildPaginationMeta(total: number, page: number, pageSize: number): PaginationMeta {
  const safeTotal = Math.max(0, total);
  const totalPages = Math.max(1, Math.ceil(safeTotal / pageSize));
  return {
    page,
    pageSize,
    total: safeTotal,
    totalPages,
  };
}

/**
 * Detects PostgreSQL unique constraint violations (`P2002`) cleanly across Prisma calls.
 */
export function isPrismaUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
}
