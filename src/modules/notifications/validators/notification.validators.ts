import { z } from "zod";
import { paginationSchema } from "@/lib/validations/common";

export const notificationListQuerySchema = paginationSchema.extend({
  unreadOnly: z
    .union([z.boolean(), z.literal("true"), z.literal("false")])
    .optional()
    .transform((v) => v === true || v === "true"),
  eventType: z
    .string()
    .trim()
    .max(80)
    .optional()
    .transform((v) => (v && v !== "All" && v.length > 0 ? v : undefined)),
});

const uuidSchema = z.string().trim().uuid("Identifier must be a valid UUID.");

export const markNotificationsReadSchema = z.object({
  notificationIds: z.array(uuidSchema).max(100).optional(),
});

export const updateNotificationPreferenceSchema = z.object({
  inAppEnabled: z.boolean(),
  emailEnabled: z.boolean(),
  assignmentsEnabled: z.boolean(),
  tasksDeliverablesEnabled: z.boolean(),
  handoversEnabled: z.boolean(),
});

export const deliveryListQuerySchema = paginationSchema.extend({
  status: z.enum(["ALL", "PENDING", "SENT", "FAILED", "SKIPPED"]).optional().default("ALL"),
});

export const retryDeliverySchema = z.object({
  deliveryId: uuidSchema.optional(),
  processPending: z.boolean().optional(),
  scanDeadlines: z.boolean().optional(),
});

export type NotificationListQueryInput = z.input<typeof notificationListQuerySchema>;
export type UpdateNotificationPreferenceInput = z.input<
  typeof updateNotificationPreferenceSchema
>;
export type DeliveryListQueryInput = z.input<typeof deliveryListQuerySchema>;
export type RetryDeliveryInput = z.input<typeof retryDeliverySchema>;
