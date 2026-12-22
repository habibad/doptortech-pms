import { z } from "zod";
import type {
  PriorityLevel,
  ProjectAssignmentRole,
  ProjectStatus,
  ProjectUpdateType,
  UpdateVisibility,
} from "@/generated/prisma/enums";
import { idSchema, paginationSchema } from "@/lib/validations/common";

export const PROJECT_STATUSES = [
  "DRAFT",
  "LAUNCHED",
  "ASSIGNED",
  "IN_PROGRESS",
  "ON_HOLD",
  "INTERNAL_REVIEW",
  "CLIENT_REVIEW",
  "REVISION_REQUIRED",
  "DELIVERED",
  "CANCELLED",
] as const satisfies readonly ProjectStatus[];

export const PRIORITY_LEVELS = [
  "LOW",
  "MEDIUM",
  "HIGH",
  "URGENT",
] as const satisfies readonly PriorityLevel[];

export const PROJECT_ASSIGNMENT_ROLES = [
  "PROJECT_MANAGER",
  "SALES_MANAGER",
  "PRIMARY_DEVELOPER",
  "SECONDARY_DEVELOPER",
  "ADDITIONAL_DEVELOPER",
  "SALES_MEMBER",
] as const satisfies readonly ProjectAssignmentRole[];

export const DEVELOPER_ASSIGNMENT_ROLES = [
  "PRIMARY_DEVELOPER",
  "SECONDARY_DEVELOPER",
  "ADDITIONAL_DEVELOPER",
] as const;

export const PROJECT_UPDATE_TYPES = [
  "DEVELOPER_UPDATE",
  "SALES_UPDATE",
] as const satisfies readonly ProjectUpdateType[];

export const UPDATE_VISIBILITIES = [
  "INTERNAL",
  "CLIENT_FACING_SUMMARY",
] as const satisfies readonly UpdateVisibility[];

const optionalShortText = (maxLen: number) =>
  z
    .string()
    .trim()
    .max(maxLen, `Text must not exceed ${maxLen} characters.`)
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

export const projectListQuerySchema = paginationSchema.extend({
  search: z.string().trim().max(120).optional(),
  status: z.enum(PROJECT_STATUSES).optional(),
  priority: z.enum(PRIORITY_LEVELS).optional(),
  scope: z.enum(["all", "my"]).optional().default("all"),
});

export const launchProjectSchema = z
  .object({
    dealId: idSchema,
    title: z.string().trim().min(3, "Project title is required.").max(255),
    description: z.string().trim().min(10, "Project scope description is required.").max(8000),
    priority: z.enum(PRIORITY_LEVELS).default("MEDIUM"),
    launchDate: requiredDateSchema,
    deadline: requiredDateSchema,
    projectManagerEmployeeId: idSchema,
    salesManagerEmployeeId: idSchema,
    serviceIds: z
      .array(idSchema)
      .min(1, "At least one service must be linked to the project.")
      .optional(),
    assignmentReason: optionalShortText(255),
  })
  .superRefine((data, ctx) => {
    if (data.deadline.getTime() < data.launchDate.getTime()) {
      ctx.addIssue({
        code: "custom",
        message: "Project deadline cannot be earlier than the launch date.",
        path: ["deadline"],
      });
    }
  });

export const updateProjectSchema = z.object({
  title: z.string().trim().min(3).max(255).optional(),
  description: z.string().trim().min(10).max(8000).optional(),
  priority: z.enum(PRIORITY_LEVELS).optional(),
  status: z.enum(PROJECT_STATUSES).optional(),
  deadline: optionalDateSchema,
  reason: optionalShortText(1000),
});

export const escalateHighPrioritySchema = z.object({
  reason: z
    .string()
    .trim()
    .min(5, "High priority escalation reason must be at least 5 characters.")
    .max(2000),
});

export const acknowledgeHighPrioritySchema = z.object({
  note: optionalShortText(1000),
});

export const resolveHighPrioritySchema = z.object({
  solvedByDeveloperId: idSchema,
  resolutionSummary: z
    .string()
    .trim()
    .min(5, "Please explain how the high-priority issue was resolved (at least 5 characters).")
    .max(4000),
  postResolutionPriority: z.enum(["LOW", "MEDIUM"]).optional(),
});

export const assignProjectMemberSchema = z.object({
  employeeId: idSchema,
  assignmentRole: z.enum(PROJECT_ASSIGNMENT_ROLES),
  assignmentReason: optionalShortText(255),
});

export const createSalesBriefSchema = z.object({
  clientRequirements: z
    .string()
    .trim()
    .min(5, "Client requirements summary is required.")
    .max(10000),
  agreedScope: z.string().trim().min(5, "Confirmed project scope is required.").max(10000),
  expectedDeliverables: optionalShortText(5000),
  agreedBudget: z.string().trim().min(1, "Confirmed budget reference is required.").max(1000),
  clientCommitments: z
    .string()
    .trim()
    .min(3, "Client expectations & commitments are required.")
    .max(5000),
  previousDiscussions: optionalShortText(5000),
  importantDeadlines: optionalShortText(3000),
  referenceLinks: optionalShortText(3000),
  importantNotes: optionalShortText(5000),
});

export const verifySalesBriefSchema = z.object({
  notes: optionalShortText(1000),
});

export const recordClientApprovalSchema = z.object({
  clientContactId: idSchema,
  approvalStatus: z.enum(["APPROVED", "REVISION_REQUESTED"]),
  approvalReference: optionalShortText(255),
  approvalNotes: optionalShortText(3000),
});

export const confirmProjectDeliverySchema = z.object({
  deliveryNotes: optionalShortText(3000),
});

export const createProjectUpdateSchema = z.object({
  updateType: z.enum(PROJECT_UPDATE_TYPES),
  visibility: z.enum(UPDATE_VISIBILITIES).default("INTERNAL"),
  taskId: z
    .union([idSchema, z.literal(""), z.null(), z.undefined()])
    .transform((v) => (typeof v === "string" && v.length > 0 ? v : null))
    .optional(),
  title: z.string().trim().min(3, "Update title is required.").max(255),
  content: z.string().trim().min(5, "Update summary is required.").max(6000),
  updateStatus: optionalShortText(60),
  hasBlocker: z.boolean().default(false),
  workCompleted: optionalShortText(3000),
  remainingWork: optionalShortText(3000),
  blockerDetails: optionalShortText(3000),
  referenceUrl: optionalShortText(500),
  nextFollowUpAt: optionalDateSchema,
});

export const projectUpdatesQuerySchema = paginationSchema.extend({
  projectId: idSchema.optional(),
  updateType: z.enum(PROJECT_UPDATE_TYPES).optional(),
  hasBlocker: z.enum(["true", "false"]).optional(),
  search: z.string().trim().max(120).optional(),
});

export const createProjectUpdateCommentSchema = z.object({
  content: z
    .string()
    .trim()
    .min(2, "Comment must be at least 2 characters.")
    .max(2000, "Comment cannot exceed 2000 characters."),
});

export const createScopeChangeSchema = z.object({
  changeSource: z
    .enum(["CLIENT_REQUEST", "INTERNAL_DISCOVERY", "TECHNICAL_ADJUSTMENT"])
    .default("CLIENT_REQUEST"),
  changeReason: z.string().trim().min(5, "Change reason is required.").max(4000),
  impactSummary: optionalShortText(4000),
  items: z
    .array(
      z.object({
        changeType: z.string().trim().min(2).max(80),
        oldValue: z.string().trim().min(1).max(2000),
        proposedValue: z.string().trim().min(1).max(2000),
      }),
    )
    .min(1, "Add at least one scope change item.")
    .max(20),
  taskWeightAdjustments: z
    .array(
      z.object({
        taskId: idSchema,
        newWeight: z.coerce.number().finite().positive("Weight must be greater than 0.").max(1000),
      }),
    )
    .optional(),
});

export const reviewScopeChangeSchema = z.object({
  decision: z.enum(["APPROVED", "REJECTED"]),
  reviewNotes: optionalShortText(3000),
  scopeItems: z
    .array(
      z.object({
        itemTitle: z.string().trim().min(2).max(200),
        itemDescription: z.string().trim().min(3).max(4000),
        acceptanceCriteria: optionalShortText(2000),
      }),
    )
    .optional(),
  taskWeightAdjustments: z
    .array(
      z.object({
        taskId: idSchema,
        newWeight: z.coerce.number().finite().positive("Weight must be greater than 0.").max(1000),
      }),
    )
    .optional(),
});

export type ProjectListQueryInput = z.input<typeof projectListQuerySchema>;
export type LaunchProjectInput = z.input<typeof launchProjectSchema>;
export type UpdateProjectInput = z.input<typeof updateProjectSchema>;
export type AssignProjectMemberInput = z.input<typeof assignProjectMemberSchema>;
export type CreateSalesBriefInput = z.input<typeof createSalesBriefSchema>;
export type VerifySalesBriefInput = z.input<typeof verifySalesBriefSchema>;
export type RecordClientApprovalInput = z.input<typeof recordClientApprovalSchema>;
export type ConfirmProjectDeliveryInput = z.input<typeof confirmProjectDeliverySchema>;
export type CreateProjectUpdateInput = z.input<typeof createProjectUpdateSchema>;
export type CreateProjectUpdateCommentInput = z.input<typeof createProjectUpdateCommentSchema>;
export type ProjectUpdatesQueryInput = z.input<typeof projectUpdatesQuerySchema>;
export type CreateScopeChangeInput = z.input<typeof createScopeChangeSchema>;
export type ReviewScopeChangeInput = z.input<typeof reviewScopeChangeSchema>;
export type EscalateHighPriorityInput = z.input<typeof escalateHighPrioritySchema>;
export type AcknowledgeHighPriorityInput = z.input<typeof acknowledgeHighPrioritySchema>;
export type ResolveHighPriorityInput = z.input<typeof resolveHighPrioritySchema>;
