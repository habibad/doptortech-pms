import type { Proposal } from "./types";

export const PROPOSALS: Proposal[] = [
  {
    id: "prp-201",
    proposalCode: "PRP-2026-201",
    queryId: "qry-101",
    clientId: "cli-nova",
    createdById: "emp-sarah",
    services: ["Web Application", "UI/UX Design", "Cloud & DevOps"],
    scopeSummary:
      "Design and build GDPR-compliant Patient Intake & Diagnostic Result Portal with SSO, audit logs, and automated PDF delivery.",
    totalAmount: 48000,
    currency: "USD",
    status: "Accepted",
    sentAt: "2026-08-23",
    acceptedAt: "2026-08-28",
    items: [
      {
        id: "pi-201-1",
        service: "UI/UX Design",
        scopeDescription: "Patient & Clinician design system, Figma flows, WCAG AA accessibility audit.",
        amount: 9500,
      },
      {
        id: "pi-201-2",
        service: "Web Application",
        scopeDescription: "Next.js portal, RBAC clinician review queue, encrypted report downloads.",
        amount: 31500,
      },
      {
        id: "pi-201-3",
        service: "Cloud & DevOps",
        scopeDescription: "Staging/production CI/CD, PostgreSQL backup policy, and monitoring.",
        amount: 7000,
      },
    ],
  },
  {
    id: "prp-202",
    proposalCode: "PRP-2026-202",
    queryId: "qry-102",
    clientId: "cli-meridian",
    createdById: "emp-sarah",
    services: ["Web Application", "API Integration"],
    scopeSummary:
      "Carrier Dispatch Hub with real-time shipment tracking, POD ingestion, and automated billing reconciliation.",
    totalAmount: 36500,
    currency: "USD",
    status: "Accepted",
    sentAt: "2026-09-10",
    acceptedAt: "2026-09-16",
    items: [
      {
        id: "pi-202-1",
        service: "Web Application",
        scopeDescription: "Dispatcher console, exception queue, and carrier settlement ledger.",
        amount: 24500,
      },
      {
        id: "pi-202-2",
        service: "API Integration",
        scopeDescription: "EDI 214 webhook ingestion and ERP invoice sync.",
        amount: 12000,
      },
    ],
  },
  {
    id: "prp-203",
    proposalCode: "PRP-2026-203",
    queryId: "qry-103",
    clientId: "cli-kestrel",
    createdById: "emp-sarah",
    services: ["Web Application", "Data Visualization"],
    scopeSummary:
      "Multi-currency Treasury Analytics workspace with board pack export and approval workflows.",
    totalAmount: 29000,
    currency: "USD",
    status: "Accepted",
    sentAt: "2026-09-26",
    acceptedAt: "2026-10-01",
    items: [
      {
        id: "pi-203-1",
        service: "Web Application",
        scopeDescription: "Role-gated approval center and multi-entity ledger connector.",
        amount: 19000,
      },
      {
        id: "pi-203-2",
        service: "Data Visualization",
        scopeDescription: "Cashflow forecasting charts and scheduled PDF report packs.",
        amount: 10000,
      },
    ],
  },
  {
    id: "prp-204",
    proposalCode: "PRP-2026-204",
    queryId: "qry-104",
    clientId: "cli-veloce",
    createdById: "emp-sarah",
    services: ["Web Application", "UI/UX Design", "API Integration"],
    scopeSummary:
      "EV Fleet Telemetry & Partner Billing Portal with automated usage thresholds and invoice webhooks.",
    totalAmount: 41000,
    currency: "EUR",
    status: "Under Review",
    sentAt: "2026-12-05",
    items: [
      {
        id: "pi-204-1",
        service: "UI/UX Design",
        scopeDescription: "Fleet telemetry map & billing console UI kit.",
        amount: 8000,
      },
      {
        id: "pi-204-2",
        service: "Web Application",
        scopeDescription: "Partner self-service dashboard and billing exports.",
        amount: 23000,
      },
      {
        id: "pi-204-3",
        service: "API Integration",
        scopeDescription: "MQTT telemetry ingestion bridge and Stripe billing sync.",
        amount: 10000,
      },
    ],
  },
  {
    id: "prp-205",
    proposalCode: "PRP-2026-205",
    queryId: "qry-105",
    clientId: "cli-solaris",
    createdById: "emp-sarah",
    services: ["API Integration", "Web Application"],
    scopeSummary:
      "Tiered customer loyalty points engine and omnichannel gift card redemption microservice.",
    totalAmount: 18500,
    currency: "USD",
    status: "Sent",
    sentAt: "2026-12-06",
    items: [
      {
        id: "pi-205-1",
        service: "API Integration",
        scopeDescription: "POS + web checkout redemption webhooks and ledger endpoints.",
        amount: 11500,
      },
      {
        id: "pi-205-2",
        service: "Web Application",
        scopeDescription: "Merchant campaign rules UI and customer balance widget.",
        amount: 7000,
      },
    ],
  },
];
