"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { CalendarIcon, ListIcon, RefreshCwIcon } from "lucide-react";
import { PageContainer } from "@/components/layout/page-container";
import { EmptyState } from "@/components/shared/empty-state";
import { LoadingSkeleton } from "@/components/shared/loading-skeleton";
import { PageHeader } from "@/components/shared/page-header";
import { PriorityBadge } from "@/components/shared/priority-badge";
import { StatusBadge } from "@/components/shared/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { MilestoneDto } from "@/modules/milestones";
import { MILESTONE_STATUS_LABELS, PRIORITY_LABELS } from "@/modules/projects";
import type { TaskSummaryDto } from "@/modules/tasks";
import { formatDate } from "@/lib/utils";

export function TaskCalendarView() {
  const [tasks, setTasks] = useState<TaskSummaryDto[]>([]);
  const [milestones, setMilestones] = useState<MilestoneDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  const refresh = useCallback(() => {
    setLoading(true);
    setErrorMessage(null);
    setReloadNonce((n) => n + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const [tRes, mRes] = await Promise.all([
          fetch("/api/tasks?page=1&pageSize=100", { cache: "no-store" }),
          fetch("/api/milestones?page=1&pageSize=100", { cache: "no-store" }),
        ]);
        const tJson = (await tRes.json()) as {
          success: boolean;
          data?: { items: TaskSummaryDto[] };
          error?: { message?: string };
        };
        const mJson = (await mRes.json()) as {
          success: boolean;
          data?: { items: MilestoneDto[] };
          error?: { message?: string };
        };
        if (!tRes.ok || !tJson.success || !tJson.data) {
          throw new Error(tJson.error?.message ?? "Failed to load task schedule.");
        }
        if (!cancelled) {
          setTasks(tJson.data.items);
          setMilestones(mJson.data?.items ?? []);
          setErrorMessage(null);
        }
      } catch (err) {
        if (!cancelled) {
          setErrorMessage(err instanceof Error ? err.message : "Failed to load schedule.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [reloadNonce]);

  const groupedDates = Array.from(
    new Set([
      ...tasks.map((t) => t.deadline),
      ...milestones.map((m) => m.deadline),
    ]),
  ).sort();

  return (
    <PageContainer>
      <PageHeader
        title="Task & Milestone Schedule"
        description="Chronological PostgreSQL deadline schedule across milestones and development tasks."
        badge={
          <Badge variant="outline" className="gap-1">
            <CalendarIcon className="size-3" />
            {tasks.length} Tasks · {milestones.length} Milestones
          </Badge>
        }
        actions={
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={refresh} disabled={loading}>
              <RefreshCwIcon className="mr-1.5 size-3.5" />
              Refresh
            </Button>
            <Button variant="outline" size="sm" render={<Link href="/tasks" />}>
              <ListIcon className="mr-1.5 size-3.5" />
              Tasks List
            </Button>
          </div>
        }
      />

      {errorMessage ? (
        <div className="flex items-center justify-between rounded-md border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          <span>{errorMessage}</span>
          <Button size="sm" variant="outline" onClick={refresh}>
            Retry
          </Button>
        </div>
      ) : null}

      {loading ? (
        <LoadingSkeleton rows={5} />
      ) : groupedDates.length === 0 ? (
        <EmptyState
          title="No scheduled deadlines yet"
          description="Create milestones and weighted tasks inside active projects to view upcoming due dates."
        />
      ) : (
        <div className="space-y-4">
          {groupedDates.map((dateStr) => {
            const dayMilestones = milestones.filter((m) => m.deadline === dateStr);
            const dayTasks = tasks.filter((t) => t.deadline === dateStr);
            return (
              <Card key={dateStr}>
                <CardHeader className="pb-2">
                  <CardTitle className="flex items-center gap-2 text-sm font-semibold">
                    <CalendarIcon className="size-4 text-primary" />
                    {formatDate(dateStr)}
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-2 text-xs">
                  {dayMilestones.map((m) => (
                    <Link
                      key={m.id}
                      href={`/milestones/${m.id}`}
                      className="flex flex-wrap items-center justify-between gap-2 rounded border border-indigo-200 bg-indigo-50/40 p-2.5 hover:border-indigo-400 dark:border-indigo-900 dark:bg-indigo-950/20"
                    >
                      <div className="flex items-center gap-2">
                        <Badge variant="outline">Milestone</Badge>
                        <span className="font-mono text-primary">{m.projectCode}</span>
                        <span className="font-semibold">{m.title}</span>
                      </div>
                      <StatusBadge status={MILESTONE_STATUS_LABELS[m.status]} />
                    </Link>
                  ))}
                  {dayTasks.map((t) => (
                    <Link
                      key={t.id}
                      href={`/tasks/${t.id}`}
                      className="flex flex-wrap items-center justify-between gap-2 rounded border p-2.5 hover:border-primary/40"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-semibold text-primary">{t.taskCode}</span>
                        <span className="font-medium text-foreground">{t.title}</span>
                        <span className="text-muted-foreground">({t.projectCode})</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <PriorityBadge priority={PRIORITY_LABELS[t.priority] as never} />
                        <StatusBadge status={t.statusName} />
                      </div>
                    </Link>
                  ))}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </PageContainer>
  );
}
