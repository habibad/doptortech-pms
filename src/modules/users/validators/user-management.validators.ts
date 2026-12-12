import { z } from "zod";
import type { EmploymentType, RoleCode } from "@/generated/prisma/enums";
import { emailSchema, idSchema, paginationSchema } from "@/lib/validations/common";
import { CANONICAL_ROLES, strongPasswordSchema } from "@/modules/auth";

export const EMPLOYMENT_TYPES = ["FULL_TIME", "CONTRACT", "PART_TIME"] as const satisfies readonly EmploymentType[];

export const canonicalRoleCodeSchema = z.enum(
  CANONICAL_ROLES as unknown as [RoleCode, ...RoleCode[]],
  {
    error: "Invalid canonical role code.",
  },
);

export const employmentTypeSchema = z.enum(EMPLOYMENT_TYPES, {
  error: "Invalid employment type.",
});

export const roleCodeListSchema = z
  .array(canonicalRoleCodeSchema)
  .min(1, "Assign at least one canonical role.")
  .max(CANONICAL_ROLES.length, "Duplicate or excessive roles specified.")
  .transform((codes) => Array.from(new Set(codes)));

export const onboardingCredentialModeSchema = z.enum([
  "INITIAL_PASSWORD",
  "RESET_TOKEN_INVITE",
]);

const optionalBioSchema = z
  .string()
  .trim()
  .max(500, "Bio notes must not exceed 500 characters.")
  .optional()
  .nullable()
  .transform((val) => (val && val.length > 0 ? val : null));

const joinedAtSchema = z
  .union([
    z.date(),
    z
      .string()
      .trim()
      .refine((val) => !Number.isNaN(Date.parse(val)), "Invalid joined date.")
      .transform((val) => new Date(val)),
  ])
  .optional();

export const employeeListQuerySchema = paginationSchema.extend({
  search: z.string().trim().max(120).optional(),
  role: canonicalRoleCodeSchema.optional(),
  departmentId: idSchema.optional(),
  status: z.enum(["all", "active", "inactive"]).default("all"),
});

export const onboardEmployeeSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, "Employee name must be at least 2 characters.")
      .max(150, "Employee name must not exceed 150 characters."),
    email: emailSchema,
    departmentId: idSchema,
    designation: z
      .string()
      .trim()
      .min(2, "Designation must be at least 2 characters.")
      .max(150, "Designation must not exceed 150 characters."),
    employmentType: employmentTypeSchema.default("FULL_TIME"),
    bio: optionalBioSchema,
    joinedAt: joinedAtSchema,
    roleCodes: roleCodeListSchema,
    credentialMode: onboardingCredentialModeSchema.default("INITIAL_PASSWORD"),
    initialPassword: z.string().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.credentialMode === "INITIAL_PASSWORD") {
      if (!data.initialPassword || data.initialPassword.length === 0) {
        ctx.addIssue({
          code: "custom",
          message: "Initial password is required when creating an account with a temporary password.",
          path: ["initialPassword"],
        });
        return;
      }

      const passwordCheck = strongPasswordSchema.safeParse(data.initialPassword);
      if (!passwordCheck.success) {
        for (const issue of passwordCheck.error.issues) {
          ctx.addIssue({
            code: "custom",
            message: issue.message,
            path: ["initialPassword"],
          });
        }
      }
    }
  });

export const updateEmployeeProfileSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Employee name must be at least 2 characters.")
    .max(150, "Employee name must not exceed 150 characters."),
  departmentId: idSchema,
  designation: z
    .string()
    .trim()
    .min(2, "Designation must be at least 2 characters.")
    .max(150, "Designation must not exceed 150 characters."),
  employmentType: employmentTypeSchema.default("FULL_TIME"),
  bio: optionalBioSchema,
  joinedAt: joinedAtSchema,
  reason: z.string().trim().max(240).optional(),
});

export const updateEmployeeRolesSchema = z.object({
  roleCodes: roleCodeListSchema,
  reason: z.string().trim().max(240).optional(),
});

export const updateEmployeeStatusSchema = z.object({
  isActive: z.boolean(),
  reason: z.string().trim().max(240).optional(),
});

export type EmployeeListQueryInput = z.input<typeof employeeListQuerySchema>;
export type OnboardEmployeeInput = z.input<typeof onboardEmployeeSchema>;
export type UpdateEmployeeProfileInput = z.input<typeof updateEmployeeProfileSchema>;
export type UpdateEmployeeRolesInput = z.input<typeof updateEmployeeRolesSchema>;
export type UpdateEmployeeStatusInput = z.input<typeof updateEmployeeStatusSchema>;
