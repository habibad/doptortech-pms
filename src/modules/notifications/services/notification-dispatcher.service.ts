import "server-only";
import type { NotificationDeliveryStatus, PrismaClient } from "@/generated/prisma/client";
import { ConflictError, NotFoundError } from "@/lib/errors";
import { idSchema, parseOrThrow } from "@/lib/validations";
import {
  buildTransactionalNotificationEmail,
  getNotificationEventMeta,
  type NotificationEventType,
} from "@/modules/notifications/constants/notification-events";
import { writeSecurityAuditLog } from "@/server/auth";
import { sendTransactionalEmail } from "@/server/email/email.service";
import { createInAppNotification, type DbClientLike } from "@/server/repositories";
import { PERMISSION_CODES } from "@/server/security";
import {
  enforceServicePermission,
  runInTransaction,
  type ServiceContext,
} from "@/server/services/base-service";
import { resolveEligibleRecipients } from "./notification-recipients.service";

export interface NotificationPreferenceFlags {
  inAppEnabled: boolean;
  emailEnabled: boolean;
  assignmentsEnabled: boolean;
  tasksDeliverablesEnabled: boolean;
  handoversEnabled: boolean;
}

export const DEFAULT_NOTIFICATION_PREFERENCES: NotificationPreferenceFlags = {
  inAppEnabled: true,
  emailEnabled: true,
  assignmentsEnabled: true,
  tasksDeliverablesEnabled: true,
  handoversEnabled: true,
};

export interface NotificationDispatchEvent {
  recipientUserIds: string[];
  actorUserId?: string | null;
  excludeActor?: boolean;
  projectId?: string | null;
  eventType: NotificationEventType | string;
  title: string;
  message: string;
  /** Optional sanitized summary for outbound email (never includes confidential internal notes). */
  emailSummary?: string;
  entityType: string;
  entityId: string;
  actionUrl?: string | null;
  /** Optional suffix to differentiate distinct events on the same entity/user/type. */
  dedupeKey?: string | null;
  /** Allows disabling email dispatch on a specific call even for email-eligible types. */
  sendEmail?: boolean;
}

export interface EmitNotificationsResult {
  notificationIds: string[];
  emailDeliveryIds: string[];
}

export interface EmailProcessingSummary {
  processed: number;
  sent: number;
  skipped: number;
  failed: number;
}

function tryResolveAppOrigin(): string | null {
  const origin = process.env.APP_ORIGIN?.trim();
  if (!origin) return null;
  try {
    const parsed = new URL(origin);
    return parsed.origin;
  } catch {
    return null;
  }
}

export function sanitizeEmailErrorMessage(raw: string | null | undefined): string {
  if (!raw) return "Email delivery attempt failed.";
  const scrubbed = raw
    .replace(/(password|pass|secret|token)\s*[:=]\s*\S+/gi, "$1=[REDACTED]")
    .replace(/[\r\n]+/g, " ")
    .trim();
  return (scrubbed || "Email delivery attempt failed.").slice(0, 400);
}

export function computeEmailRetryDelayMs(attemptNumber: number): number {
  if (attemptNumber <= 1) return 2 * 60_000;
  if (attemptNumber === 2) return 10 * 60_000;
  return 30 * 60_000;
}

/**
 * Evaluates user notification preferences cleanly without suppressing mandatory workflow/security accountability.
 */
export function evaluateNotificationPreference(
  eventType: string,
  pref: NotificationPreferenceFlags = DEFAULT_NOTIFICATION_PREFERENCES,
): { allowInApp: boolean; allowEmail: boolean } {
  const meta = getNotificationEventMeta(eventType);

  let categoryEnabled = true;
  if (meta.preferenceGroup === "ASSIGNMENTS") {
    categoryEnabled = pref.assignmentsEnabled;
  } else if (meta.preferenceGroup === "TASKS_DELIVERABLES") {
    categoryEnabled = pref.tasksDeliverablesEnabled;
  } else if (meta.preferenceGroup === "HANDOVERS") {
    categoryEnabled = pref.handoversEnabled;
  }

  const allowInApp = meta.mandatoryInApp ? true : pref.inAppEnabled && categoryEnabled;
  const allowEmail = meta.emailEligible && pref.emailEnabled && categoryEnabled;

  return { allowInApp, allowEmail };
}

function buildIdempotencyKey(params: {
  eventType: string;
  entityId: string;
  userId: string;
  dedupeKey?: string | null;
}): string {
  const base = `${params.eventType}:${params.entityId}:${params.userId}`;
  const full = params.dedupeKey ? `${base}:${params.dedupeKey}` : base;
  return full.slice(0, 180);
}

/**
 * Emits one or more notifications transactionally (`tx`), performing:
 * - active recipient validation & actor exclusion
 * - recipient deduplication
 * - preference checks
 * - idempotent notification + IN_APP delivery creation
 * - sanitized EMAIL outbox queue insertion
 */
export async function emitNotificationEvents(
  tx: DbClientLike,
  events: NotificationDispatchEvent[],
): Promise<EmitNotificationsResult> {
  if (events.length === 0) {
    return { notificationIds: [], emailDeliveryIds: [] };
  }

  const allCandidateIds = Array.from(
    new Set(events.flatMap((e) => e.recipientUserIds.filter(Boolean))),
  );
  if (allCandidateIds.length === 0) {
    return { notificationIds: [], emailDeliveryIds: [] };
  }

  const prefRows = await tx.notificationPreference.findMany({
    where: { userId: { in: allCandidateIds } },
    select: {
      userId: true,
      inAppEnabled: true,
      emailEnabled: true,
      assignmentsEnabled: true,
      tasksDeliverablesEnabled: true,
      handoversEnabled: true,
    },
  });
  const prefMap = new Map<string, NotificationPreferenceFlags>(
    prefRows.map((p) => [
      p.userId,
      {
        inAppEnabled: p.inAppEnabled,
        emailEnabled: p.emailEnabled,
        assignmentsEnabled: p.assignmentsEnabled,
        tasksDeliverablesEnabled: p.tasksDeliverablesEnabled,
        handoversEnabled: p.handoversEnabled,
      },
    ]),
  );

  const appOrigin = tryResolveAppOrigin();
  const notificationIds: string[] = [];
  const emailDeliveryIds: string[] = [];

  for (const ev of events) {
    const recipients = await resolveEligibleRecipients(tx, {
      candidateUserIds: ev.recipientUserIds,
      actorUserId: ev.actorUserId,
      excludeActor: ev.excludeActor ?? true,
    });
    if (recipients.length === 0) continue;

    for (const recipient of recipients) {
      const pref = prefMap.get(recipient.userId) ?? DEFAULT_NOTIFICATION_PREFERENCES;
      const { allowInApp, allowEmail } = evaluateNotificationPreference(ev.eventType, pref);

      if (!allowInApp) {
        continue;
      }

      const shouldQueueEmail = allowEmail && ev.sendEmail !== false;
      const emailPayload = shouldQueueEmail
        ? buildTransactionalNotificationEmail({
            recipientName: recipient.name,
            title: ev.title,
            summary: ev.emailSummary ?? ev.message,
            actionUrl: ev.actionUrl,
            appOrigin,
          })
        : null;

      const idempotencyKey = ev.dedupeKey !== null
        ? buildIdempotencyKey({
            eventType: ev.eventType,
            entityId: ev.entityId,
            userId: recipient.userId,
            dedupeKey: ev.dedupeKey,
          })
        : null;

      const created = await createInAppNotification(tx, {
        userId: recipient.userId,
        projectId: ev.projectId ?? null,
        eventType: ev.eventType,
        title: ev.title,
        message: ev.message,
        entityType: ev.entityType,
        entityId: ev.entityId,
        actionUrl: ev.actionUrl ?? null,
        idempotencyKey,
        emailDelivery: emailPayload
          ? {
              recipientEmail: recipient.email,
              subject: emailPayload.subject,
              payloadText: emailPayload.text,
              maxAttempts: 3,
            }
          : null,
      });

      if (!created.deduplicated) {
        notificationIds.push(created.id);
        if (created.emailDeliveryId) {
          emailDeliveryIds.push(created.emailDeliveryId);
        }
      }
    }
  }

  return { notificationIds, emailDeliveryIds };
}

interface ClaimedEmailDelivery {
  id: string;
  recipientEmail: string;
  subject: string;
  payloadText: string;
  attemptCount: number;
  maxAttempts: number;
}

async function deliverSingleClaimedEmail(
  db: PrismaClient,
  row: ClaimedEmailDelivery,
): Promise<NotificationDeliveryStatus> {
  const now = new Date();
  const result = await sendTransactionalEmail({
    to: row.recipientEmail,
    subject: row.subject,
    text: row.payloadText,
  });

  if (!result.configured) {
    await db.notificationDelivery.update({
      where: { id: row.id },
      data: {
        deliveryStatus: "SKIPPED",
        lastAttemptAt: now,
        nextRetryAt: null,
        failureReason: sanitizeEmailErrorMessage(
          result.reason ?? "SMTP transport is not configured; email delivery skipped.",
        ),
      },
    });
    return "SKIPPED";
  }

  const nextAttempt = row.attemptCount + 1;
  if (result.delivered) {
    await db.notificationDelivery.update({
      where: { id: row.id },
      data: {
        deliveryStatus: "SENT",
        attemptCount: nextAttempt,
        lastAttemptAt: now,
        sentAt: now,
        nextRetryAt: null,
        providerMessageId: result.messageId ? result.messageId.slice(0, 255) : null,
        failureReason: null,
      },
    });
    return "SENT";
  }

  const nextRetryAt =
    nextAttempt < row.maxAttempts
      ? new Date(now.getTime() + computeEmailRetryDelayMs(nextAttempt))
      : null;

  await db.notificationDelivery.update({
    where: { id: row.id },
    data: {
      deliveryStatus: "FAILED",
      attemptCount: nextAttempt,
      lastAttemptAt: now,
      nextRetryAt,
      failureReason: sanitizeEmailErrorMessage(result.reason),
    },
  });
  return "FAILED";
}

/**
 * Processes queued `EMAIL` outbox deliveries for specific IDs safely after the caller transaction commits.
 * Never holds database locks across SMTP network I/O and never throws to callers.
 */
export async function processEmailDeliveriesByIds(
  db: PrismaClient,
  deliveryIds: string[],
): Promise<EmailProcessingSummary> {
  const uniqueIds = Array.from(new Set(deliveryIds.filter(Boolean)));
  if (uniqueIds.length === 0) {
    return { processed: 0, sent: 0, skipped: 0, failed: 0 };
  }

  const summary: EmailProcessingSummary = { processed: 0, sent: 0, skipped: 0, failed: 0 };

  for (const deliveryId of uniqueIds) {
    const claimed = await db.$transaction(async (tx): Promise<ClaimedEmailDelivery | null> => {
      const locked = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT d."id"
        FROM "notification_deliveries" d
        INNER JOIN "notifications" n ON n."id" = d."notification_id"
        INNER JOIN "users" u ON u."id" = n."user_id"
        LEFT JOIN "employees" e ON e."user_id" = u."id"
        WHERE d."id" = ${deliveryId}::uuid
          AND d."channel" = 'EMAIL'
          AND d."delivery_status" IN ('PENDING', 'FAILED')
          AND d."attempt_count" < d."max_attempts"
          AND u."is_active" = true
          AND (e."id" IS NULL OR e."is_active" = true)
        FOR UPDATE OF d SKIP LOCKED
      `;
      if (locked.length === 0) return null;

      const record = await tx.notificationDelivery.findUnique({
        where: { id: deliveryId },
        select: {
          id: true,
          recipientEmail: true,
          subject: true,
          payloadText: true,
          attemptCount: true,
          maxAttempts: true,
        },
      });
      if (!record || !record.recipientEmail || !record.subject || !record.payloadText) {
        await tx.notificationDelivery.update({
          where: { id: deliveryId },
          data: {
            deliveryStatus: "FAILED",
            lastAttemptAt: new Date(),
            nextRetryAt: null,
            failureReason: "Missing recipient email or payload content.",
          },
        });
        return null;
      }

      await tx.notificationDelivery.update({
        where: { id: deliveryId },
        data: { lastAttemptAt: new Date() },
      });

      return {
        id: record.id,
        recipientEmail: record.recipientEmail,
        subject: record.subject,
        payloadText: record.payloadText,
        attemptCount: record.attemptCount,
        maxAttempts: record.maxAttempts,
      };
    });

    if (!claimed) continue;
    summary.processed++;
    const status = await deliverSingleClaimedEmail(db, claimed);
    if (status === "SENT") summary.sent++;
    else if (status === "SKIPPED") summary.skipped++;
    else if (status === "FAILED") summary.failed++;
  }

  return summary;
}

/**
 * Post-commit best-effort email dispatch wrapper so SMTP failure never rolls back business transactions.
 */
export async function dispatchQueuedEmailsSafely(
  db: PrismaClient | DbClientLike,
  deliveryIds: string[],
): Promise<EmailProcessingSummary> {
  if (deliveryIds.length === 0 || !("$transaction" in db) || typeof db.$transaction !== "function") {
    return { processed: 0, sent: 0, skipped: 0, failed: 0 };
  }
  try {
    return await processEmailDeliveriesByIds(db as PrismaClient, deliveryIds);
  } catch (error) {
    console.error(
      "[notifications] Unexpected post-commit email dispatch error:",
      sanitizeEmailErrorMessage(error instanceof Error ? error.message : "Unknown error"),
    );
    return { processed: 0, sent: 0, skipped: 0, failed: deliveryIds.length };
  }
}

/**
 * Claims due `PENDING` or retry-ready `FAILED` email deliveries in batches and processes them cleanly.
 */
export async function processPendingEmailDeliveries(
  db: PrismaClient,
  options: { limit?: number } = {},
): Promise<EmailProcessingSummary> {
  const limit = Math.min(100, Math.max(1, options.limit ?? 25));
  const now = new Date();

  const dueRows = await db.notificationDelivery.findMany({
    where: {
      channel: "EMAIL",
      OR: [
        { deliveryStatus: "PENDING" },
        {
          deliveryStatus: "FAILED",
          OR: [{ nextRetryAt: null }, { nextRetryAt: { lte: now } }],
        },
      ],
      notification: {
        user: {
          isActive: true,
          OR: [{ employee: null }, { employee: { isActive: true } }],
        },
      },
    },
    orderBy: [{ nextRetryAt: "asc" }, { lastAttemptAt: "asc" }],
    take: limit,
    select: { id: true, attemptCount: true, maxAttempts: true },
  });

  const eligibleIds = dueRows
    .filter((r) => r.attemptCount < r.maxAttempts)
    .map((r) => r.id);

  return processEmailDeliveriesByIds(db, eligibleIds);
}

/**
 * Admin-triggered controlled retry for a single email delivery record (`system:manage`).
 * Caps total maxAttempts at 5 to prevent infinite retry loops.
 */
export async function retryEmailDelivery(
  db: PrismaClient,
  ctx: ServiceContext,
  rawDeliveryId: string,
): Promise<EmailProcessingSummary> {
  const deliveryId = parseOrThrow(idSchema, rawDeliveryId);
  await enforceServicePermission(db, ctx, PERMISSION_CODES.SYSTEM_MANAGE, {
    entityType: "NOTIFICATION_DELIVERY",
    entityId: deliveryId,
    operation: "retry_email_delivery",
  });

  await runInTransaction(db, async (tx) => {
    const delivery = await tx.notificationDelivery.findFirst({
      where: { id: deliveryId, channel: "EMAIL" },
      select: {
        id: true,
        deliveryStatus: true,
        attemptCount: true,
        maxAttempts: true,
        notificationId: true,
      },
    });
    if (!delivery) {
      throw new NotFoundError("Email notification delivery record not found.");
    }
    if (delivery.deliveryStatus === "SENT") {
      throw new ConflictError("This email notification has already been sent.");
    }

    let nextMax = delivery.maxAttempts;
    if (delivery.attemptCount >= delivery.maxAttempts) {
      if (delivery.maxAttempts >= 5) {
        throw new ConflictError("Maximum controlled retry ceiling (5 attempts) reached.");
      }
      nextMax = delivery.maxAttempts + 1;
    }

    await tx.notificationDelivery.update({
      where: { id: deliveryId },
      data: {
        deliveryStatus: "PENDING",
        maxAttempts: nextMax,
        nextRetryAt: new Date(),
      },
    });

    await writeSecurityAuditLog(tx, {
      actorId: ctx.actor.userId,
      entityType: "NOTIFICATION_DELIVERY",
      entityId: deliveryId,
      action: "NOTIFICATION_DELIVERY_RETRIED",
      ipAddress: ctx.ipAddress,
      oldValues: {
        deliveryStatus: delivery.deliveryStatus,
        attemptCount: delivery.attemptCount,
        maxAttempts: delivery.maxAttempts,
      },
      newValues: {
        deliveryStatus: "PENDING",
        maxAttempts: nextMax,
      },
    });
  });

  return processEmailDeliveriesByIds(db, [deliveryId]);
}

/**
 * Scans active non-completed tasks whose deadline falls within `hoursAhead` (default 48h)
 * and emits idempotent `TASK_DEADLINE_APPROACHING` notifications to assigned Developers and PM.
 */
export async function scanUpcomingTaskDeadlines(
  db: PrismaClient,
  options: { hoursAhead?: number } = {},
): Promise<{ tasksChecked: number; notificationsCreated: number; emailQueued: number }> {
  const hoursAhead = Math.min(168, Math.max(1, options.hoursAhead ?? 48));
  const now = new Date();
  const cutoff = new Date(now.getTime() + hoursAhead * 3_600_000);

  const tasks = await db.task.findMany({
    where: {
      deadline: { gte: now, lte: cutoff },
      status: { code: { not: "APPROVED_COMPLETED" } },
      project: { status: { notIn: ["DELIVERED", "CANCELLED"] } },
    },
    select: {
      id: true,
      taskCode: true,
      title: true,
      deadline: true,
      projectId: true,
      project: {
        select: {
          projectCode: true,
          assignments: {
            where: {
              endedAt: null,
              assignmentRole: "PROJECT_MANAGER",
              employee: { isActive: true, user: { isActive: true } },
            },
            select: { employee: { select: { userId: true } } },
          },
        },
      },
      assignments: {
        where: { employee: { isActive: true, user: { isActive: true } } },
        select: { employee: { select: { userId: true } } },
      },
    },
  });

  if (tasks.length === 0) {
    return { tasksChecked: 0, notificationsCreated: 0, emailQueued: 0 };
  }

  const events: NotificationDispatchEvent[] = [];
  for (const task of tasks) {
    const deadlineDate = task.deadline.toISOString().slice(0, 10);
    const recipients = [
      ...task.assignments.map((a) => a.employee.userId),
      ...task.project.assignments.map((p) => p.employee.userId),
    ];
    if (recipients.length === 0) continue;

    events.push({
      recipientUserIds: recipients,
      excludeActor: false,
      projectId: task.projectId,
      eventType: "TASK_DEADLINE_APPROACHING",
      title: `Deadline Approaching: ${task.taskCode}`,
      message: `Task ${task.taskCode} (${task.title}) on ${task.project.projectCode} is due on ${deadlineDate}.`,
      entityType: "TASK",
      entityId: task.id,
      actionUrl: `/tasks/${task.id}`,
      dedupeKey: `due-${deadlineDate}`,
    });
  }

  const emitted = await runInTransaction(db, (tx) => emitNotificationEvents(tx, events));
  await dispatchQueuedEmailsSafely(db, emitted.emailDeliveryIds);

  return {
    tasksChecked: tasks.length,
    notificationsCreated: emitted.notificationIds.length,
    emailQueued: emitted.emailDeliveryIds.length,
  };
}
