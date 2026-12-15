import "server-only";
import type {
  NotificationDeliveryStatus,
  Prisma,
} from "@/generated/prisma/client";
import { sanitizeNotificationActionUrl } from "@/modules/notifications/constants/notification-events";
import {
  buildPaginationMeta,
  normalizePagination,
  type DbClientLike,
  type PaginatedResult,
} from "@/server/repositories/base-repository";

export interface CreateInAppNotificationInput {
  userId: string;
  projectId?: string | null;
  eventType: string;
  title: string;
  message: string;
  entityType: string;
  entityId: string;
  actionUrl?: string | null;
  idempotencyKey?: string | null;
  emailDelivery?: {
    recipientEmail: string;
    subject: string;
    payloadText: string;
    maxAttempts?: number;
  } | null;
}

export interface NotificationFeedFilters {
  unreadOnly?: boolean;
  eventType?: string;
  page?: number;
  pageSize?: number;
}

export const NOTIFICATION_ITEM_SELECT = {
  id: true,
  projectId: true,
  eventType: true,
  title: true,
  message: true,
  entityType: true,
  entityId: true,
  actionUrl: true,
  readAt: true,
  createdAt: true,
  deliveries: {
    select: {
      channel: true,
      deliveryStatus: true,
      sentAt: true,
    },
  },
} satisfies Prisma.NotificationSelect;

export type NotificationFeedRecord = Prisma.NotificationGetPayload<{
  select: typeof NOTIFICATION_ITEM_SELECT;
}>;

/**
 * Creates a persisted in-app `notifications` record plus its `notification_deliveries` (`IN_APP`) entry
 * and optional queued `EMAIL` outbox delivery record.
 * When `idempotencyKey` is provided and already exists, returns the existing notification without duplicating.
 */
export async function createInAppNotification(
  db: DbClientLike,
  input: CreateInAppNotificationInput,
): Promise<{
  id: string;
  userId: string;
  eventType: string;
  emailDeliveryId: string | null;
  deduplicated: boolean;
}> {
  const safeUrl = sanitizeNotificationActionUrl(input.actionUrl);

  if (input.idempotencyKey) {
    const existing = await db.notification.findUnique({
      where: { idempotencyKey: input.idempotencyKey },
      select: {
        id: true,
        userId: true,
        eventType: true,
        deliveries: {
          where: { channel: "EMAIL" },
          select: { id: true, deliveryStatus: true },
        },
      },
    });
    if (existing) {
      return {
        id: existing.id,
        userId: existing.userId,
        eventType: existing.eventType,
        emailDeliveryId: null,
        deduplicated: true,
      };
    }
  }

  const deliveriesData: Prisma.NotificationDeliveryCreateWithoutNotificationInput[] = [
    {
      channel: "IN_APP",
      deliveryStatus: "SENT",
      sentAt: new Date(),
      attemptCount: 1,
      maxAttempts: 1,
      lastAttemptAt: new Date(),
    },
  ];

  if (input.emailDelivery) {
    deliveriesData.push({
      channel: "EMAIL",
      deliveryStatus: "PENDING",
      recipientEmail: input.emailDelivery.recipientEmail.slice(0, 255),
      subject: input.emailDelivery.subject.slice(0, 255),
      payloadText: input.emailDelivery.payloadText,
      attemptCount: 0,
      maxAttempts: input.emailDelivery.maxAttempts ?? 3,
      nextRetryAt: new Date(),
    });
  }

  const created = await db.notification.create({
    data: {
      userId: input.userId,
      projectId: input.projectId ?? null,
      eventType: input.eventType.slice(0, 80),
      title: input.title.slice(0, 255),
      message: input.message,
      entityType: input.entityType.slice(0, 80),
      entityId: input.entityId,
      actionUrl: safeUrl,
      idempotencyKey: input.idempotencyKey ?? null,
      deliveries: {
        create: deliveriesData,
      },
    },
    select: {
      id: true,
      userId: true,
      eventType: true,
      deliveries: {
        where: { channel: "EMAIL" },
        select: { id: true },
      },
    },
  });

  return {
    id: created.id,
    userId: created.userId,
    eventType: created.eventType,
    emailDeliveryId: created.deliveries[0]?.id ?? null,
    deduplicated: false,
  };
}

export async function findPaginatedUserNotifications(
  db: DbClientLike,
  userId: string,
  filters: NotificationFeedFilters = {},
): Promise<{
  feed: PaginatedResult<NotificationFeedRecord>;
  unreadCount: number;
  categories: string[];
}> {
  const { page, pageSize, skip, take } = normalizePagination({
    page: filters.page,
    pageSize: filters.pageSize,
  });

  const where: Prisma.NotificationWhereInput = {
    userId,
    ...(filters.unreadOnly ? { readAt: null } : {}),
    ...(filters.eventType ? { eventType: filters.eventType } : {}),
  };

  const [total, items, unreadCount, distinctCategories] = await Promise.all([
    db.notification.count({ where }),
    db.notification.findMany({
      where,
      orderBy: [{ createdAt: "desc" }],
      skip,
      take,
      select: NOTIFICATION_ITEM_SELECT,
    }),
    db.notification.count({
      where: { userId, readAt: null },
    }),
    db.notification.findMany({
      where: { userId },
      distinct: ["eventType"],
      select: { eventType: true },
      orderBy: { eventType: "asc" },
    }),
  ]);

  return {
    feed: {
      items,
      pagination: buildPaginationMeta(total, page, pageSize),
    },
    unreadCount,
    categories: distinctCategories.map((c) => c.eventType),
  };
}

export async function getUserNotificationSummary(
  db: DbClientLike,
  userId: string,
): Promise<{
  unreadCount: number;
  latestNotificationId: string | null;
  latestCreatedAt: string | null;
}> {
  const [unreadCount, latest] = await Promise.all([
    db.notification.count({
      where: { userId, readAt: null },
    }),
    db.notification.findFirst({
      where: { userId },
      orderBy: [{ createdAt: "desc" }],
      select: { id: true, createdAt: true },
    }),
  ]);

  return {
    unreadCount,
    latestNotificationId: latest?.id ?? null,
    latestCreatedAt: latest ? latest.createdAt.toISOString() : null,
  };
}

export async function getUserNotificationPreference(
  db: DbClientLike,
  userId: string,
) {
  return db.notificationPreference.findUnique({
    where: { userId },
    select: {
      id: true,
      userId: true,
      inAppEnabled: true,
      emailEnabled: true,
      assignmentsEnabled: true,
      tasksDeliverablesEnabled: true,
      handoversEnabled: true,
      updatedAt: true,
    },
  });
}

export async function upsertUserNotificationPreference(
  db: DbClientLike,
  userId: string,
  data: {
    inAppEnabled: boolean;
    emailEnabled: boolean;
    assignmentsEnabled: boolean;
    tasksDeliverablesEnabled: boolean;
    handoversEnabled: boolean;
  },
) {
  return db.notificationPreference.upsert({
    where: { userId },
    create: {
      userId,
      ...data,
    },
    update: data,
    select: {
      id: true,
      userId: true,
      inAppEnabled: true,
      emailEnabled: true,
      assignmentsEnabled: true,
      tasksDeliverablesEnabled: true,
      handoversEnabled: true,
      updatedAt: true,
    },
  });
}

export const EMAIL_DELIVERY_SELECT = {
  id: true,
  notificationId: true,
  channel: true,
  deliveryStatus: true,
  recipientEmail: true,
  subject: true,
  attemptCount: true,
  maxAttempts: true,
  lastAttemptAt: true,
  nextRetryAt: true,
  sentAt: true,
  providerMessageId: true,
  failureReason: true,
  updatedAt: true,
  notification: {
    select: {
      id: true,
      eventType: true,
      title: true,
      entityType: true,
      entityId: true,
      projectId: true,
      createdAt: true,
      user: { select: { id: true, name: true, email: true, isActive: true } },
    },
  },
} satisfies Prisma.NotificationDeliverySelect;

export type EmailDeliveryRecord = Prisma.NotificationDeliveryGetPayload<{
  select: typeof EMAIL_DELIVERY_SELECT;
}>;

export async function findPaginatedEmailDeliveries(
  db: DbClientLike,
  filters: {
    status?: "ALL" | NotificationDeliveryStatus;
    page?: number;
    pageSize?: number;
  } = {},
): Promise<
  PaginatedResult<EmailDeliveryRecord> & {
    counts: Record<NotificationDeliveryStatus, number>;
  }
> {
  const { page, pageSize, skip, take } = normalizePagination({
    page: filters.page,
    pageSize: filters.pageSize,
  });

  const where: Prisma.NotificationDeliveryWhereInput = {
    channel: "EMAIL",
    ...(filters.status && filters.status !== "ALL" ? { deliveryStatus: filters.status } : {}),
  };

  const [total, items, grouped] = await Promise.all([
    db.notificationDelivery.count({ where }),
    db.notificationDelivery.findMany({
      where,
      orderBy: [{ updatedAt: "desc" }],
      skip,
      take,
      select: EMAIL_DELIVERY_SELECT,
    }),
    db.notificationDelivery.groupBy({
      by: ["deliveryStatus"],
      where: { channel: "EMAIL" },
      _count: { _all: true },
    }),
  ]);

  const counts: Record<NotificationDeliveryStatus, number> = {
    PENDING: 0,
    SENT: 0,
    FAILED: 0,
    SKIPPED: 0,
  };
  for (const row of grouped) {
    counts[row.deliveryStatus] = row._count._all;
  }

  return {
    items,
    pagination: buildPaginationMeta(total, page, pageSize),
    counts,
  };
}
