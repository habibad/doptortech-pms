import type {
  CancellationApprovalStatus,
  ProjectStatus,
  RefundStatus,
  ResponsibilityAllocationStatus,
} from "@/generated/prisma/enums";

export interface ResponsibilityAllocationDto {
  id: string;
  employeeId: string;
  employeeName: string;
  employeeEmail: string;
  designation: string;
  responsibilityShare: string;
  justification: string;
  status: ResponsibilityAllocationStatus;
  reviewedAt: string | null;
  reviewedByName: string | null;
}

export interface ResponsibilityAllocationHistoryDto {
  id: string;
  employeeId: string | null;
  action: string;
  oldShare: string | null;
  newShare: string | null;
  justification: string;
  changedByName: string;
  changedByDesignation: string;
  createdAt: string;
}

export interface CancellationSummaryDto {
  id: string;
  cancellationCode: string;
  projectId: string;
  projectCode: string;
  projectTitle: string;
  projectStatus: ProjectStatus;
  clientId: string;
  clientName: string;
  reasonId: string;
  reasonCode: string;
  reasonName: string;
  cancellationDetails: string;
  evidenceReference: string | null;
  rejectionReason: string | null;
  originalProjectValue: string;
  approvedRefundAmount: string;
  totalProcessedRefund: string;
  totalReservedRefund: string;
  remainingRefundableAmount: string;
  currency: string;
  approvalStatus: CancellationApprovalStatus;
  requestedById: string;
  requestedByName: string;
  approvedById: string | null;
  approvedByName: string | null;
  rejectedById: string | null;
  rejectedByName: string | null;
  requestedAt: string;
  approvedAt: string | null;
  rejectedAt: string | null;
  cancelledAt: string | null;
  totalResponsibilityShare: string;
  allocations: ResponsibilityAllocationDto[];
  refundsCount: number;
}

export interface CancellationDetailDto extends CancellationSummaryDto {
  refunds: Array<{
    id: string;
    refundCode: string;
    refundAmount: string;
    currency: string;
    refundPercentage: string;
    status: RefundStatus;
    paymentMethod: string | null;
    paymentReference: string | null;
    processedAt: string | null;
    createdAt: string;
  }>;
  allocationHistory: ResponsibilityAllocationHistoryDto[];
}

export interface CancellationMetadataDto {
  reasons: Array<{ id: string; reasonCode: string; reasonName: string }>;
  eligibleProjects: Array<{
    id: string;
    projectCode: string;
    title: string;
    budget: string;
    currency: string;
    status: ProjectStatus;
    clientName: string;
  }>;
  employees: Array<{
    id: string;
    name: string;
    email: string;
    designation: string;
  }>;
}
