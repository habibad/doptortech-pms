import Link from "next/link";
import { ArrowLeftIcon } from "lucide-react";
import { PageContainer } from "@/components/layout/page-container";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { ProgressIndicator } from "@/components/shared/progress-indicator";
import { StatusBadge } from "@/components/shared/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getMemberById, getPerformanceByEmployeeId, getProjectById } from "@/data";

export default async function MemberPerformanceDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const member = getMemberById(id);
  const record = getPerformanceByEmployeeId(id);

  if (!member || !record) {
    return (
      <PageContainer>
        <EmptyState
          title="Insufficient Data"
          description="No eligible KPI evaluation record is available for this employee."
          action={
            <Button variant="outline" render={<Link href="/performance" />}>
              Back to Performance
            </Button>
          }
        />
      </PageContainer>
    );
  }

  return (
    <PageContainer>
      <div className="mb-2">
        <Link
          href="/performance"
          className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeftIcon className="size-3.5" />
          Back to Employee Performance
        </Link>
      </div>

      <PageHeader
        title={`${member.name} — KPI Breakdown`}
        description={`${record.roleLabel} · ${record.periodLabel} · ${record.formulaType}`}
        badge={<StatusBadge status={record.resultStatus} />}
      />

      <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
        <Card>
          <CardContent className="p-4">
            <div className="text-xs text-muted-foreground">Final KPI Score</div>
            <div className="mt-1 text-2xl font-bold tabular-nums">
              {record.finalScore !== null ? `${record.finalScore}%` : "Insufficient Data"}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="text-xs text-muted-foreground">Projects Involved</div>
            <div className="mt-1 text-2xl font-bold tabular-nums">
              {record.contributionSummary.projectsCount}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="text-xs text-muted-foreground">Deliverables Approved</div>
            <div className="mt-1 text-2xl font-bold tabular-nums">
              {record.contributionSummary.deliverablesApproved}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="text-xs text-muted-foreground">On-time Tasks</div>
            <div className="mt-1 text-2xl font-bold tabular-nums">
              {record.contributionSummary.tasksCompletedOnTime}
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-base">Metric Breakdown</CardTitle>
            <CardDescription>{record.formulaType}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {record.metrics.map((metric) => (
              <div key={metric.metricCode} className="space-y-2 rounded-lg border p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-semibold">{metric.metricName}</span>
                  <div className="flex items-center gap-2">
                    <Badge variant="outline">
                      {metric.weight !== null ? `Weight ${metric.weight}%` : "Configurable"}
                    </Badge>
                    <span className="text-xs font-semibold tabular-nums">
                      Score: {metric.normalizedScore}%
                    </span>
                  </div>
                </div>
                <ProgressIndicator value={metric.normalizedScore} showPercent={false} />
                <div className="flex flex-wrap justify-between gap-2 text-xs text-muted-foreground">
                  <span>Raw: {metric.rawValue}</span>
                  <span>
                    {metric.weightedScore !== null
                      ? `Weighted Contribution: ${metric.weightedScore} pts`
                      : "Provisional metric"}
                  </span>
                </div>
                <p className="text-xs text-muted-foreground">{metric.evidenceSummary}</p>
              </div>
            ))}
          </CardContent>
        </Card>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Monthly Trend</CardTitle>
            </CardHeader>
            <CardContent>
              {record.monthlyTrend.length === 0 ? (
                <p className="text-xs text-muted-foreground">Insufficient Data for trend chart.</p>
              ) : (
                <div className="flex h-36 items-end gap-2 pt-2">
                  {record.monthlyTrend.map((pt) => (
                    <div key={pt.month} className="flex flex-1 flex-col items-center gap-1">
                      <span className="text-[10px] font-semibold tabular-nums">{pt.score}</span>
                      <div className="flex h-24 w-full items-end rounded bg-muted">
                        <div
                          className="w-full rounded bg-primary"
                          style={{ height: `${pt.score}%` }}
                        />
                      </div>
                      <span className="text-[10px] text-muted-foreground">{pt.month}</span>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Project Outcome History</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2.5 text-xs">
              {record.projectOutcomes.map((po) => {
                const prj = getProjectById(po.projectId);
                return (
                  <Link
                    key={po.projectId}
                    href={`/projects/${po.projectId}`}
                    className="block rounded-md border p-2.5 hover:bg-muted/40"
                  >
                    <div className="flex justify-between font-semibold">
                      <span className="font-mono text-primary">{prj?.projectCode}</span>
                      <span>{po.outcome}</span>
                    </div>
                    <div className="mt-0.5 text-muted-foreground">{po.roleInProject}</div>
                    <p className="mt-1 text-foreground">{po.impactNote}</p>
                  </Link>
                );
              })}
            </CardContent>
          </Card>
        </div>
      </div>
    </PageContainer>
  );
}
