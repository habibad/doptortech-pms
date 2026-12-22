import { z } from "zod";
import type { ClientStatus, ClientType, QueryStatus } from "@/generated/prisma/enums";
import { emailSchema, idSchema, paginationSchema } from "@/lib/validations/common";
import { ALL_QUERY_STATUSES } from "./crm-lifecycle";

export const CLIENT_TYPES = ["ENTERPRISE", "STARTUP", "SMB", "AGENCY_PARTNER"] as const satisfies readonly ClientType[];
export const CLIENT_STATUSES = ["ACTIVE", "PROSPECT", "INACTIVE"] as const satisfies readonly ClientStatus[];

export const clientTypeSchema = z.enum(CLIENT_TYPES, {
  error: "Invalid client type.",
});

export const clientStatusSchema = z.enum(CLIENT_STATUSES, {
  error: "Invalid client status.",
});

export const queryStatusSchema = z.enum(
  ALL_QUERY_STATUSES as unknown as [QueryStatus, ...QueryStatus[]],
  {
    error: "Invalid query status.",
  },
);

const currencySchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{3}$/, "Currency must be a 3-letter ISO code (e.g. USD).")
  .default("USD");

const optionalShortText = (maxLen: number) =>
  z
    .string()
    .trim()
    .max(maxLen, `Value must not exceed ${maxLen} characters.`)
    .optional()
    .nullable()
    .transform((v) => (v && v.length > 0 ? v : null));

const optionalDateInput = z
  .union([
    z.date(),
    z
      .string()
      .trim()
      .refine((v) => v.length === 0 || !Number.isNaN(Date.parse(v)), "Invalid date value.")
      .transform((v) => (v.length > 0 ? new Date(v) : null)),
  ])
  .optional()
  .nullable();

const optionalWebsiteSchema = z
  .string()
  .trim()
  .max(255, "Website must not exceed 255 characters.")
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
  }, "Website must be a valid URL.");

export const clientListQuerySchema = paginationSchema.extend({
  search: z.string().trim().max(120).optional(),
  status: clientStatusSchema.optional(),
  clientType: clientTypeSchema.optional(),
});

export const createClientContactInputSchema = z.object({
  name: z.string().trim().min(2, "Contact name must be at least 2 characters.").max(150),
  email: emailSchema,
  phone: optionalShortText(50),
  designation: optionalShortText(120),
  isPrimary: z.boolean().default(false),
});

export const updateClientContactInputSchema = z.object({
  name: z.string().trim().min(2, "Contact name must be at least 2 characters.").max(150),
  email: emailSchema,
  phone: optionalShortText(50),
  designation: optionalShortText(120),
  isPrimary: z.boolean().optional(),
});

export const createClientSchema = z.object({
  companyName: z
    .string()
    .trim()
    .min(2, "Company name must be at least 2 characters.")
    .max(200),
  clientType: clientTypeSchema.default("SMB"),
  country: z.string().trim().min(2, "Country is required.").max(100),
  industry: optionalShortText(120),
  website: optionalWebsiteSchema,
  notes: optionalShortText(2000),
  status: clientStatusSchema.default("PROSPECT"),
  primaryContact: createClientContactInputSchema.optional(),
});

export const updateClientSchema = z.object({
  companyName: z
    .string()
    .trim()
    .min(2, "Company name must be at least 2 characters.")
    .max(200),
  clientType: clientTypeSchema,
  country: z.string().trim().min(2, "Country is required.").max(100),
  industry: optionalShortText(120),
  website: optionalWebsiteSchema,
  notes: optionalShortText(2000),
  status: clientStatusSchema,
});

export const queryListQuerySchema = paginationSchema.extend({
  search: z.string().trim().max(120).optional(),
  status: queryStatusSchema.optional(),
  leadSourceId: idSchema.optional(),
  sourceProfileName: z.string().trim().max(120).optional(),
  clientId: idSchema.optional(),
  assignedEmployeeId: idSchema.optional(),
});

export const createQuerySchema = z.object({
  clientId: idSchema,
  clientContactId: z
    .union([idSchema, z.literal(""), z.null(), z.undefined()])
    .transform((v) => (typeof v === "string" && v.length > 0 ? v : null))
    .optional(),
  leadSourceId: idSchema,
  sourceProfileName: optionalShortText(120),
  subject: z
    .string()
    .trim()
    .min(3, "Query subject must be at least 3 characters.")
    .max(255),
  requirements: z
    .string()
    .trim()
    .min(5, "Client requirements must be at least 5 characters.")
    .max(5000),
  estimatedBudget: z.coerce
    .number()
    .finite()
    .min(0, "Estimated budget cannot be negative.")
    .max(100_000_000)
    .default(0),
  currency: currencySchema,
  serviceIds: z
    .array(idSchema)
    .min(1, "Select at least one requested service.")
    .transform((ids) => Array.from(new Set(ids))),
  receivedAt: optionalDateInput,
  nextFollowUpAt: optionalDateInput,
});

export const updateQuerySchema = z.object({
  clientContactId: z
    .union([idSchema, z.literal(""), z.null(), z.undefined()])
    .transform((v) => (typeof v === "string" && v.length > 0 ? v : null))
    .optional(),
  leadSourceId: idSchema,
  sourceProfileName: optionalShortText(120),
  subject: z
    .string()
    .trim()
    .min(3, "Query subject must be at least 3 characters.")
    .max(255),
  requirements: z
    .string()
    .trim()
    .min(5, "Client requirements must be at least 5 characters.")
    .max(5000),
  estimatedBudget: z.coerce
    .number()
    .finite()
    .min(0, "Estimated budget cannot be negative.")
    .max(100_000_000),
  currency: currencySchema,
  serviceIds: z
    .array(idSchema)
    .min(1, "Select at least one requested service.")
    .transform((ids) => Array.from(new Set(ids))),
  nextFollowUpAt: optionalDateInput,
});

export const assignQuerySalesSchema = z.object({
  employeeId: idSchema,
  notes: optionalShortText(500),
});

export const updateQuerySourceProfileSchema = z.object({
  sourceProfileName: z
    .string()
    .trim()
    .min(2, "Profile name must be at least 2 characters.")
    .max(120, "Profile name must not exceed 120 characters."),
});

export const transitionQueryStatusSchema = z.object({
  status: queryStatusSchema,
  reason: optionalShortText(500),
  qualifiedAt: optionalDateInput,
});

export type ClientListQueryInput = z.input<typeof clientListQuerySchema>;
export type CreateClientInput = z.input<typeof createClientSchema>;
export type UpdateClientInput = z.input<typeof updateClientSchema>;
export type CreateClientContactInput = z.input<typeof createClientContactInputSchema>;
export type UpdateClientContactInput = z.input<typeof updateClientContactInputSchema>;
export type QueryListQueryInput = z.input<typeof queryListQuerySchema>;
export type CreateQueryInput = z.input<typeof createQuerySchema>;
export type UpdateQueryInput = z.input<typeof updateQuerySchema>;
export type AssignQuerySalesInput = z.input<typeof assignQuerySalesSchema>;
export type UpdateQuerySourceProfileInput = z.input<typeof updateQuerySourceProfileSchema>;
export type TransitionQueryStatusInput = z.input<typeof transitionQueryStatusSchema>;
