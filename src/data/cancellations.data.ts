import type { ProjectCancellation } from "./types";

export const PROJECT_CANCELLATIONS: ProjectCancellation[] = [
  {
    id: "can-001",
    cancellationCode: "CAN-2026-001",
    projectId: "prj-veloce",
    reasonCode: "CLIENT_STRATEGY_PIVOT",
    reasonName: "Client Strategy / Acquisition Pivot",
    cancellationDetails:
      "Veloce Mobility Partners acquired an in-house telemetry vendor and requested mutual termination after Milestone 1 discovery.",
    requestedById: "emp-tanvir",
    approvedById: "emp-anik",
    approvalStatus: "Approved",
    originalProjectValue: 16000,
    currency: "USD",
    refundStatus: "Processed",
    requestedAt: "2026-10-25",
    approvedAt: "2026-10-27",
    cancelledAt: "2026-10-28",
    allocations: [
      {
        id: "ra-001-1",
        employeeId: "emp-tanvir",
        responsibilityShare: 35,
        justification:
          "Milestone scope expectations could have been surfaced earlier during initial kick-off alignment (KPI impact review only; not a salary deduction).",
        status: "Approved",
        reviewedById: "emp-anik",
        reviewedAt: "2026-10-27",
      },
      {
        id: "ra-001-2",
        employeeId: "emp-sarah",
        responsibilityShare: 45,
        justification:
          "Client M&A risk indicators were noted in early discovery notes without escalation to PMO.",
        status: "Approved",
        reviewedById: "emp-anik",
        reviewedAt: "2026-10-27",
      },
      {
        id: "ra-001-3",
        employeeId: "emp-rafiul",
        responsibilityShare: 20,
        justification:
          "Initial connector prototype missed the client's revised ingestion benchmark deadline by 3 days.",
        status: "Approved",
        reviewedById: "emp-anik",
        reviewedAt: "2026-10-27",
      },
    ],
  },
  {
    id: "can-002",
    cancellationCode: "CAN-2026-002",
    projectId: "prj-atlas",
    reasonCode: "CLIENT_BUDGET_FREEZE",
    reasonName: "Pending Client Restructuring Review",
    cancellationDetails:
      "Preventive cancellation & partial refund assessment requested while Atlas EdTech evaluates Q1 curriculum restructuring.",
    requestedById: "emp-masrafee",
    approvalStatus: "Pending Admin Approval",
    originalProjectValue: 19500,
    currency: "USD",
    refundStatus: "Pending",
    requestedAt: "2026-12-05",
    allocations: [
      {
        id: "ra-002-1",
        employeeId: "emp-sarah",
        responsibilityShare: 50,
        justification:
          "Client budget freeze risk flagged during proposal negotiation; awaiting CEO sign-off.",
        status: "Pending Review",
      },
      {
        id: "ra-002-2",
        employeeId: "emp-tanvir",
        responsibilityShare: 50,
        justification:
          "Delivery timeline buffer assessment pending Admin/CEO review.",
        status: "Pending Review",
      },
    ],
  },
];

export function getCancellationById(id: string): ProjectCancellation | undefined {
  return PROJECT_CANCELLATIONS.find((item) => item.id === id);
}
