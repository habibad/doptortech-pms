import { z } from "zod";
import type { ReportType } from "@/generated/prisma/enums";
import { isValidIanaTimeZone } from "@/lib/env";
import { idSchema } from "@/lib/validations/common";

export const REPORT_TYPES = [
  "MONTHLY_EXECUTIVE",
  "SALES_CRM",
  "PROJECT_DELIVERY",
  "EMPLOYEE_PERFORMANCE",
  "CANCELLATION_REFUND",
] as const satisfies readonly ReportType[];

export const monthKeySchema = z
  .string()
  .trim()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Month must use YYYY-MM format.");

export const reportingTimezoneSchema = z
  .string()
  .trim()
  .min(2)
  .max(64)
  .refine(isValidIanaTimeZone, "Invalid IANA reporting timezone.");

export const reportFilterQuerySchema = z.object({
  month: monthKeySchema.optional(),
  periodId: idSchema.optional(),
  timezone: reportingTimezoneSchema.optional(),
  serviceId: idSchema.optional(),
  leadSourceId: idSchema.optional(),
  employeeId: idSchema.optional(),
  status: z.string().trim().max(40).optional(),
  trendMonths: z.coerce.number().int().min(3).max(24).default(6),
});

export const createMonthlyReportSchema = z.object({
  periodId: idSchema.optional(),
  month: monthKeySchema.optional(),
  reportType: z.enum(REPORT_TYPES).default("MONTHLY_EXECUTIVE"),
  timezone: reportingTimezoneSchema.optional(),
  recalculateDraft: z.boolean().default(true),
  serviceId: idSchema.optional(),
  leadSourceId: idSchema.optional(),
  notes: z
    .string()
    .trim()
    .max(2000)
    .optional()
    .nullable()
    .transform((v) => (v && v.length > 0 ? v : null)),
});

export const createReportVersionSchema = z.object({
  timezone: reportingTimezoneSchema.optional(),
  notes: z
    .string()
    .trim()
    .max(2000)
    .optional()
    .nullable()
    .transform((v) => (v && v.length > 0 ? v : null)),
});

export const publishMonthlyReportSchema = z.object({
  notes: z
    .string()
    .trim()
    .max(2000)
    .optional()
    .nullable()
    .transform((v) => (v && v.length > 0 ? v : null)),
});

export const listPersistedReportsQuerySchema = z.object({
  periodId: idSchema.optional(),
  reportType: z.enum(REPORT_TYPES).optional(),
});

export type ReportFilterQueryInput = z.input<typeof reportFilterQuerySchema>;
export type CreateMonthlyReportInput = z.input<typeof createMonthlyReportSchema>;
export type CreateReportVersionInput = z.input<typeof createReportVersionSchema>;
export type PublishMonthlyReportInput = z.input<typeof publishMonthlyReportSchema>;
export type ListPersistedReportsQueryInput = z.input<typeof listPersistedReportsQuerySchema>;

export function extractReportQueryFilters(searchParams: URLSearchParams): Partial<ReportFilterQueryInput> {
  const opt = (key: string): string | undefined => {
    const v = searchParams.get(key)?.trim();
    return v && v.length > 0 ? v : undefined;
  };
  return {
    month: opt("month"),
    periodId: opt("periodId"),
    timezone: opt("timezone"),
    serviceId: opt("serviceId"),
    leadSourceId: opt("leadSourceId"),
    employeeId: opt("employeeId"),
    status: opt("status"),
    trendMonths: opt("trendMonths") as unknown as number | undefined,
  };
}
