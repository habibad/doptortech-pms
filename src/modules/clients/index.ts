export {
  ALL_QUERY_STATUSES,
  CLIENT_STATUS_LABELS,
  CLIENT_TYPE_LABELS,
  DEAL_STATUS_LABELS,
  getAllowedNextQueryStatuses,
  isValidProposalStatusTransition,
  isValidQueryStatusTransition,
  PROPOSAL_STATUS_LABELS,
  PROPOSAL_STATUS_TRANSITIONS,
  QUERY_STATUS_LABELS,
  QUERY_STATUS_TRANSITIONS,
} from "./validators/crm-lifecycle";

export {
  assignQuerySalesSchema,
  CLIENT_STATUSES,
  CLIENT_TYPES,
  clientListQuerySchema,
  clientStatusSchema,
  clientTypeSchema,
  createClientContactInputSchema,
  createClientSchema,
  createQuerySchema,
  queryListQuerySchema,
  queryStatusSchema,
  transitionQueryStatusSchema,
  updateClientContactInputSchema,
  updateClientSchema,
  updateQuerySchema,
  type AssignQuerySalesInput,
  type ClientListQueryInput,
  type CreateClientContactInput,
  type CreateClientInput,
  type CreateQueryInput,
  type QueryListQueryInput,
  type TransitionQueryStatusInput,
  type UpdateClientContactInput,
  type UpdateClientInput,
  type UpdateQueryInput,
} from "./validators/crm.validators";

export type {
  ClientContactDto,
  ClientDetailDto,
  ClientSummaryDto,
  QueryActivityDto,
  QueryAssignmentHistoryDto,
  QueryDetailDto,
  QueryMetadataDto,
  QueryNegotiationDto,
  QuerySummaryDto,
} from "./types/crm.types";

export const CLIENTS_MODULE = {
  id: "clients",
  name: "Client & Query Management",
  status: "stage_2_4_a",
} as const;
