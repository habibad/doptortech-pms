import "server-only";
import type { DbClientLike } from "@/server/repositories/base-repository";

export interface CreateInAppNotificationInput {
  userId: string;
  projectId?: string | null;
  eventType: string;
  title: string;
  message: string;
  entityType: string;
  entityId: string;
  actionUrl?: string | null;
}

/**
 * Creates a persisted in-app `notifications` record plus its `notification_deliveries` (`IN_APP`) entry.
 */
export async function createInAppNotification(
  db: DbClientLike,
  input: CreateInAppNotificationInput,
) {
  return db.notification.create({
    data: {
      userId: input.userId,
      projectId: input.projectId ?? null,
      eventType: input.eventType,
      title: input.title.slice(0, 255),
      message: input.message,
      entityType: input.entityType,
      entityId: input.entityId,
      actionUrl: input.actionUrl ?? null,
      deliveries: {
        create: {
          channel: "IN_APP",
          deliveryStatus: "SENT",
          sentAt: new Date(),
        },
      },
    },
    select: {
      id: true,
      userId: true,
      eventType: true,
    },
  });
}
