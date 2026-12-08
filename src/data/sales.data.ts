import type { ClientInteraction, DeveloperUpdate, SalesUpdate } from "./types";

export const CLIENT_INTERACTIONS: ClientInteraction[] = [
  {
    id: "int-501",
    projectId: "prj-nova",
    clientId: "cli-nova",
    clientContactName: "Dr. Elena Vance",
    handledById: "emp-sarah",
    channel: "Zoom",
    direction: "Outbound",
    subject: "Weekly Milestone 2 UAT Alignment & Compliance Export",
    summary:
      "Walked Dr. Vance through staging clinician review drawer. Confirmed CSV compliance export will be delivered in Milestone 3 without deadline impact.",
    occurredAt: "2026-12-07T15:00:00Z",
    nextFollowUpAt: "2026-12-10",
    followUpStatus: "Scheduled",
  },
  {
    id: "int-502",
    projectId: "prj-meridian",
    clientId: "cli-meridian",
    clientContactName: "Daniel Mercer",
    handledById: "emp-sarah",
    channel: "Slack",
    direction: "Inbound",
    subject: "EDI Sandbox Certificate Renewal Request",
    summary:
      "Daniel confirmed Meridian IT is issuing a renewed sandbox TLS certificate within 24 hours so engineering can unblock EDI retry tests.",
    occurredAt: "2026-12-07T17:10:00Z",
    nextFollowUpAt: "2026-12-08",
    followUpStatus: "Overdue",
  },
  {
    id: "int-503",
    projectId: "prj-kestrel",
    clientId: "cli-kestrel",
    clientContactName: "Rachel Tan",
    handledById: "emp-nabila",
    channel: "Email",
    direction: "Inbound",
    subject: "Board Reporting Pack Staging Review Feedback",
    summary:
      "Rachel reviewed M2 deliverable and requested minor header alignment on the multi-currency FX summary page prior to December 19 board demo.",
    occurredAt: "2026-12-06T10:30:00Z",
    nextFollowUpAt: "2026-12-12",
    followUpStatus: "Scheduled",
  },
  {
    id: "int-504",
    queryId: "qry-104",
    clientId: "cli-veloce",
    clientContactName: "Lukas Weber",
    handledById: "emp-sarah",
    channel: "Email",
    direction: "Outbound",
    subject: "Revised 3-Milestone Proposal Follow-up",
    summary:
      "Shared updated commercial schedule and clarified telemetry ingestion SLA terms for legal sign-off.",
    occurredAt: "2026-12-05T14:20:00Z",
    nextFollowUpAt: "2026-12-11",
    followUpStatus: "Scheduled",
  },
  {
    id: "int-505",
    projectId: "prj-atlas",
    clientId: "cli-atlas",
    clientContactName: "Liam O'Connor",
    handledById: "emp-sarah",
    channel: "Phone",
    direction: "Outbound",
    subject: "Bi-weekly On-Hold Check-In",
    summary:
      "Liam confirmed curriculum committee meets next week and will confirm January resumption window.",
    occurredAt: "2026-12-02T07:45:00Z",
    followUpStatus: "Completed",
  },
];

export const SALES_UPDATES: SalesUpdate[] = [
  {
    id: "su-601",
    projectId: "prj-nova",
    authorId: "emp-sarah",
    updateDate: "2026-12-07",
    clientCommunicationSummary:
      "Client approved staging UI for clinician diagnostic sign-off during Tuesday Zoom sync.",
    newClientRequirements:
      "Add clinic filter dropdown on the upcoming M3 CSV compliance export modal.",
    nextFollowUpDate: "2026-12-10",
    pendingActions: "Confirm SSO metadata XML receipt from Marcus Sterling.",
    visibility: "Client-Facing Summary",
  },
  {
    id: "su-602",
    projectId: "prj-meridian",
    authorId: "emp-sarah",
    updateDate: "2026-12-07",
    clientCommunicationSummary:
      "Escalated expired EDI sandbox certificate to Daniel Mercer via Slack.",
    newClientRequirements: "None — scope locked for holiday freeze.",
    nextFollowUpDate: "2026-12-09",
    pendingActions: "Collect renewed .pem sandbox certificate and forward to PM Tanvir Ahmed.",
    visibility: "Internal",
  },
  {
    id: "su-603",
    projectId: "prj-kestrel",
    authorId: "emp-nabila",
    updateDate: "2026-12-06",
    clientCommunicationSummary:
      "Rachel Tan confirmed positive stakeholder reaction to cashflow forecast visualizations.",
    newClientRequirements: "Include 4-decimal FX footer note on exported PDF pages.",
    nextFollowUpDate: "2026-12-12",
    pendingActions: "Schedule final delivery confirmation call after M2 approval.",
    visibility: "Client-Facing Summary",
  },
];

export const DEVELOPER_UPDATES: DeveloperUpdate[] = [
  {
    id: "du-701",
    projectId: "prj-nova",
    authorId: "emp-fahim",
    updateDate: "2026-12-08",
    technicalProgress: "75% complete on M2 signed lab PDF streaming & clinician audit hooks.",
    completedWork: "Implemented short-lived HMAC token verification and role guard tests.",
    currentBlockers: "None.",
    pendingWork: "Complete 15MB PDF streaming memory benchmark and hand over for internal review.",
    supportRequired: "PM sign-off on streaming timeout threshold (30s).",
    hasBlocker: false,
  },
  {
    id: "du-702",
    projectId: "prj-meridian",
    authorId: "emp-saif",
    updateDate: "2026-12-07",
    technicalProgress: "Carrier settlement batch CSV & ERP reconciliation module approved.",
    completedWork: "Completed POD-verified payout guardrails and idempotency keys.",
    currentBlockers: "EDI 214 retry queue integration blocked by expired client sandbox TLS cert.",
    pendingWork: "Run end-to-end EDI webhook retry suite once new cert arrives.",
    supportRequired: "Sales follow-up with Meridian IT for sandbox certificate renewal.",
    hasBlocker: true,
  },
  {
    id: "du-703",
    projectId: "prj-kestrel",
    authorId: "emp-fahim",
    updateDate: "2026-12-06",
    technicalProgress: "92% complete on Board Reporting Pack PDF exporter.",
    completedWork: "Built multi-currency FX snapshot renderer and pagination break rules.",
    currentBlockers: "None.",
    pendingWork: "Add 4-decimal FX footer disclaimer requested in client review.",
    supportRequired: "Client review confirmation on updated PDF sample.",
    hasBlocker: false,
  },
];

export function getInteractionById(id: string): ClientInteraction | undefined {
  return CLIENT_INTERACTIONS.find((item) => item.id === id);
}
