import type { Deal } from "./types";

export const DEALS: Deal[] = [
  {
    id: "deal-301",
    dealCode: "DEAL-2026-301",
    queryId: "qry-101",
    clientId: "cli-nova",
    acceptedProposalId: "prp-201",
    confirmedBudget: 48000,
    currency: "USD",
    agreedServices: ["Web Application", "UI/UX Design", "Cloud & DevOps"],
    status: "Launched",
    confirmedAt: "2026-08-29",
    projectId: "prj-nova",
    serviceItems: [
      {
        id: "ds-301-1",
        service: "UI/UX Design",
        agreedScope: "Patient & clinician flows + WCAG AA accessible component tokens",
        agreedAmount: 9500,
      },
      {
        id: "ds-301-2",
        service: "Web Application",
        agreedScope: "Next.js portal, RBAC clinician review, encrypted lab PDF downloads",
        agreedAmount: 31500,
      },
      {
        id: "ds-301-3",
        service: "Cloud & DevOps",
        agreedScope: "CI/CD pipeline, PostgreSQL automated backups, observability",
        agreedAmount: 7000,
      },
    ],
  },
  {
    id: "deal-302",
    dealCode: "DEAL-2026-302",
    queryId: "qry-102",
    clientId: "cli-meridian",
    acceptedProposalId: "prp-202",
    confirmedBudget: 36500,
    currency: "USD",
    agreedServices: ["Web Application", "API Integration"],
    status: "Launched",
    confirmedAt: "2026-09-17",
    projectId: "prj-meridian",
    serviceItems: [
      {
        id: "ds-302-1",
        service: "Web Application",
        agreedScope: "Dispatcher dashboard, POD workflow, carrier settlement center",
        agreedAmount: 24500,
      },
      {
        id: "ds-302-2",
        service: "API Integration",
        agreedScope: "EDI 214 real-time webhook consumer and ERP ledger sync",
        agreedAmount: 12000,
      },
    ],
  },
  {
    id: "deal-303",
    dealCode: "DEAL-2026-303",
    queryId: "qry-103",
    clientId: "cli-kestrel",
    acceptedProposalId: "prp-203",
    confirmedBudget: 29000,
    currency: "USD",
    agreedServices: ["Web Application", "Data Visualization"],
    status: "Launched",
    confirmedAt: "2026-10-02",
    projectId: "prj-kestrel",
    serviceItems: [
      {
        id: "ds-303-1",
        service: "Web Application",
        agreedScope: "Treasury approval matrix & multi-entity authentication",
        agreedAmount: 19000,
      },
      {
        id: "ds-303-2",
        service: "Data Visualization",
        agreedScope: "Cashflow forecasting widgets & automated PDF board packs",
        agreedAmount: 10000,
      },
    ],
  },
  {
    id: "deal-304",
    dealCode: "DEAL-2026-304",
    queryId: "qry-104",
    clientId: "cli-veloce",
    acceptedProposalId: "prp-204",
    confirmedBudget: 41000,
    currency: "EUR",
    agreedServices: ["Web Application", "UI/UX Design", "API Integration"],
    status: "Confirmed",
    confirmedAt: "2026-12-07",
    serviceItems: [
      {
        id: "ds-304-1",
        service: "UI/UX Design",
        agreedScope: "Fleet telemetry UI & partner billing console screens",
        agreedAmount: 8000,
      },
      {
        id: "ds-304-2",
        service: "Web Application",
        agreedScope: "Partner self-service dashboard and usage export flows",
        agreedAmount: 23000,
      },
      {
        id: "ds-304-3",
        service: "API Integration",
        agreedScope: "Telemetry ingestion webhook & Stripe billing synchronization",
        agreedAmount: 10000,
      },
    ],
  },
];

export function getDealById(id: string): Deal | undefined {
  return DEALS.find((deal) => deal.id === id);
}
