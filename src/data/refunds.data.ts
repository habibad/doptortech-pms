import type { RefundRecord } from "./types";

export const REFUNDS: RefundRecord[] = [
  {
    id: "ref-001",
    refundCode: "REF-2026-001",
    cancellationId: "can-001",
    projectId: "prj-veloce",
    refundAmount: 7200,
    currency: "USD",
    refundPercentage: 45,
    paymentReference: "WIRE-DE-994821",
    status: "Processed",
    processedById: "emp-anik",
    processedAt: "2026-10-30",
  },
  {
    id: "ref-002",
    refundCode: "REF-2026-002",
    cancellationId: "can-002",
    projectId: "prj-atlas",
    refundAmount: 5850,
    currency: "USD",
    refundPercentage: 30,
    paymentReference: "PENDING-APPROVAL",
    status: "Under Review",
  },
];
