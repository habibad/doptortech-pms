export {
  COMMUNICATION_CHANNELS,
  COMMUNICATION_DIRECTIONS,
  convertQueryToDealSchema,
  createProposalSchema,
  createSalesActivitySchema,
  DEAL_OUTCOME_INPUT_STATUSES,
  DEAL_STATUSES,
  dealListQuerySchema,
  PROPOSAL_STATUSES,
  proposalItemInputSchema,
  proposalListQuerySchema,
  recordNegotiationSchema,
  salesActivityListQuerySchema,
  updateDealOutcomeSchema,
  updateProposalSchema,
  type ConvertQueryToDealInput,
  type CreateProposalInput,
  type CreateSalesActivityInput,
  type DealListQueryInput,
  type ProposalListQueryInput,
  type RecordNegotiationInput,
  type SalesActivityListQueryInput,
  type UpdateDealOutcomeInput,
  type UpdateProposalInput,
} from "./validators/sales.validators";

export type {
  DealServiceDto,
  DealSummaryDto,
  ProposalItemDto,
  ProposalSummaryDto,
  SalesActivityDto,
} from "./types/sales.types";

export const SALES_MODULE = {
  id: "sales",
  name: "Sales Management",
  status: "stage_2_4_a",
} as const;
