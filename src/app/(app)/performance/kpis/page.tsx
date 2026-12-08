import { PageContainer } from "@/components/layout/page-container";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

const DEVELOPER_WEIGHTS = [
  {
    metric: "Approved Deliverable Completion",
    weight: "40%",
    detail: "Ratio of internally & client-approved deliverables against assigned deliverable commitments.",
  },
  {
    metric: "On-time Task Completion",
    weight: "25%",
    detail: "Weighted share of milestone tasks completed on or before PM deadline.",
  },
  {
    metric: "Revision / Rework Score",
    weight: "20%",
    detail: "Inverse rework rate reflecting clean first-pass deliverable reviews.",
  },
  {
    metric: "Responsibility-based Cancellation Impact",
    weight: "15%",
    detail: "Adjusted score reflecting Admin-approved cancellation responsibility allocations.",
  },
];

export default function KpiOverviewPage() {
  return (
    <PageContainer>
      <PageHeader
        title="Role-Based KPI Framework"
        description="Approved developer formula weights and configurable provisional metrics for Sales and Project Management roles."
      />

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="text-base">Developer KPI Formula (Approved)</CardTitle>
              <CardDescription>Total weight validates to 100%</CardDescription>
            </div>
            <Badge>Approved Formula v1</Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {DEVELOPER_WEIGHTS.map((item) => (
            <div
              key={item.metric}
              className="flex flex-col gap-2 rounded-lg border p-3 sm:flex-row sm:items-center sm:justify-between"
            >
              <div>
                <div className="text-sm font-semibold">{item.metric}</div>
                <p className="text-xs text-muted-foreground">{item.detail}</p>
              </div>
              <Badge variant="secondary" className="w-fit text-sm font-bold tabular-nums">
                {item.weight}
              </Badge>
            </div>
          ))}
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {[
          {
            role: "Project Manager KPI",
            metrics: [
              "Milestone On-Time Adherence (Configurable)",
              "Client Delivery & Review Readiness (Configurable)",
              "Blocker Resolution Turnaround (Configurable)",
            ],
          },
          {
            role: "Sales Manager KPI",
            metrics: [
              "Initial Client Sales Brief Completeness (Configurable)",
              "Qualified-to-Deal Conversion Rate (Configurable)",
              "Account Follow-up Compliance (Configurable)",
            ],
          },
          {
            role: "Sales Member KPI",
            metrics: [
              "Shift Handover Timeliness & Acknowledgement (Configurable)",
              "Confirmed Deal Revenue Contribution (Configurable)",
              "Client Interaction Follow-up SLA (Configurable)",
            ],
          },
        ].map((group) => (
          <Card key={group.role}>
            <CardHeader className="pb-2">
              <Badge variant="outline" className="w-fit text-[10px]">
                Configurable (Provisional)
              </Badge>
              <CardTitle className="text-sm">{group.role}</CardTitle>
              <CardDescription className="text-xs">
                Metric weights are configurable by Admin / CEO; final weights are not locked.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2 text-xs text-muted-foreground">
              {group.metrics.map((m) => (
                <div key={m} className="rounded bg-muted/40 px-2.5 py-1.5 text-foreground">
                  {m}
                </div>
              ))}
            </CardContent>
          </Card>
        ))}
      </div>
    </PageContainer>
  );
}
