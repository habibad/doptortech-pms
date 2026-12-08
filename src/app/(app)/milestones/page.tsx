import Link from "next/link";
import { PageContainer } from "@/components/layout/page-container";
import { PageHeader } from "@/components/shared/page-header";
import { ProgressIndicator } from "@/components/shared/progress-indicator";
import { StatusBadge } from "@/components/shared/status-badge";
import { Card, CardContent } from "@/components/ui/card";
import { MILESTONES, PROJECT_TASKS, getMemberById, getProjectById } from "@/data";
import { formatDate } from "@/lib/utils";

export default function MilestonesPage() {
  return (
    <PageContainer>
      <PageHeader
        title="Project Milestones"
        description="Chronological delivery checkpoints managed by Project Managers across active agency engagements."
      />

      <div className="space-y-3">
        {MILESTONES.map((ms) => {
          const project = getProjectById(ms.projectId);
          const pm = getMemberById(ms.responsiblePmId);
          const relatedTasks = PROJECT_TASKS.filter((t) => t.milestoneId === ms.id);

          return (
            <Link key={ms.id} href={`/milestones/${ms.id}`} className="block">
              <Card className="transition-colors hover:border-primary/40">
                <CardContent className="grid grid-cols-1 items-center gap-4 p-4 md:grid-cols-12">
                  <div className="md:col-span-5">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-primary">
                        {project?.projectCode}
                      </span>
                      <StatusBadge status={ms.status} />
                    </div>
                    <div className="mt-1 text-sm font-semibold">{ms.title}</div>
                    <p className="text-xs text-muted-foreground">{ms.description}</p>
                  </div>

                  <div className="text-xs md:col-span-3">
                    <div className="text-muted-foreground">Schedule</div>
                    <div className="font-medium">
                      {formatDate(ms.startDate)} → {formatDate(ms.deadline)}
                    </div>
                    <div className="mt-1 text-muted-foreground">PM: {pm?.name}</div>
                  </div>

                  <div className="md:col-span-2 text-xs">
                    <div className="text-muted-foreground">Related Tasks</div>
                    <div className="font-semibold">{relatedTasks.length} task(s)</div>
                  </div>

                  <div className="md:col-span-2">
                    <ProgressIndicator value={ms.progress} label="Progress" />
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
