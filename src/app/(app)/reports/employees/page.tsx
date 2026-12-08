import Link from "next/link";
import { PageContainer } from "@/components/layout/page-container";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EMPLOYEE_PERFORMANCE, getMemberById } from "@/data";

export default function EmployeeReportsPage() {
  return (
    <PageContainer>
      <PageHeader
        title="Employee KPI & Delivery Reports"
        description="Cross-team performance comparison based strictly on project delivery, task completion, deliverable approvals, and cancellation impact."
      />

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Period Scorecard (November 2026)</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {EMPLOYEE_PERFORMANCE.map((rec) => {
            const member = getMemberById(rec.employeeId);
            return (
              <Link
                key={rec.employeeId}
                href={`/performance/${rec.employeeId}`}
                className="flex flex-col gap-2 rounded-lg border p-3 hover:bg-muted/40 sm:flex-row sm:items-center sm:justify-between"
              >
                <div>
                  <div className="text-sm font-semibold">{member?.name}</div>
                  <div className="text-xs text-muted-foreground">
                    {rec.roleLabel} · {rec.formulaType}
                  </div>
                </div>
                <div className="flex items-center gap-4">
                  <div className="text-right text-xs text-muted-foreground">
                    <div>{rec.contributionSummary.projectsCount} projects</div>
                    <div>{rec.contributionSummary.deliverablesApproved} approved deliverables</div>
                  </div>
                  <div className="text-right">
                    <div className="text-base font-bold tabular-nums">
                      {rec.finalScore !== null ? `${rec.finalScore}%` : "Insufficient Data"}
                    </div>
                    <StatusBadge status={rec.resultStatus} />
                  </div>
                </div>
              </Link>
            );
          })}
        </CardContent>
      </Card>
    </PageContainer>
  );
}
