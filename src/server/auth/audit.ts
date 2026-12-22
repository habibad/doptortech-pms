import "server-only";
import type { Prisma, PrismaClient } from "@/generated/prisma/client";

export type SecurityAuditAction =
  | "AUTH_LOGIN_SUCCESS"
  | "AUTH_LOGIN_FAILED"
  | "AUTH_LOGOUT"
  | "AUTH_PASSWORD_CHANGED"
  | "AUTH_PASSWORD_RESET_REQUESTED"
  | "AUTH_PASSWORD_RESET_COMPLETED"
  | "AUTH_SESSION_REVOKED"
  | "AUTH_ADMIN_PROVISIONED"
  | "RBAC_ACCESS_DENIED"
  | "RBAC_ROLE_CHANGED"
  | "EMPLOYEE_ONBOARDED"
  | "EMPLOYEE_PROFILE_UPDATED"
  | "EMPLOYEE_ACTIVATED"
  | "EMPLOYEE_DEACTIVATED"
  | "CLIENT_CREATED"
  | "CLIENT_UPDATED"
  | "CLIENT_CONTACT_ADDED"
  | "CLIENT_CONTACT_UPDATED"
  | "QUERY_CREATED"
  | "QUERY_UPDATED"
  | "QUERY_SOURCE_PROFILE_UPDATED"
  | "QUERY_ASSIGNED"
  | "QUERY_STATUS_CHANGED"
  | "PROPOSAL_CREATED"
  | "PROPOSAL_UPDATED"
  | "NEGOTIATION_RECORDED"
  | "DEAL_CREATED"
  | "DEAL_CONFIRMED"
  | "DEAL_LOST"
  | "CLIENT_INTERACTION_RECORDED"
  | "PROJECT_LAUNCHED"
  | "PROJECT_UPDATED"
  | "PROJECT_STATUS_CHANGED"
  | "PROJECT_HIGH_PRIORITY_ESCALATED"
  | "PROJECT_HIGH_PRIORITY_ACKNOWLEDGED"
  | "PROJECT_HIGH_PRIORITY_RESOLVED"
  | "PROJECT_ASSIGNED"
  | "PROJECT_ASSIGNMENT_ENDED"
  | "SALES_BRIEF_CREATED"
  | "SALES_BRIEF_VERIFIED"
  | "MILESTONE_CREATED"
  | "MILESTONE_UPDATED"
  | "MILESTONE_REORDERED"
  | "TASK_CREATED"
  | "TASK_UPDATED"
  | "TASK_ASSIGNED"
  | "TASK_STATUS_CHANGED"
  | "TASK_COMMENT_ADDED"
  | "DELIVERABLE_SUBMITTED"
  | "DELIVERABLE_REVIEWED"
  | "PROJECT_UPDATE_POSTED"
  | "PROJECT_UPDATE_COMMENT_CREATED"
  | "CLIENT_APPROVAL_RECORDED"
  | "PROJECT_DELIVERY_CONFIRMED"
  | "SCOPE_CHANGE_REQUESTED"
  | "SCOPE_CHANGE_REVIEWED"
  | "HANDOVER_CREATED"
  | "HANDOVER_UPDATED"
  | "HANDOVER_SUBMITTED"
  | "HANDOVER_ACKNOWLEDGED"
  | "HANDOVER_REJECTED"
  | "HANDOVER_CANCELLED"
  | "HANDOVER_REVISED"
  | "CLIENT_INTERACTION_UPDATED"
  | "COMMUNICATION_NOTE_CREATED"
  | "NOTIFICATION_PREFERENCES_UPDATED"
  | "NOTIFICATION_DELIVERY_RETRIED"
  | "CANCELLATION_REQUESTED"
  | "CANCELLATION_APPROVED"
  | "CANCELLATION_REJECTED"
  | "RESPONSIBILITY_ALLOCATIONS_UPDATED"
  | "RESPONSIBILITY_ALLOCATIONS_APPROVED"
  | "REFUND_REQUESTED"
  | "REFUND_APPROVED"
  | "REFUND_PROCESSED"
  | "REFUND_FAILED"
  | "REFUND_REJECTED"
  | "KPI_CALCULATED"
  | "KPI_SNAPSHOT_PUBLISHED"
  | "KPI_FORMULA_UPDATED"
  | "REPORT_GENERATED"
  | "REPORT_RECALCULATED"
  | "REPORT_VERSION_CREATED"
  | "REPORT_PUBLISHED";

export const ZERO_AUDIT_ENTITY_ID = "00000000-0000-0000-0000-000000000000";

const SENSITIVE_KEY_PATTERNS = [
  "password",
  "passwordhash",
  "token",
  "tokenhash",
  "cookie",
  "authorization",
  "secret",
  "resettoken",
  "sessiontoken",
  "rawtoken",
];

function isSensitiveKey(key: string): boolean {
  const normalized = key.toLowerCase().replace(/[_-]/g, "");
  return SENSITIVE_KEY_PATTERNS.some((pattern) => normalized.includes(pattern));
}

/**
 * Recursively redacts sensitive credential, token, cookie, and secret keys from audit payloads.
 */
export function redactAuditMetadata(value: unknown, depth = 0): Prisma.InputJsonValue | null | undefined {
  if (value === undefined || depth > 6) {
    return undefined;
  }
  if (value === null) {
    return null;
  }
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return value;
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (Array.isArray(value)) {
    const items: Array<Prisma.InputJsonValue | null> = [];
    for (const item of value) {
      const sanitized = redactAuditMetadata(item, depth + 1);
      if (sanitized !== undefined) {
        items.push(sanitized);
      }
    }
    return items;
  }
  if (typeof value === "object") {
    const record: { [key: string]: Prisma.InputJsonValue | null } = {};
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      if (isSensitiveKey(key)) {
        record[key] = "[REDACTED]";
        continue;
      }
      const sanitized = redactAuditMetadata(entry, depth + 1);
      if (sanitized !== undefined) {
        record[key] = sanitized;
      }
    }
    return record;
  }
  return String(value);
}

export type DbClientLike = PrismaClient | Prisma.TransactionClient;

export interface SecurityAuditInput {
  actorId?: string | null;
  entityType: string;
  entityId: string;
  action: SecurityAuditAction;
  ipAddress?: string | null;
  oldValues?: Record<string, unknown>;
  newValues?: Record<string, unknown>;
}

/**
 * Persists a sanitized security audit record inside `audit_logs`.
 */
export async function writeSecurityAuditLog(
  db: DbClientLike,
  input: SecurityAuditInput,
): Promise<void> {
  const sanitizedOld = input.oldValues
    ? (redactAuditMetadata(input.oldValues) as Prisma.InputJsonObject | undefined)
    : undefined;
  const sanitizedNew = input.newValues
    ? (redactAuditMetadata(input.newValues) as Prisma.InputJsonObject | undefined)
    : undefined;

  await db.auditLog.create({
    data: {
      actorId: input.actorId ?? null,
      entityType: input.entityType.slice(0, 80),
      entityId: input.entityId,
      action: input.action,
      ipAddress: input.ipAddress ? input.ipAddress.slice(0, 64) : null,
      ...(sanitizedOld !== undefined ? { oldValues: sanitizedOld } : {}),
      ...(sanitizedNew !== undefined ? { newValues: sanitizedNew } : {}),
    },
  });
}
