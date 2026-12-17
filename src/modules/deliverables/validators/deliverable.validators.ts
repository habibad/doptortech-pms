import { z } from "zod";
import type { DeliverableReviewType, DeliverableStatus } from "@/generated/prisma/enums";
import { idSchema, paginationSchema } from "@/lib/validations/common";
import {
  DELIVERABLE_REVISION_CAUSES,
  DELIVERABLE_TYPES,
} from "../types/deliverable.types";

export const DELIVERABLE_STATUSES = [
  "SUBMITTED",
  "UNDER_REVIEW",
  "REVISION_REQUIRED",
  "APPROVED",
] as const satisfies readonly DeliverableStatus[];

export const DELIVERABLE_REVIEW_TYPES = [
  "INTERNAL_REVIEW",
  "CLIENT_REVIEW",
] as const satisfies readonly DeliverableReviewType[];

const optionalReferenceUrlSchema = z
  .string()
  .trim()
  .max(500, "Reference URL must not exceed 500 characters.")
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

export const deliverableListQuerySchema = paginationSchema.extend({
  projectId: idSchema.optional(),
  taskId: idSchema.optional(),
  status: z.enum(DELIVERABLE_STATUSES).optional(),
  search: z.string().trim().max(120).optional(),
});

export const submitDeliverableSchema = z.object({
  taskId: idSchema,
  deliverableType: z.enum(DELIVERABLE_TYPES).default("OTHER"),
  title: z.string().trim().min(3, "Deliverable title is required.").max(255),
  description: z.string().trim().min(5, "Deliverable description is required.").max(8000),
  referenceUrl: optionalReferenceUrlSchema,
});

export const reviewDeliverableSchema = z
  .object({
    decision: z.enum(["UNDER_REVIEW", "APPROVED", "REVISION_REQUIRED"]),
    reviewType: z.enum(DELIVERABLE_REVIEW_TYPES).default("INTERNAL_REVIEW"),
    feedback: z.string().trim().min(3, "Review feedback is required.").max(4000),
    revisionCause: z.enum(DELIVERABLE_REVISION_CAUSES).optional().nullable(),
    isDeveloperFault: z.boolean().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.decision === "REVISION_REQUIRED" && data.feedback.trim().length < 5) {
      ctx.addIssue({
        code: "custom",
        message: "Provide a clear revision reason (at least 5 characters).",
        path: ["feedback"],
      });
    }
  });

export type DeliverableListQueryInput = z.input<typeof deliverableListQuerySchema>;
export type SubmitDeliverableInput = z.input<typeof submitDeliverableSchema>;
export type ReviewDeliverableInput = z.input<typeof reviewDeliverableSchema>;
