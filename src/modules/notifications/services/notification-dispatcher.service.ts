import "server-only";
import type { NotificationDeliveryStatus, PrismaClient } from "@/generated/prisma/client";
import { resolveCanonicalAppOrigin } from "@/lib/env.server";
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

export function tryResolveAppOrigin(): string | null {
  return resolveCanonicalAppOrigin();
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

function utcStartOfDay(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

async function buildTaskTimelineEvents(
  db: PrismaClient,
  params: {
    todayStartUtc: Date;
    cutoff: Date;
    includeApproaching: boolean;
    includeOverdue: boolean;
    projectId?: string;
  },
): Promise<{ tasksChecked: number; events: NotificationDispatchEvent[] }> {
  const deadlineFilter =
    params.includeApproaching && params.includeOverdue
      ? { lte: params.cutoff }
      : params.includeApproaching
        ? { gte: params.todayStartUtc, lte: params.cutoff }
        : { lt: params.todayStartUtc };

  const tasks = await db.task.findMany({
    where: {
      deadline: deadlineFilter,
      ...(params.projectId ? { projectId: params.projectId } : {}),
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
              assignmentRole: {
                in: [
                  "PROJECT_MANAGER",
                  "PRIMARY_DEVELOPER",
                  "SECONDARY_DEVELOPER",
                  "ADDITIONAL_DEVELOPER",
                ],
              },
              employee: { isActive: true, user: { isActive: true } },
            },
            select: {
              assignmentRole: true,
              employee: { select: { userId: true } },
            },
          },
        },
      },
      assignments: {
        where: { endedAt: null, employee: { isActive: true, user: { isActive: true } } },
        select: { employee: { select: { userId: true } } },
      },
    },
  });

  const events: NotificationDispatchEvent[] = [];
  for (const task of tasks) {
    const deadlineDate = task.deadline.toISOString().slice(0, 10);
    const taskDevs = task.assignments.map((a) => a.employee.userId);
    const projectDevs = task.project.assignments
      .filter((a) => a.assignmentRole !== "PROJECT_MANAGER")
      .map((a) => a.employee.userId);
    const projectManagers = task.project.assignments
      .filter((a) => a.assignmentRole === "PROJECT_MANAGER")
      .map((a) => a.employee.userId);

    const devRecipients = taskDevs.length > 0 ? taskDevs : projectDevs;
    const recipients = Array.from(new Set([...devRecipients, ...projectManagers]));
    if (recipients.length === 0) continue;

    const daysOverdue = Math.floor(
      (params.todayStartUtc.getTime() - task.deadline.getTime()) / 86_400_000,
    );

    if (daysOverdue >= 1 && params.includeOverdue) {
      const dayLabel = daysOverdue === 1 ? "1 day overdue" : `${daysOverdue} days overdue`;
      events.push({
        recipientUserIds: recipients,
        excludeActor: false,
        projectId: task.projectId,
        eventType: "TASK_OVERDUE",
        title: `Task Overdue (${dayLabel}): ${task.taskCode}`,
        message: `${dayLabel}: Task ${task.taskCode} (${task.title}) on ${task.project.projectCode} passed its deadline (${deadlineDate}). Kindly update progress or complete it ASAP.`,
        emailSummary: `${dayLabel}: Task ${task.taskCode} (${task.title}) on project ${task.project.projectCode} passed its due date ${deadlineDate} and is still not completed.`,
        entityType: "TASK",
        entityId: task.id,
        actionUrl: `/tasks/${task.id}`,
        dedupeKey: `overdue-${deadlineDate}-d${daysOverdue}`,
      });
    } else if (daysOverdue < 1 && params.includeApproaching) {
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
  }

  return { tasksChecked: tasks.length, events };
}

async function buildMilestoneTimelineEvents(
  db: PrismaClient,
  params: {
    todayStartUtc: Date;
    cutoff: Date;
    projectId?: string;
  },
): Promise<{ milestonesChecked: number; events: NotificationDispatchEvent[] }> {
  const milestones = await db.milestone.findMany({
    where: {
      deadline: { lte: params.cutoff },
      ...(params.projectId ? { projectId: params.projectId } : {}),
      status: { in: ["PLANNED", "IN_PROGRESS", "DELAYED"] },
      project: { status: { notIn: ["DELIVERED", "CANCELLED"] } },
    },
    select: {
      id: true,
      title: true,
      deadline: true,
      projectId: true,
      project: {
        select: {
          projectCode: true,
          title: true,
          assignments: {
            where: {
              endedAt: null,
              assignmentRole: {
                in: [
                  "PROJECT_MANAGER",
                  "PRIMARY_DEVELOPER",
                  "SECONDARY_DEVELOPER",
                  "ADDITIONAL_DEVELOPER",
                ],
              },
              employee: { isActive: true, user: { isActive: true } },
            },
            select: {
              employee: { select: { userId: true } },
            },
          },
        },
      },
      tasks: {
        where: {
          status: { code: { not: "APPROVED_COMPLETED" } },
        },
        select: {
          assignments: {
            where: { endedAt: null, employee: { isActive: true, user: { isActive: true } } },
            select: { employee: { select: { userId: true } } },
          },
        },
      },
    },
  });

  const events: NotificationDispatchEvent[] = [];
  for (const ms of milestones) {
    const deadlineDate = ms.deadline.toISOString().slice(0, 10);
    const recipients = Array.from(
      new Set([
        ...ms.project.assignments.map((a) => a.employee.userId),
        ...ms.tasks.flatMap((t) => t.assignments.map((a) => a.employee.userId)),
      ]),
    );
    if (recipients.length === 0) continue;

    const daysOverdue = Math.floor(
      (params.todayStartUtc.getTime() - ms.deadline.getTime()) / 86_400_000,
    );

    if (daysOverdue >= 1) {
      const dayLabel = daysOverdue === 1 ? "1 day overdue" : `${daysOverdue} days overdue`;
      events.push({
        recipientUserIds: recipients,
        excludeActor: false,
        projectId: ms.projectId,
        eventType: "MILESTONE_OVERDUE",
        title: `Milestone Overdue (${dayLabel}): ${ms.title}`,
        message: `${dayLabel}: Milestone "${ms.title}" on ${ms.project.projectCode} (${ms.project.title}) passed its timeline (${deadlineDate}). Kindly review tasks and resolve delays ASAP.`,
        emailSummary: `${dayLabel}: Milestone "${ms.title}" on project ${ms.project.projectCode} passed its target deadline ${deadlineDate} without completion.`,
        entityType: "MILESTONE",
        entityId: ms.id,
        actionUrl: `/milestones/${ms.id}`,
        dedupeKey: `ms-overdue-${deadlineDate}-d${daysOverdue}`,
      });
    } else {
      events.push({
        recipientUserIds: recipients,
        excludeActor: false,
        projectId: ms.projectId,
        eventType: "MILESTONE_DEADLINE_APPROACHING",
        title: `Milestone Deadline Approaching: ${ms.title}`,
        message: `Milestone "${ms.title}" on ${ms.project.projectCode} (${ms.project.title}) is due on ${deadlineDate}.`,
        entityType: "MILESTONE",
        entityId: ms.id,
        actionUrl: `/milestones/${ms.id}`,
        dedupeKey: `ms-due-${deadlineDate}`,
      });
    }
  }

  return { milestonesChecked: milestones.length, events };
}

/**
 * Scans active non-completed tasks whose deadline falls within `hoursAhead` (default 48h)
 * and emits idempotent `TASK_DEADLINE_APPROACHING` notifications to assigned Developers and PM.
 */
export async function scanUpcomingTaskDeadlines(
  db: PrismaClient,
  options: { hoursAhead?: number; now?: Date; projectId?: string } = {},
): Promise<{ tasksChecked: number; notificationsCreated: number; emailQueued: number }> {
  const hoursAhead = Math.min(168, Math.max(1, options.hoursAhead ?? 48));
  const now = options.now ?? new Date();
  const todayStartUtc = utcStartOfDay(now);
  const cutoff = new Date(now.getTime() + hoursAhead * 3_600_000);

  const { tasksChecked, events } = await buildTaskTimelineEvents(db, {
    todayStartUtc,
    cutoff,
    includeApproaching: true,
    includeOverdue: false,
    projectId: options.projectId,
  });

  if (events.length === 0) {
    return { tasksChecked, notificationsCreated: 0, emailQueued: 0 };
  }

  const emitted = await runInTransaction(db, (tx) => emitNotificationEvents(tx, events));
  await dispatchQueuedEmailsSafely(db, emitted.emailDeliveryIds);

  return {
    tasksChecked,
    notificationsCreated: emitted.notificationIds.length,
    emailQueued: emitted.emailDeliveryIds.length,
  };
}

/**
 * Scans active tasks and milestones for approaching deadlines (within `hoursAhead`, default 48h)
 * AND crossed/overdue timelines (`daysOverdue >= 1`), notifying assigned Developers and PM daily
 * with deterministic per-day idempotency keys.
 */
export async function scanTimelineDeadlineReminders(
  db: PrismaClient,
  options: { hoursAhead?: number; now?: Date; projectId?: string } = {},
): Promise<{
  tasksChecked: number;
  milestonesChecked: number;
  notificationsCreated: number;
  emailQueued: number;
}> {
  const hoursAhead = Math.min(168, Math.max(1, options.hoursAhead ?? 48));
  const now = options.now ?? new Date();
  const todayStartUtc = utcStartOfDay(now);
  const cutoff = new Date(now.getTime() + hoursAhead * 3_600_000);

  const [taskRes, milestoneRes] = await Promise.all([
    buildTaskTimelineEvents(db, {
      todayStartUtc,
      cutoff,
      includeApproaching: true,
      includeOverdue: true,
      projectId: options.projectId,
    }),
    buildMilestoneTimelineEvents(db, {
      todayStartUtc,
      cutoff,
      projectId: options.projectId,
    }),
  ]);

  const events = [...taskRes.events, ...milestoneRes.events];
  if (events.length === 0) {
    return {
      tasksChecked: taskRes.tasksChecked,
      milestonesChecked: milestoneRes.milestonesChecked,
      notificationsCreated: 0,
      emailQueued: 0,
    };
  }

  const emitted = await runInTransaction(db, (tx) => emitNotificationEvents(tx, events));
  await dispatchQueuedEmailsSafely(db, emitted.emailDeliveryIds);

  return {
    tasksChecked: taskRes.tasksChecked,
    milestonesChecked: milestoneRes.milestonesChecked,
    notificationsCreated: emitted.notificationIds.length,
    emailQueued: emitted.emailDeliveryIds.length,
  };
}

const HIGH_PRIORITY_SCAN_COOLDOWN_MS = 60_000;
const globalForHighPriorityScan = globalThis as unknown as {
  lastHighPriorityReminderScanAt?: number;
  highPriorityReminderScanInFlight?: Promise<void>;
};

/**
 * Scans active unresolved High Priority project cases and sends daily reminder notifications
 * (`1 day pass`, `2 days pass`, ...) to active assigned Developers until resolved.
 */
export async function scanHighPriorityEscalationReminders(
  db: PrismaClient,
  options: { now?: Date; projectId?: string } = {},
): Promise<{ casesChecked: number; notificationsCreated: number; emailQueued: number }> {
  const now = options.now ?? new Date();

  const activeCases = await db.projectHighPriorityCase.findMany({
    where: {
      status: "ACTIVE",
      ...(options.projectId ? { projectId: options.projectId } : {}),
      project: { status: { notIn: ["DELIVERED", "CANCELLED"] } },
    },
    select: {
      id: true,
      projectId: true,
      escalatedAt: true,
      lastReminderDaySent: true,
      reason: true,
      project: {
        select: {
          projectCode: true,
          title: true,
          assignments: {
            where: {
              endedAt: null,
              assignmentRole: {
                in: ["PRIMARY_DEVELOPER", "SECONDARY_DEVELOPER", "ADDITIONAL_DEVELOPER"],
              },
              employee: { isActive: true, user: { isActive: true } },
            },
            select: {
              employee: { select: { userId: true } },
            },
          },
        },
      },
    },
  });

  if (activeCases.length === 0) {
    return { casesChecked: 0, notificationsCreated: 0, emailQueued: 0 };
  }

  const dueReminders: Array<{
    escalationId: string;
    daysElapsed: number;
    event: NotificationDispatchEvent;
  }> = [];

  for (const hp of activeCases) {
    const daysElapsed = Math.floor((now.getTime() - hp.escalatedAt.getTime()) / 86_400_000);
    if (daysElapsed < 1 || daysElapsed <= hp.lastReminderDaySent) {
      continue;
    }

    const devUserIds = Array.from(new Set(hp.project.assignments.map((a) => a.employee.userId)));
    if (devUserIds.length === 0) {
      continue;
    }

    const dayLabel = daysElapsed === 1 ? "1 day pass" : `${daysElapsed} days pass`;
    dueReminders.push({
      escalationId: hp.id,
      daysElapsed,
      event: {
        recipientUserIds: devUserIds,
        excludeActor: false,
        projectId: hp.projectId,
        eventType: "HIGH_PRIORITY_REMINDER",
        title: `${dayLabel}: ${hp.project.title} High Priority`,
        message: `${dayLabel}: ${hp.project.title} (${hp.project.projectCode}) high priority is not resolved yet. Kindly solve this issue ASAP.`,
        emailSummary: `${dayLabel}: ${hp.project.title} (${hp.project.projectCode}) high priority escalation is still unresolved (Reason: ${hp.reason}). Kindly solve this issue ASAP.`,
        entityType: "PROJECT_HIGH_PRIORITY_CASE",
        entityId: hp.id,
        actionUrl: `/projects/${hp.projectId}`,
        dedupeKey: `hp-${hp.id}-day-${daysElapsed}`,
      },
    });
  }

  if (dueReminders.length === 0) {
    return { casesChecked: activeCases.length, notificationsCreated: 0, emailQueued: 0 };
  }

  const emitted = await runInTransaction(db, async (tx) => {
    const res = await emitNotificationEvents(
      tx,
      dueReminders.map((r) => r.event),
    );
    for (const r of dueReminders) {
      await tx.projectHighPriorityCase.updateMany({
        where: {
          id: r.escalationId,
          status: "ACTIVE",
          lastReminderDaySent: { lt: r.daysElapsed },
        },
        data: {
          lastReminderDaySent: r.daysElapsed,
          lastReminderSentAt: now,
        },
      });
    }
    return res;
  });

  await dispatchQueuedEmailsSafely(db, emitted.emailDeliveryIds);

  return {
    casesChecked: activeCases.length,
    notificationsCreated: emitted.notificationIds.length,
    emailQueued: emitted.emailDeliveryIds.length,
  };
}

/**
 * Throttled runtime scan hook (60s cooldown) so daily High Priority reminders fire automatically
 * during normal application traffic even when an external cron scheduler is not active.
 */
const TIMELINE_SCAN_COOLDOWN_MS = 60_000;
const globalForTimelineScan = globalThis as unknown as {
  lastTimelineReminderScanAt?: number;
  timelineReminderScanInFlight?: Promise<void>;
};

export async function maybeScanHighPriorityReminders(db: DbClientLike): Promise<void> {
  if (process.env.NODE_ENV === "test") {
    return;
  }
  if (!("$transaction" in db) || typeof db.$transaction !== "function") {
    return;
  }
  const nowMs = Date.now();
  if (
    globalForHighPriorityScan.lastHighPriorityReminderScanAt &&
    nowMs - globalForHighPriorityScan.lastHighPriorityReminderScanAt < HIGH_PRIORITY_SCAN_COOLDOWN_MS
  ) {
    return;
  }
  if (globalForHighPriorityScan.highPriorityReminderScanInFlight) {
    return;
  }

  globalForHighPriorityScan.lastHighPriorityReminderScanAt = nowMs;
  globalForHighPriorityScan.highPriorityReminderScanInFlight = scanHighPriorityEscalationReminders(
    db as PrismaClient,
  )
    .then(() => undefined)
    .catch((error) => {
      console.error("[notifications] Auto High Priority reminder scan error:", error);
    })
    .finally(() => {
      globalForHighPriorityScan.highPriorityReminderScanInFlight = undefined;
    });

  await globalForHighPriorityScan.highPriorityReminderScanInFlight;
}

/**
 * Throttled runtime scan hook (60s cooldown) so Task & Milestone approaching and overdue
 * alerts notify Developers and Project Managers automatically during normal traffic.
 */
export async function maybeScanTimelineReminders(db: DbClientLike): Promise<void> {
  if (process.env.NODE_ENV === "test") {
    return;
  }
  if (!("$transaction" in db) || typeof db.$transaction !== "function") {
    return;
  }
  const nowMs = Date.now();
  if (
    globalForTimelineScan.lastTimelineReminderScanAt &&
    nowMs - globalForTimelineScan.lastTimelineReminderScanAt < TIMELINE_SCAN_COOLDOWN_MS
  ) {
    return;
  }
  if (globalForTimelineScan.timelineReminderScanInFlight) {
    return;
  }

  globalForTimelineScan.lastTimelineReminderScanAt = nowMs;
  globalForTimelineScan.timelineReminderScanInFlight = scanTimelineDeadlineReminders(
    db as PrismaClient,
  )
    .then(() => undefined)
    .catch((error) => {
      console.error("[notifications] Auto Timeline reminder scan error:", error);
    })
    .finally(() => {
      globalForTimelineScan.timelineReminderScanInFlight = undefined;
    });

  await globalForTimelineScan.timelineReminderScanInFlight;
}
