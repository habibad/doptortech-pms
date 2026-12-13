import { z } from "zod";
import type { HandoverStatus } from "@/generated/prisma/enums";
import { idSchema, paginationSchema } from "@/lib/validations/common";

export const HANDOVER_STATUSES = [
  "DRAFT",
  "SUBMITTED",
  "ACKNOWLEDGED",
  "REJECTED",
  "CANCELLED",
] as const satisfies readonly HandoverStatus[];

export const HANDOVER_LIST_VIEWS = ["all", "incoming", "outgoing", "history"] as const;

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

export const handoverListQuerySchema = paginationSchema.extend({
  view: z.enum(HANDOVER_LIST_VIEWS).optional().default("all"),
  status: z.enum(HANDOVER_STATUSES).optional(),
  projectId: idSchema.optional(),
  search: z.string().trim().max(120).optional(),
});

const handoverFieldsBaseSchema = z.object({
  projectId: idSchema,
  incomingEmployeeId: idSchema,
  relatedInteractionId: optionalUuidSchema,
  handoverTitle: optionalText(255),
  lastCommunication: z.string().trim().max(6000),
  conversationStatus: z.string().trim().max(4000),
  latestRequirements: z.string().trim().max(6000),
  pendingActions: z.string().trim().max(6000),
  unresolvedIssues: optionalText(5000),
  importantNotes: optionalText(5000),
  referenceLinks: optionalText(3000),
  nextFollowUpAt: optionalDateSchema,
  submitImmediately: z.boolean().default(true),
});

export function validateMandatoryHandoverContent(data: {
  lastCommunication: string;
  conversationStatus: string;
  latestRequirements: string;
  pendingActions: string;
  nextFollowUpAt?: Date | null;
}): Array<{ path: (string | number)[]; message: string }> {
  const issues: Array<{ path: (string | number)[]; message: string }> = [];
  if (data.lastCommunication.trim().length < 5) {
    issues.push({
      path: ["lastCommunication"],
      message: "Mandatory handover note / last communication summary (min 5 characters) is required.",
    });
  }
  if (data.conversationStatus.trim().length < 3) {
    issues.push({
      path: ["conversationStatus"],
      message: "Current project & client communication status is required before submission.",
    });
  }
  if (data.latestRequirements.trim().length < 5) {
    issues.push({
      path: ["latestRequirements"],
      message: "Latest requirements & promised commitments summary is required before submission.",
    });
  }
  if (data.pendingActions.trim().length < 5) {
    issues.push({
      path: ["pendingActions"],
      message: "Pending actions & client follow-up steps are required before submission.",
    });
  }
  if (!data.nextFollowUpAt) {
    issues.push({
      path: ["nextFollowUpAt"],
      message: "Promised follow-up deadline is required before submitting a handover.",
    });
  }
  return issues;
}

export const createHandoverSchema = handoverFieldsBaseSchema.superRefine((data, ctx) => {
  if (data.submitImmediately) {
    for (const issue of validateMandatoryHandoverContent(data)) {
      ctx.addIssue({ code: "custom", path: issue.path, message: issue.message });
    }
  } else if (data.lastCommunication.trim().length < 3 && !(data.handoverTitle && data.handoverTitle.length >= 3)) {
    ctx.addIssue({
      code: "custom",
      path: ["lastCommunication"],
      message: "Provide at least a brief title or last communication note to save a draft.",
    });
  }
});

export const updateHandoverDraftSchema = z.object({
  incomingEmployeeId: idSchema.optional(),
  relatedInteractionId: optionalUuidSchema,
  handoverTitle: optionalText(255),
  lastCommunication: z.string().trim().max(6000).optional(),
  conversationStatus: z.string().trim().max(4000).optional(),
  latestRequirements: z.string().trim().max(6000).optional(),
  pendingActions: z.string().trim().max(6000).optional(),
  unresolvedIssues: optionalText(5000),
  importantNotes: optionalText(5000),
  referenceLinks: optionalText(3000),
  nextFollowUpAt: optionalDateSchema,
});

export const acknowledgeHandoverSchema = z.object({
  acknowledgementNote: optionalText(3000),
});

export const rejectHandoverSchema = z.object({
  rejectionReason: z
    .string()
    .trim()
    .min(5, "Please explain why the handover is being rejected / returned for clarification.")
    .max(3000),
});

export const cancelHandoverSchema = z.object({
  cancellationReason: z
    .string()
    .trim()
    .min(5, "Please record why this handover is being cancelled.")
    .max(3000),
});

export const reviseHandoverSchema = z
  .object({
    incomingEmployeeId: idSchema.optional(),
    relatedInteractionId: optionalUuidSchema,
    handoverTitle: optionalText(255),
    lastCommunication: z.string().trim().max(6000),
    conversationStatus: z.string().trim().max(4000),
    latestRequirements: z.string().trim().max(6000),
    pendingActions: z.string().trim().max(6000),
    unresolvedIssues: optionalText(5000),
    importantNotes: optionalText(5000),
    referenceLinks: optionalText(3000),
    nextFollowUpAt: optionalDateSchema,
    submitImmediately: z.boolean().default(true),
  })
  .superRefine((data, ctx) => {
    if (data.submitImmediately) {
      for (const issue of validateMandatoryHandoverContent(data)) {
        ctx.addIssue({ code: "custom", path: issue.path, message: issue.message });
      }
    }
  });

export type HandoverListQueryInput = z.input<typeof handoverListQuerySchema>;
export type CreateHandoverInput = z.input<typeof createHandoverSchema>;
export type UpdateHandoverDraftInput = z.input<typeof updateHandoverDraftSchema>;
export type AcknowledgeHandoverInput = z.input<typeof acknowledgeHandoverSchema>;
export type RejectHandoverInput = z.input<typeof rejectHandoverSchema>;
export type CancelHandoverInput = z.input<typeof cancelHandoverSchema>;
export type ReviseHandoverInput = z.input<typeof reviseHandoverSchema>;
