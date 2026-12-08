import { MetricCard } from "@/components/dashboard/metric-card";
import { PageContainer } from "@/components/layout/page-container";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CLIENT_QUERIES, DEALS, PROPOSALS, getClientById } from "@/data";
import { formatCurrency } from "@/lib/utils";

export default function SalesReportsPage() {
  const totalPipelineUsd = CLIENT_QUERIES.reduce((s, q) => s + q.estimatedBudget, 0);
  const wonDealsUsd = DEALS.reduce((s, d) => s + d.confirmedBudget, 0);

  return (
    <PageContainer>
      <PageHeader
        title="Sales & Pipeline Reports"
        description="Lead source conversion, proposal acceptance velocity, and confirmed deal revenue."
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard title="Total Queries" value={CLIENT_QUERIES.length} tone="primary" />
        <MetricCard title="Proposals Issued" value={PROPOSALS.length} tone="info" />
        <MetricCard title="Confirmed Deals" value={DEALS.length} tone="success" />
        <MetricCard
          title="Confirmed Deal Value"
          value={formatCurrency(wonDealsUsd)}
          subtitle={`From ${formatCurrency(totalPipelineUsd)} total inquiry pipeline`}
          tone="primary"
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Deal Conversion Summary</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2.5 text-sm">
          {DEALS.map((deal) => (
            <div key={deal.id} className="flex items-center justify-between rounded-lg border p-3">
              <div>
                <div className="font-mono text-xs font-semibold text-primary">{deal.dealCode}</div>
                <div className="font-medium">{getClientById(deal.clientId)?.companyName}</div>
              </div>
              <div className="flex items-center gap-3">
                <span className="font-semibold tabular-nums">
                  {formatCurrency(deal.confirmedBudget, deal.currency)}
                </span>
                <StatusBadge status={deal.status} />
              </div>
            </div>
          ))}
        </CardContent>
      </Card>
    </PageContainer>
  );
}
