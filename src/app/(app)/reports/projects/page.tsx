import { MetricCard } from "@/components/dashboard/metric-card";
import { PageContainer } from "@/components/layout/page-container";
import { PageHeader } from "@/components/shared/page-header";
import { ProgressIndicator } from "@/components/shared/progress-indicator";
import { StatusBadge } from "@/components/shared/status-badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PROJECTS, getClientById, getMemberById } from "@/data";
import { formatDate } from "@/lib/utils";

export default function ProjectReportsPage() {
  const avgProgress = Math.round(
    PROJECTS.reduce((s, p) => s + p.progress, 0) / Math.max(1, PROJECTS.length),
  );

  return (
    <PageContainer>
      <PageHeader
        title="Project Delivery Reports"
        description="Portfolio progress, delivery readiness, and status distribution across active and closed engagements."
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard title="Total Portfolio" value={PROJECTS.length} tone="primary" />
        <MetricCard title="Average Progress" value={`${avgProgress}%`} tone="info" />
        <MetricCard
          title="Delivered"
          value={PROJECTS.filter((p) => p.status === "Delivered").length}
          tone="success"
        />
        <MetricCard
          title="Revision / On Hold"
          value={
            PROJECTS.filter((p) => ["Revision Required", "On Hold"].includes(p.status)).length
          }
          tone="warning"
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Project Health Breakdown</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {PROJECTS.map((p) => (
            <div key={p.id} className="grid grid-cols-1 items-center gap-3 rounded-lg border p-3 md:grid-cols-12">
              <div className="md:col-span-5">
                <div className="font-mono text-xs font-semibold text-primary">{p.projectCode}</div>
                <div className="text-sm font-medium">{p.title}</div>
                <div className="text-xs text-muted-foreground">
                  {getClientById(p.clientId)?.companyName} · PM: {getMemberById(p.projectManagerId)?.name}
                </div>
              </div>
              <div className="md:col-span-2">
                <StatusBadge status={p.status} />
              </div>
              <div className="md:col-span-3">
                <ProgressIndicator value={p.progress} />
              </div>
              <div className="text-xs text-muted-foreground md:col-span-2 md:text-right">
                Due {formatDate(p.deadline)}
              </div>
            </div>
          ))}
        </CardContent>
      </Card>
    </PageContainer>
  );
}
