import "server-only";
import { parseOrThrow } from "@/lib/validations";
import {
  findPaginatedAuditLogs,
  type AuditLogRecord,
  type DbClientLike,
  type PaginatedResult,
} from "@/server/repositories";
import { PERMISSION_CODES } from "@/server/security";
import { enforceServicePermission, type ServiceContext } from "@/server/services/base-service";
import type { AuditLogItemDto } from "../types/audit.types";
import {
  auditLogListQuerySchema,
  type AuditLogListQueryInput,
} from "../validators/audit.validators";

function toAuditLogDto(record: AuditLogRecord): AuditLogItemDto {
  return {
    id: record.id,
    actorId: record.actorId,
    actor: record.actor
      ? {
          id: record.actor.id,
          name: record.actor.name,
          email: record.actor.email,
        }
      : null,
    entityType: record.entityType,
    entityId: record.entityId,
    action: record.action,
    oldValues: record.oldValues,
    newValues: record.newValues,
    ipAddress: record.ipAddress,
    createdAt: record.createdAt.toISOString(),
  };
}

/**
 * Lists immutable PostgreSQL audit records after verifying `audit:read` permission on the server.
 */
export async function listAuditLogs(
  db: DbClientLike,
  ctx: ServiceContext,
  rawQuery: Partial<AuditLogListQueryInput> = {},
): Promise<PaginatedResult<AuditLogItemDto>> {
  await enforceServicePermission(db, ctx, PERMISSION_CODES.AUDIT_READ, {
    entityType: "AUDIT_LOG",
    operation: "list_audit_logs",
  });

  const query = parseOrThrow(auditLogListQuerySchema, rawQuery);
  const result = await findPaginatedAuditLogs(db, {
    action: query.action,
    entityType: query.entityType,
    actorId: query.actorId,
    search: query.search,
    from: query.from,
    to: query.to,
    page: query.page,
    pageSize: query.pageSize,
  });

  return {
    items: result.items.map(toAuditLogDto),
    pagination: result.pagination,
  };
}
