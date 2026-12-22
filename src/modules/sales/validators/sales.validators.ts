import { z } from "zod";
import type {
  CommunicationChannel,
  CommunicationDirection,
  DealStatus,
  ProposalStatus,
} from "@/generated/prisma/enums";
import { idSchema, paginationSchema } from "@/lib/validations/common";

export const PROPOSAL_STATUSES = [
  "DRAFT",
  "SENT",
  "UNDER_REVIEW",
  "ACCEPTED",
  "DECLINED",
] as const satisfies readonly ProposalStatus[];

export const DEAL_OUTCOME_INPUT_STATUSES = [
  "CONFIRMED",
  "LOST",
] as const;

export const DEAL_STATUSES = [
  "CONFIRMED",
  "LAUNCHED",
  "PENDING_SCOPE",
  "CANCELLED",
  "LOST",
] as const satisfies readonly DealStatus[];

export const COMMUNICATION_CHANNELS = [
  "EMAIL",
  "WHATSAPP",
  "SLACK",
  "ZOOM",
  "PHONE",
  "UPWORK",
  "MEETING",
  "OTHER",
] as const satisfies readonly CommunicationChannel[];

export const COMMUNICATION_DIRECTIONS = [
  "INBOUND",
  "OUTBOUND",
] as const satisfies readonly CommunicationDirection[];

const baseCurrencySchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{3}$/, "Currency must be a 3-letter ISO code.");

const currencySchema = baseCurrencySchema.default("USD");

const optionalShortText = (maxLen: number) =>
  z
    .string()
    .trim()
    .max(maxLen, `Text must not exceed ${maxLen} characters.`)
    .nullable()
    .optional()
    .transform((v) => {
      if (v === undefined) return undefined;
      return v && v.length > 0 ? v : null;
    });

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

export const proposalItemInputSchema = z.object({
  serviceId: idSchema,
  scopeDescription: z
    .string()
    .trim()
    .min(3, "Service scope description is required.")
    .max(2000),
  amount: z.coerce
    .number()
    .finite()
    .min(0, "Item amount cannot be negative.")
    .max(100_000_000),
});

export const proposalListQuerySchema = paginationSchema.extend({
  search: z.string().trim().max(120).optional(),
  status: z.enum(PROPOSAL_STATUSES).optional(),
  queryId: idSchema.optional(),
});

export const createProposalSchema = z.object({
  queryId: idSchema,
  scopeSummary: optionalShortText(3000),
  currency: currencySchema,
  validUntil: optionalDateSchema,
  notes: optionalShortText(2000),
  sendImmediately: z.boolean().default(false),
  items: z
    .array(proposalItemInputSchema)
    .min(1, "Add at least one service line item to the proposal.")
    .max(25),
});

export const updateProposalSchema = z.object({
  status: z.enum(PROPOSAL_STATUSES).optional(),
  scopeSummary: optionalShortText(3000),
  currency: baseCurrencySchema.optional(),
  validUntil: optionalDateSchema,
  notes: optionalShortText(2000),
  items: z.array(proposalItemInputSchema).min(1).max(25).optional(),
});

export const recordNegotiationSchema = z.object({
  proposalId: z
    .union([idSchema, z.literal(""), z.null(), z.undefined()])
    .transform((v) => (typeof v === "string" && v.length > 0 ? v : null))
    .optional(),
  previousAmount: z
    .union([z.literal(""), z.null(), z.undefined(), z.coerce.number().finite().min(0).max(100_000_000)])
    .transform((v) => (typeof v === "number" ? v : null))
    .optional(),
  revisedAmount: z
    .union([z.literal(""), z.null(), z.undefined(), z.coerce.number().finite().min(0).max(100_000_000)])
    .transform((v) => (typeof v === "number" ? v : null))
    .optional(),
  currency: currencySchema,
  scopeNotes: optionalShortText(3000),
  discussionSummary: z
    .string()
    .trim()
    .min(3, "Negotiation discussion summary is required.")
    .max(4000),
  agreedTerms: optionalShortText(3000),
  advanceQueryToNegotiation: z.boolean().default(true),
});

export const dealListQuerySchema = paginationSchema.extend({
  search: z.string().trim().max(120).optional(),
  status: z.enum(DEAL_STATUSES).optional(),
});

export const convertQueryToDealSchema = z
  .object({
    queryId: idSchema,
    outcome: z.enum(DEAL_OUTCOME_INPUT_STATUSES).default("CONFIRMED"),
    acceptedProposalId: z
      .union([idSchema, z.literal(""), z.null(), z.undefined()])
      .transform((v) => (typeof v === "string" && v.length > 0 ? v : null))
      .optional(),
    confirmedBudget: z.coerce
      .number()
      .finite()
      .min(0, "Deal value cannot be negative.")
      .max(100_000_000)
      .optional(),
    currency: currencySchema,
    confirmedAt: optionalDateSchema,
    notes: optionalShortText(2000),
    lossReason: optionalShortText(2000),
    services: z
      .array(
        z.object({
          serviceId: idSchema,
          agreedScope: z.string().trim().min(2).max(2000),
          agreedAmount: z.coerce.number().finite().min(0).max(100_000_000),
        }),
      )
      .optional(),
  })
  .superRefine((data, ctx) => {
    if (data.outcome === "CONFIRMED" && !data.acceptedProposalId) {
      ctx.addIssue({
        code: "custom",
        message: "An accepted or active proposal must be selected to confirm a deal.",
        path: ["acceptedProposalId"],
      });
    }
    if (data.outcome === "LOST" && !data.lossReason) {
      ctx.addIssue({
        code: "custom",
        message: "Please provide a loss reason when recording a LOST deal outcome.",
        path: ["lossReason"],
      });
    }
  });

export const updateDealOutcomeSchema = z.object({
  status: z.enum(["CONFIRMED", "PENDING_SCOPE", "CANCELLED", "LOST"]),
  notes: optionalShortText(2000),
  lossReason: optionalShortText(2000),
});

export const salesActivityListQuerySchema = paginationSchema.extend({
  search: z.string().trim().max(120).optional(),
  clientId: idSchema.optional(),
  queryId: idSchema.optional(),
  handledById: idSchema.optional(),
  channel: z.enum(COMMUNICATION_CHANNELS).optional(),
});

export const createSalesActivitySchema = z.object({
  queryId: idSchema,
  clientContactId: z
    .union([idSchema, z.literal(""), z.null(), z.undefined()])
    .transform((v) => (typeof v === "string" && v.length > 0 ? v : null))
    .optional(),
  channel: z.enum(COMMUNICATION_CHANNELS),
  direction: z.enum(COMMUNICATION_DIRECTIONS).default("OUTBOUND"),
  subject: z.string().trim().min(2, "Subject is required.").max(255),
  summary: z.string().trim().min(3, "Interaction summary is required.").max(4000),
  occurredAt: optionalDateSchema,
  nextFollowUpAt: optionalDateSchema,
});

export type ProposalListQueryInput = z.input<typeof proposalListQuerySchema>;
export type CreateProposalInput = z.input<typeof createProposalSchema>;
export type UpdateProposalInput = z.input<typeof updateProposalSchema>;
export type RecordNegotiationInput = z.input<typeof recordNegotiationSchema>;
export type DealListQueryInput = z.input<typeof dealListQuerySchema>;
export type ConvertQueryToDealInput = z.input<typeof convertQueryToDealSchema>;
export type UpdateDealOutcomeInput = z.input<typeof updateDealOutcomeSchema>;
export type SalesActivityListQueryInput = z.input<typeof salesActivityListQuerySchema>;
export type CreateSalesActivityInput = z.input<typeof createSalesActivitySchema>;
