"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowLeftIcon } from "lucide-react";
import { PageContainer } from "@/components/layout/page-container";
import { EmptyState } from "@/components/shared/empty-state";
import { LoadingSkeleton } from "@/components/shared/loading-skeleton";
import { PageHeader } from "@/components/shared/page-header";
import { PriorityBadge } from "@/components/shared/priority-badge";
import { ProgressIndicator } from "@/components/shared/progress-indicator";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { MilestoneDto } from "@/modules/milestones";
import { MILESTONE_STATUS_LABELS, PRIORITY_LABELS } from "@/modules/projects";
import { formatDate } from "@/lib/utils";

export function MilestoneDetailView({ milestoneId }: { milestoneId: string }) {
  const [milestone, setMilestone] = useState<MilestoneDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/milestones/${milestoneId}`, { cache: "no-store" })
      .then((res) => res.json())
      .then((payload: { success: boolean; data?: MilestoneDto; error?: { message?: string } }) => {
        if (cancelled) return;
        if (!payload.success || !payload.data) {
          setErrorMessage(payload.error?.message ?? "Milestone not found.");
        } else {
          setMilestone(payload.data);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setErrorMessage(err instanceof Error ? err.message : "Failed to load milestone.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [milestoneId]);

  if (loading) {
    return (
      <PageContainer>
        <LoadingSkeleton rows={5} />
      </PageContainer>
    );
  }

  if (errorMessage || !milestone) {
    return (
      <PageContainer>
        <EmptyState
          title="Milestone not found"
          description={errorMessage ?? undefined}
          action={
            <Button variant="outline" render={<Link href="/milestones" />}>
              Back to Milestones
            </Button>
          }
        />
      </PageContainer>
    );
  }

  return (
    <PageContainer>
      <div className="mb-2 flex items-center gap-3 text-xs text-muted-foreground">
        <Link href="/milestones" className="inline-flex items-center gap-1 hover:text-foreground">
          <ArrowLeftIcon className="size-3.5" />
          Back to Milestones
        </Link>
        <span>·</span>
        <Link
          href={`/projects/${milestone.projectId}`}
          className="font-mono text-primary hover:underline"
        >
          {milestone.projectCode}
        </Link>
      </div>

      <PageHeader
        title={`#${milestone.displayOrder} — ${milestone.title}`}
        description={`${milestone.projectTitle} · ${formatDate(milestone.startDate)} → ${formatDate(milestone.deadline)}`}
        badge={<StatusBadge status={MILESTONE_STATUS_LABELS[milestone.status]} />}
      />

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Milestone Overview & Linked Tasks</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 text-sm">
          <ProgressIndicator value={Math.round(milestone.progressPercent)} />
          {milestone.description ? (
            <p className="text-xs text-muted-foreground">{milestone.description}</p>
          ) : null}
          <div className="space-y-2 border-t pt-3">
            {milestone.tasks.length === 0 ? (
              <p className="text-xs text-muted-foreground">No tasks linked to this milestone yet.</p>
            ) : (
              milestone.tasks.map((t) => (
                <Link
                  key={t.id}
                  href={`/tasks/${t.id}`}
                  className="flex flex-wrap items-center justify-between gap-2 rounded border p-2.5 text-xs hover:border-primary/40"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-semibold text-primary">{t.taskCode}</span>
                    <span className="font-medium">{t.title}</span>
                    <span className="text-muted-foreground">Weight {t.weight}</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <PriorityBadge priority={PRIORITY_LABELS[t.priority] as never} />
                    <StatusBadge status={t.statusName} />
                  </div>
                </Link>
              ))
            )}
          </div>
        </CardContent>
      </Card>
    </PageContainer>
  );
}
