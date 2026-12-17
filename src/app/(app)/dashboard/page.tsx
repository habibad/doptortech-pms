"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  ActivityIcon,
  AlertCircleIcon,
  ArrowLeftRightIcon,
  BarChart3Icon,
  BriefcaseIcon,
  CheckCircle2Icon,
  ClockIcon,
  FolderKanbanIcon,
  PauseCircleIcon,
  RocketIcon,
} from "lucide-react";
import { MetricCard } from "@/components/dashboard/metric-card";
import { TaskStatusChart } from "@/components/dashboard/task-status-chart";
import { PageContainer } from "@/components/layout/page-container";
import { EmptyState } from "@/components/shared/empty-state";
import { LoadingSkeleton } from "@/components/shared/loading-skeleton";
import { PageHeader } from "@/components/shared/page-header";
import { ProgressIndicator } from "@/components/shared/progress-indicator";
import { StatusBadge } from "@/components/shared/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatDate, formatDateTime } from "@/lib/utils";
import type { AgencyDashboardDto } from "@/modules/reports/types/report.types";

export default function DashboardPage() {
  const [data, setData] = useState<AgencyDashboardDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  const reload = useCallback(() => {
    setReloadNonce((n) => n + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setErrorMessage(null);
      try {
        const res = await fetch("/api/reports/dashboard", { cache: "no-store" });
        const json = (await res.json()) as {
          success: boolean;
          data?: AgencyDashboardDto;
          error?: { message?: string };
        };
        if (cancelled) return;
        if (!res.ok || !json.success || !json.data) {
          setErrorMessage(json.error?.message ?? "Unable to load operational dashboard.");
          return;
        }
        setData(json.data);
      } catch {
        if (!cancelled) setErrorMessage("Network error loading dashboard.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [reloadNonce]);

  return (
    <PageContainer>
      <PageHeader
        title="Agency Operations Dashboard"
        description="Unified PostgreSQL visibility across client queries, launched projects, milestones, shift handovers, and task delivery."
        badge={
          data ? (
            <Badge variant="outline">Timezone: {data.reportingTimezone}</Badge>
          ) : (
            <Badge variant="secondary">Loading Live Data</Badge>
          )
        }
        actions={
          <div className="flex flex-wrap gap-2">
            {data?.capabilities.canViewQueries ? (
              <Button variant="outline" size="sm" render={<Link href="/sales/queries" />}>
                Client Queries
              </Button>
            ) : null}
            {data?.capabilities.canViewReports ? (
              <Button variant="outline" size="sm" render={<Link href="/reports/monthly" />}>
                <BarChart3Icon className="mr-1.5 size-3.5" />
                Monthly Reports
              </Button>
            ) : null}
            {data?.capabilities.canLaunchProjects ? (
              <Button size="sm" render={<Link href="/projects/launches" />}>
                <RocketIcon className="mr-1.5 size-3.5" />
                Launch Project
              </Button>
            ) : null}
          </div>
        }
      />

      {loading ? (
        <LoadingSkeleton rows={6} />
      ) : errorMessage || !data ? (
        <EmptyState
          title="Unable to load dashboard"
          description={errorMessage ?? "Verify your session and try again."}
          action={
            <Button size="sm" variant="outline" onClick={reload}>
              Retry
            </Button>
          }
        />
      ) : (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <MetricCard
              title="Total Projects"
              value={data.kpis.totalProjects}
              subtitle={
                data.capabilities.canViewAllProjects
                  ? "Across agency portfolio"
                  : "Scoped to your assignments"
              }
              icon={<FolderKanbanIcon className="size-4" />}
              tone="primary"
              href="/projects"
            />
            <MetricCard
              title="Active Projects"
              value={data.kpis.activeProjects}
              subtitle="Launched & executing"
              icon={<ActivityIcon className="size-4" />}
              tone="info"
              href="/projects"
            />
            <MetricCard
              title="Projects In Progress"
              value={data.kpis.projectsInProgress}
              subtitle="Active sprint delivery"
              icon={<RocketIcon className="size-4" />}
              tone="primary"
              href="/projects"
            />
            <MetricCard
              title="Projects Delivered"
              value={data.kpis.projectsDelivered}
              subtitle="Client delivery confirmed"
              icon={<CheckCircle2Icon className="size-4" />}
              tone="success"
              href="/projects"
            />
            <MetricCard
              title="Pending Tasks"
              value={data.kpis.pendingTasks}
              subtitle="Open leaf tasks across milestones"
              icon={<ClockIcon className="size-4" />}
              tone="info"
              href="/tasks"
            />
            <MetricCard
              title="Overdue Tasks"
              value={data.kpis.overdueTasks}
              subtitle="Requires PM escalation"
              icon={<AlertCircleIcon className="size-4" />}
              tone="danger"
              href="/tasks"
            />
            <MetricCard
              title="Active Client Queries"
              value={data.kpis.activeClientQueries !== null ? data.kpis.activeClientQueries : "Restricted"}
              subtitle={
                data.capabilities.canViewQueries
                  ? "In qualification & proposal"
                  : "Sales pipeline permission scoped"
              }
              icon={<BriefcaseIcon className="size-4" />}
              tone="warning"
              href={data.capabilities.canViewQueries ? "/sales/queries" : undefined}
            />
            <MetricCard
              title="Projects On Hold"
              value={data.kpis.projectsOnHold}
              subtitle="Paused pending client"
              icon={<PauseCircleIcon className="size-4" />}
              tone="warning"
              href="/projects"
            />
          </div>

          <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
            <div className="space-y-6 xl:col-span-8">
              <Card>
                <CardHeader className="pb-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <CardTitle className="text-base">Current Projects</CardTitle>
                      <CardDescription>
                        Live weighted task progress, PM/SM assignments, and delivery deadlines
                      </CardDescription>
                    </div>
                    <Link href="/projects" className="text-xs font-medium text-primary hover:underline">
                      View all projects →
                    </Link>
                  </div>
                </CardHeader>
                <CardContent>
                  {data.currentProjects.length === 0 ? (
                    <EmptyState
                      title="No active projects"
                      description="Confirmed deals can be launched by a Project Assigner to create tracked projects."
                    />
                  ) : (
                    <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                      {data.currentProjects.map((project) => (
                        <Link
                          key={project.id}
                          href={`/projects/${project.id}`}
                          className="block space-y-2 rounded-lg border p-3.5 hover:bg-muted/40"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-xs font-semibold text-primary">
                              {project.projectCode}
                            </span>
                            <StatusBadge status={project.status} />
                          </div>
                          <div>
                            <div className="truncate text-sm font-semibold">{project.title}</div>
                            <div className="truncate text-xs text-muted-foreground">
                              {project.clientName} · Due {formatDate(project.deadline)}
                            </div>
                          </div>
                          <ProgressIndicator value={project.weightedProgressPercent} />
                          <div className="flex justify-between text-[11px] text-muted-foreground">
                            <span>PM: {project.projectManagerName ?? "Unassigned"}</span>
                            <span>{project.developerCount} dev(s)</span>
                          </div>
                        </Link>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-base">Recent Project Activity</CardTitle>
                </CardHeader>
                <CardContent className="space-y-2.5 text-xs">
                  {data.recentActivities.length === 0 ? (
                    <p className="text-muted-foreground">No recent project activity recorded.</p>
                  ) : (
                    data.recentActivities.map((act) => (
                      <Link
                        key={act.id}
                        href={`/projects/${act.projectId}`}
                        className="flex flex-wrap items-center justify-between gap-2 rounded border p-2.5 hover:bg-muted/40"
                      >
                        <div className="min-w-0">
                          <div className="font-medium truncate">{act.title}</div>
                          <div className="text-muted-foreground">
                            {act.projectCode} · {act.actorName} · {act.activityType}
                          </div>
                        </div>
                        <span className="text-muted-foreground">{formatDateTime(act.createdAt)}</span>
                      </Link>
                    ))
                  )}
                </CardContent>
              </Card>
            </div>

            <div className="space-y-6 xl:col-span-4">
              <TaskStatusChart
                distribution={data.taskStatusDistribution.map((d) => ({
                  status: d.statusName,
                  count: d.count,
                }))}
              />

              <Card>
                <CardHeader className="pb-3">
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-base">Milestone Summary</CardTitle>
                    <Link href="/milestones" className="text-xs font-medium text-primary hover:underline">
                      All →
                    </Link>
                  </div>
                  <CardDescription>Upcoming and active project checkpoints</CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  {data.milestonesSummary.length === 0 ? (
                    <p className="text-xs text-muted-foreground">No milestones recorded yet.</p>
                  ) : (
                    data.milestonesSummary.map((ms) => (
                      <div key={ms.id} className="space-y-1.5 rounded-md border p-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <Link
                            href={`/milestones/${ms.id}`}
                            className="truncate text-xs font-semibold hover:text-primary"
                          >
                            {ms.title}
                          </Link>
                          <StatusBadge status={ms.status} />
                        </div>
                        <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                          <span>{ms.projectCode}</span>
                          <span>Due {formatDate(ms.deadline)}</span>
                        </div>
                        <ProgressIndicator value={ms.progressPercent} showPercent={false} />
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base">Upcoming &amp; Overdue Deadlines</CardTitle>
                <CardDescription>
                  {data.kpis.overdueTasks} overdue task(s) requiring attention
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-2.5">
                {data.upcomingDeadlines.length === 0 ? (
                  <p className="text-xs text-muted-foreground">No open task deadlines.</p>
                ) : (
                  data.upcomingDeadlines.map((task) => (
                    <Link
                      key={task.id}
                      href={`/tasks/${task.id}`}
                      className="flex items-center justify-between gap-2 rounded-md border p-2.5 hover:bg-muted/40"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono text-[11px] font-semibold text-primary">
                            {task.taskCode}
                          </span>
                          <StatusBadge status={task.isOverdue ? "Overdue" : task.statusCode} />
                        </div>
                        <p className="mt-0.5 truncate text-xs font-medium">{task.title}</p>
                        <p className="text-[11px] text-muted-foreground">{task.projectCode}</p>
                      </div>
                      <span className="shrink-0 text-[11px] text-muted-foreground">
                        {formatDate(task.deadline)}
                      </span>
                    </Link>
                  ))
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between">
                  <CardTitle className="text-base">Recent Shift Handovers</CardTitle>
                  {data.capabilities.canViewHandovers ? (
                    <Link href="/handovers" className="text-xs font-medium text-primary hover:underline">
                      All →
                    </Link>
                  ) : null}
                </div>
                <CardDescription>Sales continuity transitions</CardDescription>
              </CardHeader>
              <CardContent className="space-y-2.5 text-xs">
                {!data.capabilities.canViewHandovers ? (
                  <p className="text-muted-foreground">Shift handover feed is scoped to sales operations.</p>
                ) : data.recentHandovers.length === 0 ? (
                  <p className="text-muted-foreground">No recent shift handovers.</p>
                ) : (
                  data.recentHandovers.map((h) => (
                    <Link
                      key={h.id}
                      href={`/handovers/${h.id}`}
                      className="block space-y-1 rounded-md border p-2.5 hover:bg-muted/40"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-semibold text-primary">
                          {h.handoverCode} · {h.projectCode}
                        </span>
                        <StatusBadge status={h.status} />
                      </div>
                      <div className="flex items-center gap-1 text-muted-foreground">
                        <span>{h.outgoingName}</span>
                        <ArrowLeftRightIcon className="size-3" />
                        <span>{h.incomingName}</span>
                      </div>
                    </Link>
                  ))
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base">Recent Project Updates</CardTitle>
                <CardDescription>Latest developer &amp; sales progress updates</CardDescription>
              </CardHeader>
              <CardContent className="space-y-2.5 text-xs">
                {data.recentUpdates.length === 0 ? (
                  <p className="text-muted-foreground">No recent project updates.</p>
                ) : (
                  data.recentUpdates.map((u) => (
                    <Link
                      key={u.id}
                      href={`/projects/${u.projectId}`}
                      className="block space-y-1 rounded-md border p-2.5 hover:bg-muted/40"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-semibold text-primary">{u.projectCode}</span>
                        <Badge variant="outline" className="text-[10px]">
                          {u.updateType.replaceAll("_", " ")}
                        </Badge>
                      </div>
                      <div className="truncate font-medium">{u.title}</div>
                      <div className="text-muted-foreground">
                        {u.authorName} · {formatDateTime(u.createdAt)}
                      </div>
                    </Link>
                  ))
                )}
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </PageContainer>
  );
}
