import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { redactAuditMetadata } from "@/server/auth/audit";
import {
  buildPaginationMeta,
  normalizePagination,
  type DbClientLike,
  type PaginatedResult,
} from "@/server/repositories/base-repository";

export const SAFE_AUDIT_LOG_SELECT = {
  id: true,
  actorId: true,
  entityType: true,
  entityId: true,
  action: true,
  oldValues: true,
  newValues: true,
  ipAddress: true,
  createdAt: true,
  actor: {
    select: {
      id: true,
      name: true,
      email: true,
    },
  },
} satisfies Prisma.AuditLogSelect;

export type AuditLogRecord = Prisma.AuditLogGetPayload<{
  select: typeof SAFE_AUDIT_LOG_SELECT;
}>;

export interface AuditLogQueryFilters {
  action?: string;
  entityType?: string;
  actorId?: string;
  search?: string;
  from?: Date;
  to?: Date;
  page?: number;
  pageSize?: number;
}

/**
 * Queries immutable `audit_logs` records with safe actor attribution and redacted payloads.
 */
export async function findPaginatedAuditLogs(
  db: DbClientLike,
  filters: AuditLogQueryFilters = {},
): Promise<PaginatedResult<AuditLogRecord>> {
  const { page, pageSize, skip, take } = normalizePagination({
    page: filters.page,
    pageSize: filters.pageSize,
  });

  const conditions: Prisma.AuditLogWhereInput[] = [];

  if (filters.action) {
    conditions.push({ action: filters.action });
  }
  if (filters.entityType) {
    conditions.push({ entityType: filters.entityType });
  }
  if (filters.actorId) {
    conditions.push({ actorId: filters.actorId });
  }
  if (filters.from || filters.to) {
    conditions.push({
      createdAt: {
        ...(filters.from ? { gte: filters.from } : {}),
        ...(filters.to ? { lte: filters.to } : {}),
      },
    });
  }

  const trimmedSearch = filters.search?.trim();
  if (trimmedSearch) {
    conditions.push({
      OR: [
        { action: { contains: trimmedSearch, mode: "insensitive" } },
        { entityType: { contains: trimmedSearch, mode: "insensitive" } },
        { actor: { name: { contains: trimmedSearch, mode: "insensitive" } } },
        { actor: { email: { contains: trimmedSearch, mode: "insensitive" } } },
      ],
    });
  }

  const where: Prisma.AuditLogWhereInput = conditions.length > 0 ? { AND: conditions } : {};

  const [total, rawItems] = await Promise.all([
    db.auditLog.count({ where }),
    db.auditLog.findMany({
      where,
      select: SAFE_AUDIT_LOG_SELECT,
      orderBy: [{ createdAt: "desc" }],
      skip,
      take,
    }),
  ]);

  // Apply defensive read-time redaction on JSON metadata payloads as defense-in-depth.
  const items: AuditLogRecord[] = rawItems.map((entry) => ({
    ...entry,
    oldValues:
      entry.oldValues !== null
        ? (redactAuditMetadata(entry.oldValues) as Prisma.JsonValue)
        : null,
    newValues:
      entry.newValues !== null
        ? (redactAuditMetadata(entry.newValues) as Prisma.JsonValue)
        : null,
  }));

  return {
    items,
    pagination: buildPaginationMeta(total, page, pageSize),
  };
}
