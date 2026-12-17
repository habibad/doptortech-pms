import type { RefundStatus } from "@/generated/prisma/enums";

export interface RefundTransactionEventDto {
  id: string;
  eventType: string;
  amount: string;
  currency: string;
  paymentMethod: string | null;
  paymentReference: string | null;
  notes: string | null;
  actorName: string;
  actorDesignation: string;
  createdAt: string;
}

export interface RefundDto {
  id: string;
  refundCode: string;
  cancellationId: string;
  cancellationCode: string;
  projectId: string;
  projectCode: string;
  projectTitle: string;
  clientId: string;
  clientName: string;
  approvedCancellationRefundLimit: string;
  originalProjectValue: string;
  refundAmount: string;
  currency: string;
  refundPercentage: string;
  refundReason: string | null;
  paymentMethod: string | null;
  paymentReference: string | null;
  failureReason: string | null;
  rejectionReason: string | null;
  status: RefundStatus;
  requestedByName: string | null;
  approvedByName: string | null;
  processedByName: string | null;
  approvedAt: string | null;
  processedAt: string | null;
  createdAt: string;
  events: RefundTransactionEventDto[];
}

export interface RefundMetadataDto {
  eligibleCancellations: Array<{
    id: string;
    cancellationCode: string;
    projectId: string;
    projectCode: string;
    projectTitle: string;
    clientName: string;
    originalProjectValue: string;
    approvedRefundAmount: string;
    reservedOrProcessedRefundAmount: string;
    processedRefundAmount: string;
    remainingRefundableAmount: string;
    currency: string;
  }>;
}
