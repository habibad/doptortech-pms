import "server-only";
import type { PrismaClient } from "@/generated/prisma/client";
import { parseOrThrow, paginationSchema } from "@/lib/validations";
import type { DbClientLike } from "@/server/repositories";
import type { ServiceContext } from "@/server/services/base-service";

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
}

export async function listMyNotifications(
  db: DbClientLike,
  ctx: ServiceContext,
  rawQuery: { page?: number; pageSize?: number; unreadOnly?: boolean } = {},
): Promise<{ items: NotificationItemDto[]; unreadCount: number }> {
  const { pageSize } = parseOrThrow(paginationSchema, rawQuery);
  const rows = await db.notification.findMany({
    where: {
      userId: ctx.actor.userId,
      ...(rawQuery.unreadOnly ? { readAt: null } : {}),
    },
    orderBy: [{ createdAt: "desc" }],
    take: pageSize,
    select: {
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
    },
  });

  const unreadCount = await db.notification.count({
    where: { userId: ctx.actor.userId, readAt: null },
  });

  return {
    items: rows.map((r) => ({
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
    })),
    unreadCount,
  };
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
