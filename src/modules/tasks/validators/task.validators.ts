import { z } from "zod";
import { idSchema, paginationSchema } from "@/lib/validations/common";
import { CANONICAL_TASK_STATUS_CODES } from "@/modules/projects/validators/project-lifecycle";
import { PRIORITY_LEVELS } from "@/modules/projects/validators/project.validators";

const optionalText = (maxLen: number) =>
  z
    .string()
    .trim()
    .max(maxLen)
    .optional()
    .nullable()
    .transform((v) => (v && v.length > 0 ? v : null));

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

export const taskShareAllocationSchema = z.object({
  employeeId: idSchema,
  contributionShare: z.coerce
    .number()
    .finite()
    .gt(0, "Contribution share must be greater than 0%.")
    .max(100, "Contribution share cannot exceed 100%."),
});

export const taskListQuerySchema = paginationSchema.extend({
  projectId: idSchema.optional(),
  milestoneId: idSchema.optional(),
  statusCode: z.enum(CANONICAL_TASK_STATUS_CODES).optional(),
  priority: z.enum(PRIORITY_LEVELS).optional(),
  scope: z.enum(["all", "my"]).optional().default("all"),
  search: z.string().trim().max(120).optional(),
});

export const createTaskSchema = z.object({
  projectId: idSchema,
  milestoneId: z
    .union([idSchema, z.literal(""), z.null(), z.undefined()])
    .transform((v) => (typeof v === "string" && v.length > 0 ? v : null))
    .optional(),
  parentTaskId: z
    .union([idSchema, z.literal(""), z.null(), z.undefined()])
    .transform((v) => (typeof v === "string" && v.length > 0 ? v : null))
    .optional(),
  scopeItemId: z
    .union([idSchema, z.literal(""), z.null(), z.undefined()])
    .transform((v) => (typeof v === "string" && v.length > 0 ? v : null))
    .optional(),
  title: z.string().trim().min(3, "Task title is required.").max(255),
  description: z.string().trim().min(5, "Task description is required.").max(8000),
  acceptanceCriteria: z.array(z.string().trim().min(1).max(500)).max(25).default([]),
  priority: z.enum(PRIORITY_LEVELS).default("MEDIUM"),
  weight: z.coerce
    .number()
    .finite()
    .gt(0, "Task weight must be greater than 0.")
    .max(1000)
    .default(1),
  deadline: requiredDateSchema,
  assignments: z.array(taskShareAllocationSchema).max(20).optional().default([]),
});

export const updateTaskSchema = z.object({
  milestoneId: z
    .union([idSchema, z.literal(""), z.null(), z.undefined()])
    .transform((v) => (typeof v === "string" && v.length > 0 ? v : null))
    .optional(),
  parentTaskId: z
    .union([idSchema, z.literal(""), z.null(), z.undefined()])
    .transform((v) => (typeof v === "string" && v.length > 0 ? v : null))
    .optional(),
  title: z.string().trim().min(3).max(255).optional(),
  description: z.string().trim().min(5).max(8000).optional(),
  acceptanceCriteria: z.array(z.string().trim().min(1).max(500)).max(25).optional(),
  priority: z.enum(PRIORITY_LEVELS).optional(),
  weight: z.coerce.number().finite().gt(0).max(1000).optional(),
  deadline: optionalDateSchema,
});

export const assignTaskDevelopersSchema = z.object({
  assignments: z.array(taskShareAllocationSchema).max(20),
});

export const transitionTaskStatusSchema = z
  .object({
    statusCode: z.enum(CANONICAL_TASK_STATUS_CODES),
    remarks: optionalText(2000),
    blockerReason: optionalText(2000),
  })
  .superRefine((data, ctx) => {
    if (data.statusCode === "BLOCKED" && !data.blockerReason && !data.remarks) {
      ctx.addIssue({
        code: "custom",
        message: "Provide a blocker reason when marking a task Blocked.",
        path: ["blockerReason"],
      });
    }
    if (data.statusCode === "REVISION_REQUIRED" && !data.remarks) {
      ctx.addIssue({
        code: "custom",
        message: "Provide revision remarks explaining what needs to be reworked.",
        path: ["remarks"],
      });
    }
  });

export const createTaskCommentSchema = z.object({
  comment: z.string().trim().min(2, "Comment cannot be empty.").max(4000),
});

export type TaskListQueryInput = z.input<typeof taskListQuerySchema>;
export type CreateTaskInput = z.input<typeof createTaskSchema>;
export type UpdateTaskInput = z.input<typeof updateTaskSchema>;
export type AssignTaskDevelopersInput = z.input<typeof assignTaskDevelopersSchema>;
export type TransitionTaskStatusInput = z.input<typeof transitionTaskStatusSchema>;
export type CreateTaskCommentInput = z.input<typeof createTaskCommentSchema>;
