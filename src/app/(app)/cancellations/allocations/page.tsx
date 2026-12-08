import Link from "next/link";
import { PageContainer } from "@/components/layout/page-container";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PROJECT_CANCELLATIONS, getMemberById, getProjectById } from "@/data";

export default function ResponsibilityAllocationsOverviewPage() {
  return (
    <PageContainer>
      <PageHeader
        title="Responsibility Allocation Governance"
        description="Employee-wise responsibility attribution for cancelled projects. Totals must validate to 100% and require Admin / CEO approval. Attribution impacts KPI scoring only — never salary deductions."
      />

      <div className="space-y-4">
        {PROJECT_CANCELLATIONS.map((cancel) => {
          const project = getProjectById(cancel.projectId);
          const total = cancel.allocations.reduce((s, a) => s + a.responsibilityShare, 0);

          return (
            <Card key={cancel.id}>
              <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-2">
                <div>
                  <Link
                    href={`/cancellations/${cancel.id}`}
                    className="font-mono text-sm font-semibold text-primary hover:underline"
                  >
                    {cancel.cancellationCode} — {project?.title}
                  </Link>
                  <CardDescription>{cancel.reasonName}</CardDescription>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant={total === 100 ? "default" : "destructive"}>
                    Total: {total}%
                  </Badge>
                  <StatusBadge status={cancel.approvalStatus} />
                </div>
              </CardHeader>
              <CardContent className="space-y-2">
                {cancel.allocations.map((alloc) => (
                  <div
                    key={alloc.id}
                    className="flex flex-col gap-1 rounded-md border p-2.5 text-xs sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div>
                      <span className="font-semibold">{getMemberById(alloc.employeeId)?.name}</span>
                      <p className="text-muted-foreground">{alloc.justification}</p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <Badge variant="secondary" className="tabular-nums">
                        {alloc.responsibilityShare}%
                      </Badge>
                      <StatusBadge status={alloc.status} />
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>
          );
        })}
      </div>
    </PageContainer>
  );
}
