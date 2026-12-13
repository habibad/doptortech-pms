import { z } from "zod";
import type { CommunicationChannel, CommunicationDirection } from "@/generated/prisma/enums";
import { idSchema, paginationSchema } from "@/lib/validations/common";

export const ALL_COMMUNICATION_CHANNELS = [
  "EMAIL",
  "PHONE",
  "MEETING",
  "ZOOM",
  "SLACK",
  "WHATSAPP",
  "UPWORK",
  "OTHER",
] as const satisfies readonly CommunicationChannel[];

export const COMMUNICATION_CHANNEL_LABELS: Record<CommunicationChannel, string> = {
  EMAIL: "Email",
  PHONE: "Phone Call",
  MEETING: "Meeting",
  ZOOM: "Video Call / Zoom",
  SLACK: "Slack",
  WHATSAPP: "WhatsApp",
  UPWORK: "Upwork Message",
  OTHER: "Other Channel",
};

export const ALL_COMMUNICATION_DIRECTIONS = [
  "INBOUND",
  "OUTBOUND",
] as const satisfies readonly CommunicationDirection[];

const optionalText = (maxLen: number) =>
  z
    .string()
    .trim()
    .max(maxLen, `Text must not exceed ${maxLen} characters.`)
    .optional()
    .nullable()
    .transform((v) => (v && v.length > 0 ? v : null));

const optionalUuidSchema = z
  .union([idSchema, z.literal(""), z.null(), z.undefined()])
  .transform((v) => (typeof v === "string" && v.length > 0 ? v : null))
  .optional();

const optionalDateSchema = z
  .union([
    z.date(),
    z
      .string()
      .trim()
      .refine((v) => v.length === 0 || !Number.isNaN(Date.parse(v)), "Invalid date.")
      .transform((v) => (v.length > 0 ? new Date(v) : null)),
  ])
  .optional()
  .nullable();

const optionalReferenceUrlSchema = z
  .string()
  .trim()
  .max(500)
  .optional()
  .nullable()
  .transform((v) => (v && v.length > 0 ? v : null))
  .refine((v) => {
    if (!v) return true;
    try {
      const parsed = new URL(v.startsWith("http") ? v : `https://${v}`);
      return parsed.protocol === "http:" || parsed.protocol === "https:";
    } catch {
      return false;
    }
  }, "Reference URL must be a valid HTTP/HTTPS link.");

export const communicationListQuerySchema = paginationSchema.extend({
  projectId: idSchema.optional(),
  queryId: idSchema.optional(),
  clientId: idSchema.optional(),
  channel: z.enum(ALL_COMMUNICATION_CHANNELS).optional(),
  direction: z.enum(ALL_COMMUNICATION_DIRECTIONS).optional(),
  followUpState: z.enum(["all", "pending", "overdue", "completed"]).optional().default("all"),
  search: z.string().trim().max(120).optional(),
});

export const createClientCommunicationSchema = z
  .object({
    projectId: optionalUuidSchema,
    queryId: optionalUuidSchema,
    clientContactId: optionalUuidSchema,
    channel: z.enum(ALL_COMMUNICATION_CHANNELS),
    direction: z.enum(ALL_COMMUNICATION_DIRECTIONS).default("OUTBOUND"),
    subject: z.string().trim().min(2, "Interaction subject is required.").max(255),
    summary: z.string().trim().min(5, "Interaction summary is required.").max(6000),
    outcome: optionalText(255),
    referenceUrl: optionalReferenceUrlSchema,
    occurredAt: optionalDateSchema,
    nextFollowUpAt: optionalDateSchema,
  })
  .superRefine((data, ctx) => {
    if (!data.projectId && !data.queryId) {
      ctx.addIssue({
        code: "custom",
        path: ["projectId"],
        message: "Select either a Project or a Client Query to record a client interaction.",
      });
    }
  });

export const updateFollowUpSchema = z.object({
  nextFollowUpAt: optionalDateSchema,
  markFollowUpCompleted: z.boolean().optional(),
  outcome: optionalText(255),
});

export const createInternalNoteSchema = z.object({
  projectId: idSchema,
  taskId: optionalUuidSchema,
  title: z.string().trim().min(3, "Internal note subject is required.").max(255),
  content: z.string().trim().min(5, "Internal note details are required.").max(6000),
  nextFollowUpAt: optionalDateSchema,
});

export type CommunicationListQueryInput = z.input<typeof communicationListQuerySchema>;
export type CreateClientCommunicationInput = z.input<typeof createClientCommunicationSchema>;
export type UpdateFollowUpInput = z.input<typeof updateFollowUpSchema>;
export type CreateInternalNoteInput = z.input<typeof createInternalNoteSchema>;
