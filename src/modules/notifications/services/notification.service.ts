import "server-only";
import type { PrismaClient } from "@/generated/prisma/client";
import { parseOrThrow } from "@/lib/validations";
import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  maybeScanHighPriorityReminders,
  maybeScanTimelineReminders,
  processPendingEmailDeliveries,
  retryEmailDelivery,
  scanTimelineDeadlineReminders,
  type NotificationPreferenceFlags,
} from "@/modules/notifications/services/notification-dispatcher.service";
import {
  deliveryListQuerySchema,
  notificationListQuerySchema,
  retryDeliverySchema,
  updateNotificationPreferenceSchema,
  type DeliveryListQueryInput,
  type NotificationListQueryInput,
  type RetryDeliveryInput,
  type UpdateNotificationPreferenceInput,
} from "@/modules/notifications/validators/notification.validators";
import { writeSecurityAuditLog } from "@/server/auth";
import {
  findPaginatedEmailDeliveries,
  findPaginatedUserNotifications,
  getUserNotificationPreference,
  getUserNotificationSummary,
  upsertUserNotificationPreference,
  type DbClientLike,
  type PaginatedResult,
} from "@/server/repositories";
import { PERMISSION_CODES } from "@/server/security";
import {
  enforceServicePermission,
  runInTransaction,
  type ServiceContext,
} from "@/server/services/base-service";

export interface NotificationItemDto {
  id: string;
  projectId: string | null;
  eventType: string;
  title: string;
  message: string;
  entityType: string;
  entityId: string;
  actionUrl: string | null;
  isRead: boolean;
  readAt: string | null;
  createdAt: string;
  emailStatus: "PENDING" | "SENT" | "FAILED" | "SKIPPED" | null;
}

export interface NotificationFeedResult {
  items: NotificationItemDto[];
  unreadCount: number;
  categories: string[];
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
}

export interface NotificationPreferenceDto extends NotificationPreferenceFlags {
  updatedAt: string | null;
}

export interface EmailDeliveryDto {
  id: string;
  notificationId: string;
  eventType: string;
  title: string;
  recipientName: string;
  recipientEmail: string | null;
  subject: string | null;
  deliveryStatus: "PENDING" | "SENT" | "FAILED" | "SKIPPED";
  attemptCount: number;
  maxAttempts: number;
  lastAttemptAt: string | null;
  nextRetryAt: string | null;
  sentAt: string | null;
  providerMessageId: string | null;
  failureReason: string | null;
  updatedAt: string;
}

export async function listMyNotifications(
  db: DbClientLike,
  ctx: ServiceContext,
  rawQuery: Partial<NotificationListQueryInput> = {},
): Promise<NotificationFeedResult> {
  const query = parseOrThrow(notificationListQuerySchema, rawQuery);
  const { feed, unreadCount, categories } = await findPaginatedUserNotifications(
    db,
    ctx.actor.userId,
    {
      unreadOnly: query.unreadOnly,
      eventType: query.eventType,
      page: query.page,
      pageSize: query.pageSize,
    },
  );

  return {
    items: feed.items.map((r) => {
      const emailDelivery = r.deliveries.find((d) => d.channel === "EMAIL");
      return {
        id: r.id,
        projectId: r.projectId,
        eventType: r.eventType,
        title: r.title,
        message: r.message,
        entityType: r.entityType,
        entityId: r.entityId,
        actionUrl: r.actionUrl,
        isRead: Boolean(r.readAt),
        readAt: r.readAt ? r.readAt.toISOString() : null,
        createdAt: r.createdAt.toISOString(),
        emailStatus: emailDelivery?.deliveryStatus ?? null,
      };
    }),
    unreadCount,
    categories,
    pagination: feed.pagination,
  };
}

export async function getMyNotificationSummary(
  db: DbClientLike,
  ctx: ServiceContext,
) {
  await Promise.all([maybeScanHighPriorityReminders(db), maybeScanTimelineReminders(db)]);
  return getUserNotificationSummary(db, ctx.actor.userId);
}

export async function markMyNotificationsRead(
  db: PrismaClient | DbClientLike,
  ctx: ServiceContext,
  notificationIds?: string[],
): Promise<{ updatedCount: number }> {
  const now = new Date();
  const res = await db.notification.updateMany({
    where: {
      userId: ctx.actor.userId,
      readAt: null,
      ...(notificationIds && notificationIds.length > 0
        ? { id: { in: notificationIds } }
        : {}),
    },
    data: { readAt: now },
  });
  return { updatedCount: res.count };
}

export async function getMyNotificationPreferences(
  db: DbClientLike,
  ctx: ServiceContext,
): Promise<NotificationPreferenceDto> {
  const pref = await getUserNotificationPreference(db, ctx.actor.userId);
  if (!pref) {
    return {
      ...DEFAULT_NOTIFICATION_PREFERENCES,
      updatedAt: null,
    };
  }
  return {
    inAppEnabled: pref.inAppEnabled,
    emailEnabled: pref.emailEnabled,
    assignmentsEnabled: pref.assignmentsEnabled,
    tasksDeliverablesEnabled: pref.tasksDeliverablesEnabled,
    handoversEnabled: pref.handoversEnabled,
    updatedAt: pref.updatedAt.toISOString(),
  };
}

export async function updateMyNotificationPreferences(
  db: PrismaClient,
  ctx: ServiceContext,
  rawInput: UpdateNotificationPreferenceInput,
): Promise<NotificationPreferenceDto> {
  const input = parseOrThrow(updateNotificationPreferenceSchema, rawInput);
  const previous = await getUserNotificationPreference(db, ctx.actor.userId);

  const saved = await runInTransaction(db, async (tx) => {
    const upserted = await upsertUserNotificationPreference(tx, ctx.actor.userId, input);

    await writeSecurityAuditLog(tx, {
      actorId: ctx.actor.userId,
      entityType: "NOTIFICATION_PREFERENCE",
      entityId: upserted.id,
      action: "NOTIFICATION_PREFERENCES_UPDATED",
      ipAddress: ctx.ipAddress,
      oldValues: previous
        ? {
            inAppEnabled: previous.inAppEnabled,
            emailEnabled: previous.emailEnabled,
            assignmentsEnabled: previous.assignmentsEnabled,
            tasksDeliverablesEnabled: previous.tasksDeliverablesEnabled,
            handoversEnabled: previous.handoversEnabled,
          }
        : undefined,
      newValues: input,
    });

    return upserted;
  });

  return {
    inAppEnabled: saved.inAppEnabled,
    emailEnabled: saved.emailEnabled,
    assignmentsEnabled: saved.assignmentsEnabled,
    tasksDeliverablesEnabled: saved.tasksDeliverablesEnabled,
    handoversEnabled: saved.handoversEnabled,
    updatedAt: saved.updatedAt.toISOString(),
  };
}

export async function listEmailDeliveries(
  db: DbClientLike,
  ctx: ServiceContext,
  rawQuery: Partial<DeliveryListQueryInput> = {},
): Promise<
  PaginatedResult<EmailDeliveryDto> & {
    counts: Record<"PENDING" | "SENT" | "FAILED" | "SKIPPED", number>;
  }
> {
  await enforceServicePermission(db, ctx, PERMISSION_CODES.SYSTEM_MANAGE, {
    entityType: "NOTIFICATION_DELIVERY",
    operation: "list_email_deliveries",
  });

  const query = parseOrThrow(deliveryListQuerySchema, rawQuery);
  const res = await findPaginatedEmailDeliveries(db, {
    status: query.status,
    page: query.page,
    pageSize: query.pageSize,
  });

  return {
    items: res.items.map((d) => ({
      id: d.id,
      notificationId: d.notificationId,
      eventType: d.notification?.eventType ?? "SYSTEM_EVENT",
      title: d.notification?.title ?? d.subject,
      recipientName: d.notification?.user?.name ?? d.recipientEmail,
      recipientEmail: d.recipientEmail,
      subject: d.subject,
      deliveryStatus: d.deliveryStatus,
      attemptCount: d.attemptCount,
      maxAttempts: d.maxAttempts,
      lastAttemptAt: d.lastAttemptAt ? d.lastAttemptAt.toISOString() : null,
      nextRetryAt: d.nextRetryAt ? d.nextRetryAt.toISOString() : null,
      sentAt: d.sentAt ? d.sentAt.toISOString() : null,
      providerMessageId: d.providerMessageId,
      failureReason: d.failureReason,
      updatedAt: d.updatedAt.toISOString(),
    })),
    pagination: res.pagination,
    counts: res.counts,
  };
}

export async function triggerAdminDeliveryAction(
  db: PrismaClient,
  ctx: ServiceContext,
  rawInput: RetryDeliveryInput,
) {
  await enforceServicePermission(db, ctx, PERMISSION_CODES.SYSTEM_MANAGE, {
    entityType: "NOTIFICATION_DELIVERY",
    operation: "trigger_delivery_action",
  });

  const input = parseOrThrow(retryDeliverySchema, rawInput);
  if (input.deliveryId) {
    return {
      mode: "SINGLE_RETRY" as const,
      summary: await retryEmailDelivery(db, ctx, input.deliveryId),
    };
  }
  if (input.scanDeadlines) {
    const scanResult = await scanTimelineDeadlineReminders(db);
    return {
      mode: "SCAN_DEADLINES" as const,
      scanResult,
    };
  }
  return {
    mode: "PROCESS_PENDING" as const,
    summary: await processPendingEmailDeliveries(db),
  };
}
