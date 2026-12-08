import Link from "next/link";
import { PageContainer } from "@/components/layout/page-container";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EMPLOYEE_PERFORMANCE, getMemberById } from "@/data";

export default function PerformanceHistoryPage() {
  return (
    <PageContainer>
      <PageHeader
        title="Monthly Performance History"
        description="5-month KPI score progression across evaluated agency members."
      />

      <div className="space-y-4">
        {EMPLOYEE_PERFORMANCE.map((record) => {
          const member = getMemberById(record.employeeId);
          return (
            <Card key={record.employeeId}>
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <div>
                  <Link
                    href={`/performance/${record.employeeId}`}
                    className="text-sm font-semibold hover:text-primary"
                  >
                    {member?.name} — {record.roleLabel}
                  </Link>
                  <p className="text-xs text-muted-foreground">{record.formulaType}</p>
                </div>
                <StatusBadge status={record.resultStatus} />
              </CardHeader>
              <CardContent>
                {record.monthlyTrend.length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    Insufficient Data — no historical evaluation periods recorded yet.
                  </p>
                ) : (
                  <div className="grid grid-cols-5 gap-2">
                    {record.monthlyTrend.map((point) => (
                      <div key={point.month} className="rounded-md border bg-muted/30 p-2 text-center">
                        <div className="text-[11px] text-muted-foreground">{point.month}</div>
                        <div className="mt-1 text-sm font-bold tabular-nums">{point.score}%</div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>
    </PageContainer>
  );
}
