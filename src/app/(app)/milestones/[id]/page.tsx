import Link from "next/link";
import { ArrowLeftIcon } from "lucide-react";
import { PageContainer } from "@/components/layout/page-container";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { PriorityBadge } from "@/components/shared/priority-badge";
import { ProgressIndicator } from "@/components/shared/progress-indicator";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PROJECT_TASKS, getMemberById, getMilestoneById, getProjectById } from "@/data";
import { formatDate } from "@/lib/utils";

export default async function MilestoneDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const milestone = getMilestoneById(id);

  if (!milestone) {
    return (
      <PageContainer>
        <EmptyState
          title="Milestone not found"
          action={
            <Button variant="outline" render={<Link href="/milestones" />}>
              Back to Milestones
            </Button>
          }
        />
      </PageContainer>
    );
  }

  const project = getProjectById(milestone.projectId);
  const pm = getMemberById(milestone.responsiblePmId);
  const tasks = PROJECT_TASKS.filter((t) => t.milestoneId === milestone.id);

  return (
    <PageContainer>
      <div className="mb-2">
        <Link
          href="/milestones"
          className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeftIcon className="size-3.5" />
          Back to Milestones
        </Link>
      </div>

      <PageHeader
        title={milestone.title}
        description={`${project?.projectCode ?? ""} (${project?.title ?? ""}) · Responsible PM: ${pm?.name ?? ""}`}
        badge={<StatusBadge status={milestone.status} />}
      />

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Milestone Overview</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 text-sm">
          <p className="text-muted-foreground">{milestone.description}</p>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
            <div>
              <div className="text-xs text-muted-foreground">Start Date</div>
              <div className="font-medium">{formatDate(milestone.startDate)}</div>
            </div>
            <div>
              <div className="text-xs text-muted-foreground">Deadline</div>
              <div className="font-medium">{formatDate(milestone.deadline)}</div>
            </div>
            <div>
              <div className="text-xs text-muted-foreground">Responsible PM</div>
              <div className="font-medium">{pm?.name}</div>
            </div>
          </div>
          <ProgressIndicator value={milestone.progress} label="Completion" />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Tasks in Milestone ({tasks.length})</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2.5">
          {tasks.map((t) => (
            <Link
              key={t.id}
              href={`/tasks/${t.id}`}
              className="flex items-center justify-between rounded-lg border p-3 hover:bg-muted/40"
            >
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs font-semibold text-primary">{t.taskCode}</span>
                  <PriorityBadge priority={t.priority} />
                </div>
                <div className="mt-1 text-sm font-medium">{t.title}</div>
              </div>
              <StatusBadge status={t.status} />
            </Link>
          ))}
        </CardContent>
      </Card>
    </PageContainer>
  );
}
