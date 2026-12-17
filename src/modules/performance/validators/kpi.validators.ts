import { z } from "zod";
import type { ReportingPeriodType } from "@/generated/prisma/enums";
import { idSchema } from "@/lib/validations/common";

export const REPORTING_PERIOD_TYPES = [
  "MONTHLY",
  "QUARTERLY",
] as const satisfies readonly ReportingPeriodType[];

const dateOnlySchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must use YYYY-MM-DD format.")
  .transform((v) => new Date(`${v}T00:00:00.000Z`));

export const createReportingPeriodSchema = z
  .object({
    periodName: z
      .string()
      .trim()
      .min(3, "Period name is required.")
      .max(80),
    startDate: dateOnlySchema,
    endDate: dateOnlySchema,
    periodType: z.enum(REPORTING_PERIOD_TYPES).default("MONTHLY"),
  })
  .superRefine((data, ctx) => {
    if (data.endDate.getTime() < data.startDate.getTime()) {
      ctx.addIssue({
        code: "custom",
        message: "End date must be on or after start date.",
        path: ["endDate"],
      });
    }
  });

export const calculateDeveloperKpiSchema = z.object({
  employeeId: idSchema,
  periodId: idSchema,
  recalculate: z.boolean().default(false),
  notes: z
    .string()
    .trim()
    .max(2000)
    .optional()
    .nullable()
    .transform((v) => (v && v.length > 0 ? v : null)),
});

export const publishKpiSnapshotSchema = z.object({
  notes: z
    .string()
    .trim()
    .max(2000)
    .optional()
    .nullable()
    .transform((v) => (v && v.length > 0 ? v : null)),
});

export const kpiQuerySchema = z.object({
  periodId: idSchema.optional(),
  employeeId: idSchema.optional(),
  includeHistory: z.enum(["true", "false"]).optional(),
});

export type CreateReportingPeriodInput = z.input<typeof createReportingPeriodSchema>;
export type CalculateDeveloperKpiInput = z.input<typeof calculateDeveloperKpiSchema>;
export type PublishKpiSnapshotInput = z.input<typeof publishKpiSnapshotSchema>;
export type KpiQueryInput = z.input<typeof kpiQuerySchema>;
