import { z } from "zod";
import type { RefundStatus } from "@/generated/prisma/enums";
import { idSchema, paginationSchema } from "@/lib/validations/common";

export const REFUND_STATUSES = [
  "PENDING",
  "UNDER_REVIEW",
  "PROCESSED",
  "FAILED",
  "REJECTED",
] as const satisfies readonly RefundStatus[];

export const REFUND_PAYMENT_METHODS = [
  "BANK_TRANSFER",
  "WIRE_TRANSFER",
  "STRIPE_MANUAL",
  "PAYONEER",
  "WISE",
  "CHEQUE",
  "OTHER",
] as const;

const optionalShortText = (maxLen: number) =>
  z
    .string()
    .trim()
    .max(maxLen, `Text must not exceed ${maxLen} characters.`)
    .optional()
    .nullable()
    .transform((v) => (v && v.length > 0 ? v : null));

export const createRefundRequestSchema = z.object({
  cancellationId: idSchema,
  refundAmount: z.coerce
    .number()
    .finite()
    .gt(0, "Refund amount must be greater than zero.")
    .max(100_000_000)
    .refine(
      (n) => Math.abs(Math.round(n * 100) - n * 100) < 1e-6,
      "Refund amount supports up to 2 decimal places.",
    ),
  refundReason: z
    .string()
    .trim()
    .min(5, "Refund reason must be at least 5 characters.")
    .max(2000),
  paymentMethod: z.enum(REFUND_PAYMENT_METHODS).optional().nullable(),
  paymentReference: optionalShortText(120),
});

export const transitionRefundSchema = z
  .object({
    action: z.enum(["APPROVE", "PROCESS", "MARK_FAILED", "REJECT"]),
    paymentMethod: z.enum(REFUND_PAYMENT_METHODS).optional().nullable(),
    paymentReference: optionalShortText(120),
    notes: optionalShortText(2000),
  })
  .superRefine((data, ctx) => {
    if (data.action === "PROCESS") {
      if (!data.paymentReference || data.paymentReference.trim().length < 3) {
        ctx.addIssue({
          code: "custom",
          message: "Processing confirmation payment reference is required (at least 3 characters).",
          path: ["paymentReference"],
        });
      }
      if (!data.paymentMethod) {
        ctx.addIssue({
          code: "custom",
          message: "Payment method is required when confirming processed refund.",
          path: ["paymentMethod"],
        });
      }
    }
    if ((data.action === "MARK_FAILED" || data.action === "REJECT") && (!data.notes || data.notes.trim().length < 5)) {
      ctx.addIssue({
        code: "custom",
        message: "Provide a clear reason (at least 5 characters).",
        path: ["notes"],
      });
    }
  });

export const refundListQuerySchema = paginationSchema.extend({
  status: z.enum(REFUND_STATUSES).optional(),
  cancellationId: idSchema.optional(),
  search: z.string().trim().max(120).optional(),
});

export type CreateRefundRequestInput = z.input<typeof createRefundRequestSchema>;
export type TransitionRefundInput = z.input<typeof transitionRefundSchema>;
export type RefundListQueryInput = z.input<typeof refundListQuerySchema>;
