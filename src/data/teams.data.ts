import type { AgencyTeam } from "./types";

export const AGENCY_TEAMS: AgencyTeam[] = [
  {
    id: "team-web-core",
    name: "Core Web Engineering",
    department: "Engineering",
    serviceFocus: "Full-Stack SaaS & Enterprise Portals",
    description:
      "Primary engineering pod handling Next.js platforms, API integrations, and production deployments. Organizational grouping only; project assignments remain governed by the Project Manager.",
    memberIds: ["emp-fahim", "emp-saif", "emp-rafiul"],
    projectIds: ["prj-nova", "prj-meridian", "prj-veloce"],
    recentActivity: "Submitted Milestone 2 deliverable for NovaHealth Patient Portal",
  },
  {
    id: "team-delivery-pmo",
    name: "Delivery Governance & PMO",
    department: "Project Delivery",
    serviceFocus: "Launch Readiness, Milestones & Client Acceptance",
    description:
      "Coordinates confirmed deal launches, milestone tracking, and cross-functional communication.",
    memberIds: ["emp-masrafee", "emp-tanvir"],
    projectIds: ["prj-nova", "prj-meridian", "prj-kestrel", "prj-atlas", "prj-solaris"],
    recentActivity: "Approved revised milestone schedule for Meridian Logistics Hub",
  },
  {
    id: "team-sales-growth",
    name: "Client Growth & Account Sales",
    department: "Sales & Growth",
    serviceFocus: "Query Qualification, Proposals & Shift Handovers",
    description:
      "Manages incoming client queries, commercial proposals, deal confirmations, and continuous client follow-up across shifts.",
    memberIds: ["emp-nabila", "emp-sarah"],
    projectIds: ["prj-nova", "prj-meridian", "prj-kestrel", "prj-atlas"],
    recentActivity: "Completed shift handover summary for Kestrel FinTech Analytics",
  },
  {
    id: "team-commerce-labs",
    name: "Commerce & Automation Pod",
    department: "Engineering",
    serviceFocus: "Headless Commerce, Billing & Analytics Integrations",
    description:
      "Specialized engineering contributors assigned by Project Managers to high-velocity commerce and reporting projects.",
    memberIds: ["emp-fahim", "emp-rafiul"],
    projectIds: ["prj-kestrel", "prj-solaris"],
    recentActivity: "Resolved Stripe webhook reconciliation blocker on Solaris Retail",
  },
];

export function getTeamById(id: string): AgencyTeam | undefined {
  return AGENCY_TEAMS.find((team) => team.id === id);
}
