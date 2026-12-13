import { z } from "zod";
import type { MilestoneStatus } from "@/generated/prisma/enums";
import { idSchema, paginationSchema } from "@/lib/validations/common";

export const MILESTONE_STATUSES = [
  "PLANNED",
  "IN_PROGRESS",
  "SUBMITTED",
  "APPROVED",
  "DELAYED",
] as const satisfies readonly MilestoneStatus[];

const requiredDateSchema = z
  .union([
    z.date(),
    z
      .string()
      .trim()
      .min(1, "Date is required.")
      .refine((v) => !Number.isNaN(Date.parse(v)), "Invalid date."),
  ])
  .transform((v) => (v instanceof Date ? v : new Date(v)));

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

const optionalText = (maxLen: number) =>
  z
    .string()
    .trim()
    .max(maxLen)
    .optional()
    .nullable()
    .transform((v) => (v && v.length > 0 ? v : null));

export const milestoneListQuerySchema = paginationSchema.extend({
  projectId: idSchema.optional(),
  status: z.enum(MILESTONE_STATUSES).optional(),
  search: z.string().trim().max(120).optional(),
});

export const createMilestoneSchema = z
  .object({
    projectId: idSchema,
    title: z.string().trim().min(3, "Milestone title is required.").max(200),
    description: optionalText(3000),
    startDate: requiredDateSchema,
    deadline: requiredDateSchema,
    status: z.enum(MILESTONE_STATUSES).default("PLANNED"),
    displayOrder: z.coerce.number().int().min(1).max(500).optional(),
  })
  .superRefine((data, ctx) => {
    if (data.deadline.getTime() < data.startDate.getTime()) {
      ctx.addIssue({
        code: "custom",
        message: "Milestone deadline cannot be earlier than its start date.",
        path: ["deadline"],
      });
    }
  });

export const updateMilestoneSchema = z.object({
  title: z.string().trim().min(3).max(200).optional(),
  description: optionalText(3000),
  startDate: optionalDateSchema,
  deadline: optionalDateSchema,
  status: z.enum(MILESTONE_STATUSES).optional(),
  displayOrder: z.coerce.number().int().min(1).max(500).optional(),
});

export const reorderMilestonesSchema = z.object({
  projectId: idSchema,
  orderedMilestoneIds: z.array(idSchema).min(1),
});

export type MilestoneListQueryInput = z.input<typeof milestoneListQuerySchema>;
export type CreateMilestoneInput = z.input<typeof createMilestoneSchema>;
export type UpdateMilestoneInput = z.input<typeof updateMilestoneSchema>;
export type ReorderMilestonesInput = z.input<typeof reorderMilestonesSchema>;
