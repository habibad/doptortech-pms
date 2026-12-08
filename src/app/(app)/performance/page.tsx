import Link from "next/link";
import { PageContainer } from "@/components/layout/page-container";
import { PageHeader } from "@/components/shared/page-header";
import { ProgressIndicator } from "@/components/shared/progress-indicator";
import { StatusBadge } from "@/components/shared/status-badge";
import { UserAvatar } from "@/components/shared/user-avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EMPLOYEE_PERFORMANCE, getMemberById } from "@/data";

export default function PerformanceOverviewPage() {
  return (
    <PageContainer>
      <PageHeader
        title="Employee Performance & KPI"
        description="Role-based KPI outcomes derived from verified deliverables, on-time tasks, revisions, and cancellation attributions."
        actions={
          <>
            <Button variant="outline" size="sm" render={<Link href="/performance/kpis" />}>
              KPI Formulas
            </Button>
            <Button variant="outline" size="sm" render={<Link href="/performance/history" />}>
              Monthly History
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {EMPLOYEE_PERFORMANCE.map((record) => {
          const member = getMemberById(record.employeeId);
          return (
            <Link key={record.employeeId} href={`/performance/${record.employeeId}`} className="block">
              <Card className="h-full transition-colors hover:border-primary/40">
                <CardHeader className="pb-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-3">
                      <UserAvatar member={member} size="md" />
                      <div>
                        <CardTitle className="text-sm">{member?.name}</CardTitle>
                        <CardDescription className="text-xs">{record.roleLabel}</CardDescription>
                      </div>
                    </div>
                    <StatusBadge status={record.resultStatus} />
                  </div>
                </CardHeader>
                <CardContent className="space-y-3 text-xs">
                  <div className="flex items-baseline justify-between">
                    <span className="text-muted-foreground">{record.periodLabel} Score</span>
                    <span className="text-xl font-bold tabular-nums text-foreground">
                      {record.finalScore !== null ? `${record.finalScore}%` : "Insufficient Data"}
                    </span>
                  </div>

                  {record.finalScore !== null ? (
                    <ProgressIndicator value={record.finalScore} showPercent={false} />
                  ) : (
                    <div className="rounded bg-muted/60 px-2.5 py-1.5 text-[11px] text-muted-foreground">
                      Minimum closed deliverable threshold not yet met for this cycle.
                    </div>
                  )}

                  <div className="flex items-center justify-between pt-1">
                    <Badge variant="outline" className="text-[10px]">
                      {record.formulaType}
                    </Badge>
                    <span className="font-medium text-primary">Details →</span>
                  </div>
                </CardContent>
              </Card>
            </Link>
          );
        })}
      </div>
    </PageContainer>
  );
}
