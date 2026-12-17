import { z } from "zod";
import type { CancellationApprovalStatus } from "@/generated/prisma/enums";
import { idSchema, paginationSchema } from "@/lib/validations/common";

export const CANCELLATION_APPROVAL_STATUSES = [
  "PENDING_ADMIN_APPROVAL",
  "APPROVED",
  "REJECTED",
] as const satisfies readonly CancellationApprovalStatus[];

const optionalShortText = (maxLen: number) =>
  z
    .string()
    .trim()
    .max(maxLen, `Text must not exceed ${maxLen} characters.`)
    .optional()
    .nullable()
    .transform((v) => (v && v.length > 0 ? v : null));

export const responsibilityAllocationItemSchema = z.object({
  employeeId: idSchema,
  responsibilityShare: z.coerce
    .number()
    .finite()
    .gt(0, "Responsibility percentage must be greater than 0.")
    .max(100, "Responsibility percentage cannot exceed 100.")
    .refine(
      (n) => Math.abs(Math.round(n * 100) - n * 100) < 1e-6,
      "Responsibility percentage supports up to 2 decimal places.",
    ),
  justification: z
    .string()
    .trim()
    .min(5, "Justification is required (at least 5 characters).")
    .max(2000, "Justification cannot exceed 2000 characters."),
});

export const upsertResponsibilityAllocationsSchema = z
  .object({
    allocations: z
      .array(responsibilityAllocationItemSchema)
      .min(1, "At least one employee responsibility allocation is required.")
      .max(25),
  })
  .superRefine((data, ctx) => {
    const seen = new Set<string>();
    let totalBasisPoints = 0;

    for (const row of data.allocations) {
      if (seen.has(row.employeeId)) {
        ctx.addIssue({
          code: "custom",
          message: "Duplicate employee allocation is not allowed on the same cancellation.",
          path: ["allocations"],
        });
        return;
      }
      seen.add(row.employeeId);
      totalBasisPoints += Math.round(row.responsibilityShare * 100);
    }

    if (totalBasisPoints !== 10_000) {
      ctx.addIssue({
        code: "custom",
        message: `Responsibility allocations must total exactly 100% (currently ${(totalBasisPoints / 100).toFixed(2)}%).`,
        path: ["allocations"],
      });
    }
  });

export const requestCancellationSchema = z
  .object({
    projectId: idSchema,
    reasonId: idSchema,
    cancellationDetails: z
      .string()
      .trim()
      .min(10, "Detailed cancellation explanation must be at least 10 characters.")
      .max(4000),
    evidenceReference: optionalShortText(500),
    approvedRefundAmount: z.coerce
      .number()
      .finite()
      .min(0, "Refund amount cannot be negative.")
      .max(100_000_000)
      .refine(
        (n) => Math.abs(Math.round(n * 100) - n * 100) < 1e-6,
        "Amount supports up to 2 decimal places.",
      )
      .default(0),
    allocations: z.array(responsibilityAllocationItemSchema).max(25).optional(),
  })
  .superRefine((data, ctx) => {
    if (!data.allocations || data.allocations.length === 0) return;
    const check = upsertResponsibilityAllocationsSchema.safeParse({
      allocations: data.allocations,
    });
    if (!check.success) {
      for (const issue of check.error.issues) {
        ctx.addIssue({
          code: "custom",
          message: issue.message,
          path: ["allocations"],
        });
      }
    }
  });

export const approveCancellationSchema = z.object({
  approvedRefundAmount: z.coerce
    .number()
    .finite()
    .min(0, "Approved refund amount cannot be negative.")
    .max(100_000_000)
    .refine(
      (n) => Math.abs(Math.round(n * 100) - n * 100) < 1e-6,
      "Amount supports up to 2 decimal places.",
    )
    .optional(),
  notes: optionalShortText(2000),
});

export const rejectCancellationSchema = z.object({
  rejectionReason: z
    .string()
    .trim()
    .min(5, "Rejection reason must be at least 5 characters.")
    .max(2000),
});

export const cancellationListQuerySchema = paginationSchema.extend({
  status: z.enum(CANCELLATION_APPROVAL_STATUSES).optional(),
  projectId: idSchema.optional(),
  search: z.string().trim().max(120).optional(),
});

export type RequestCancellationInput = z.input<typeof requestCancellationSchema>;
export type UpsertResponsibilityAllocationsInput = z.input<typeof upsertResponsibilityAllocationsSchema>;
export type ApproveCancellationInput = z.input<typeof approveCancellationSchema>;
export type RejectCancellationInput = z.input<typeof rejectCancellationSchema>;
export type CancellationListQueryInput = z.input<typeof cancellationListQuerySchema>;
