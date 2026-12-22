"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  ActivityIcon,
  AlertCircleIcon,
  AlertTriangleIcon,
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
import { useRolePreview } from "@/components/providers/role-preview-provider";
import { EmptyState } from "@/components/shared/empty-state";
import { LoadingSkeleton } from "@/components/shared/loading-skeleton";
import { PageHeader } from "@/components/shared/page-header";
import { ProgressIndicator } from "@/components/shared/progress-indicator";
import { StatusBadge } from "@/components/shared/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useEffectiveCapabilities } from "@/hooks/use-effective-capabilities";
import { formatDate, formatDateTime } from "@/lib/utils";
import type { AgencyDashboardDto } from "@/modules/reports/types/report.types";

export default function DashboardPage() {
  const effectiveCaps = useEffectiveCapabilities();
  const { role, isPreviewActive } = useRolePreview();
  const [data, setData] = useState<AgencyDashboardDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  const isDeveloperView = Boolean(
    (isPreviewActive && role === "DEVELOPER") ||
      (data &&
        !data.capabilities.canViewAllProjects &&
        !data.capabilities.canLaunchProjects &&
        !data.capabilities.canViewQueries &&
        !data.capabilities.canViewReports &&
        !data.capabilities.canViewHandovers &&
        !effectiveCaps.canManageMilestonesTasks &&
        !effectiveCaps.canAssignPmSm &&
        !effectiveCaps.canAssignDevelopers),
  );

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
        title={isDeveloperView ? "Developer Workspace Dashboard" : "Agency Operations Dashboard"}
        description={
          isDeveloperView
            ? "Your active assigned projects, assigned tasks, upcoming deadlines, milestones, and high-priority alerts."
            : "Unified PostgreSQL visibility across client queries, launched projects, milestones, shift handovers, and task delivery."
        }
        badge={
          data ? (
            <Badge variant="outline">Timezone: {data.reportingTimezone}</Badge>
          ) : (
            <Badge variant="secondary">Loading Live Data</Badge>
          )
        }
        actions={
          <div className="flex flex-wrap gap-2">
            {isDeveloperView ? (
              <>
                <Button variant="outline" size="sm" render={<Link href="/projects/my-projects" />}>
                  My Assigned Projects
                </Button>
                <Button size="sm" render={<Link href="/tasks" />}>
                  My Tasks
                </Button>
              </>
            ) : (
              <>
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
              </>
            )}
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
          {isDeveloperView ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <MetricCard
                title="My Active Projects"
                value={data.kpis.activeProjects}
                subtitle={`${data.kpis.projectsInProgress} in active execution`}
                icon={<FolderKanbanIcon className="size-4" />}
                tone="primary"
                href="/projects/my-projects"
              />
              <MetricCard
                title="My Pending Tasks"
                value={data.kpis.pendingTasks}
                subtitle="Open tasks assigned to you"
                icon={<ClockIcon className="size-4" />}
                tone="info"
                href="/tasks"
              />
              <MetricCard
                title="Tasks In Review"
                value={data.kpis.tasksInReview ?? 0}
                subtitle={`${data.kpis.tasksCompleted ?? 0} completed & approved`}
                icon={<CheckCircle2Icon className="size-4" />}
                tone="success"
                href="/tasks"
              />
              <MetricCard
                title="Overdue Tasks"
                value={data.kpis.overdueTasks}
                subtitle="Past deadline — needs attention"
                icon={<AlertCircleIcon className="size-4" />}
                tone="danger"
                href="/tasks"
              />
            </div>
          ) : (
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
              {data.capabilities.canViewQueries ? (
                <MetricCard
                  title="Active Client Queries"
                  value={data.kpis.activeClientQueries ?? 0}
                  subtitle="In qualification & proposal"
                  icon={<BriefcaseIcon className="size-4" />}
                  tone="warning"
                  href="/sales/queries"
                />
              ) : null}
              <MetricCard
                title="Projects On Hold"
                value={data.kpis.projectsOnHold}
                subtitle="Paused pending client"
                icon={<PauseCircleIcon className="size-4" />}
                tone="warning"
                href="/projects"
              />
            </div>
          )}

          <Card
            className={
              data.highPriorityProjects.length > 0
                ? "border-amber-500/50 bg-amber-500/5"
                : undefined
            }
          >
            <CardHeader className="pb-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <AlertTriangleIcon
                    className={
                      data.highPriorityProjects.length > 0
                        ? "size-4 text-amber-600 dark:text-amber-400"
                        : "size-4 text-muted-foreground"
                    }
                  />
                  <div>
                    <CardTitle className="text-base">Active High Priority Projects</CardTitle>
                    <CardDescription>
                      Unresolved high-priority escalations requiring developer acknowledgement and
                      Sales / Sales Manager / CEO resolution. Resolved items leave this list
                      automatically.
                    </CardDescription>
                  </div>
                </div>
                <Badge
                  variant={data.highPriorityProjects.length > 0 ? "destructive" : "secondary"}
                >
                  {data.highPriorityProjects.length} Active
                </Badge>
              </div>
            </CardHeader>
            <CardContent>
              {data.highPriorityProjects.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  No unresolved high-priority projects right now.
                </p>
              ) : (
                <div className="space-y-3">
                  {data.highPriorityProjects.map((hp) => (
                    <div
                      key={hp.escalationId}
                      className="flex flex-col justify-between gap-3 rounded-lg border bg-background p-3.5 md:flex-row md:items-center"
                    >
                      <div className="min-w-0 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <Link
                            href={`/projects/${hp.projectId}`}
                            className="font-mono text-xs font-semibold text-primary hover:underline"
                          >
                            {hp.projectCode}
                          </Link>
                          <span className="truncate text-sm font-semibold">{hp.projectTitle}</span>
                          <Badge variant="destructive" className="text-[11px]">
                            HIGH PRIORITY
                          </Badge>
                          <Badge variant="outline" className="text-[11px]">
                            {hp.daysElapsed === 0
                              ? "Escalated today"
                              : hp.daysElapsed === 1
                                ? "1 day passed"
                                : `${hp.daysElapsed} days passed`}
                          </Badge>
                          {hp.currentUserPendingAck ? (
                            <Badge className="bg-amber-600 text-[11px] text-white">
                              Needs Your Ack
                            </Badge>
                          ) : null}
                        </div>
                        <p className="text-xs text-foreground">
                          <span className="font-medium text-muted-foreground">Reason:</span>{" "}
                          {hp.reason}
                        </p>
                        <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                          <span>
                            {hp.clientName} · Escalated by {hp.escalatedByName} (
                            {formatDateTime(hp.escalatedAt)})
                          </span>
                          <span>·</span>
                          <span>
                            Dev Ack: {hp.acknowledgedCount}/{hp.requiredDeveloperCount}
                          </span>
                          {hp.developers.map((dev) => (
                            <Badge
                              key={dev.employeeId}
                              variant={dev.acknowledged ? "secondary" : "outline"}
                              className="text-[10px]"
                            >
                              {dev.name}: {dev.acknowledged ? "Acknowledged" : "Pending"}
                            </Badge>
                          ))}
                        </div>
                      </div>
                      <div className="shrink-0">
                        <Button size="sm" variant="outline" render={<Link href={`/projects/${hp.projectId}`} />}>
                          Open Project
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          {data.kpis.overdueMilestones > 0 || data.kpis.overdueTasks > 0 ? (
            <Card className="border-red-500/40 bg-red-500/5">
              <CardHeader className="pb-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <AlertCircleIcon className="size-4 text-red-600 dark:text-red-400" />
                    <div>
                      <CardTitle className="text-base">Overdue Timeline Alerts</CardTitle>
                      <CardDescription>
                        Milestones and tasks that crossed their scheduled deadline. Daily reminder
                        notifications are sent to assigned developers and the Project Manager until
                        completed.
                      </CardDescription>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant="destructive">
                      {data.kpis.overdueMilestones} Overdue Milestone(s)
                    </Badge>
                    <Badge variant="destructive">
                      {data.kpis.overdueTasks} Overdue Task(s)
                    </Badge>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <div className="space-y-2">
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Overdue Milestones
                  </p>
                  {data.milestonesSummary.filter((m) => m.isOverdue).length === 0 ? (
                    <p className="text-xs text-muted-foreground">No overdue milestones.</p>
                  ) : (
                    data.milestonesSummary
                      .filter((m) => m.isOverdue)
                      .map((ms) => (
                        <Link
                          key={ms.id}
                          href={`/milestones/${ms.id}`}
                          className="flex items-center justify-between gap-2 rounded-md border bg-background p-2.5 hover:bg-muted/40"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="truncate text-xs font-semibold">{ms.title}</span>
                              <Badge variant="destructive" className="text-[10px]">
                                {ms.daysOverdue === 1
                                  ? "1 day overdue"
                                  : `${ms.daysOverdue} days overdue`}
                              </Badge>
                            </div>
                            <p className="text-[11px] text-muted-foreground">
                              {ms.projectCode} · Due {formatDate(ms.deadline)} · {ms.progressPercent}%
                            </p>
                          </div>
                          <StatusBadge status={ms.status} />
                        </Link>
                      ))
                  )}
                </div>
                <div className="space-y-2">
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Overdue Tasks
                  </p>
                  {data.upcomingDeadlines.filter((t) => t.isOverdue).length === 0 ? (
                    <p className="text-xs text-muted-foreground">No overdue tasks.</p>
                  ) : (
                    data.upcomingDeadlines
                      .filter((t) => t.isOverdue)
                      .map((task) => (
                        <Link
                          key={task.id}
                          href={`/tasks/${task.id}`}
                          className="flex items-center justify-between gap-2 rounded-md border bg-background p-2.5 hover:bg-muted/40"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="font-mono text-[11px] font-semibold text-primary">
                                {task.taskCode}
                              </span>
                              <Badge variant="destructive" className="text-[10px]">
                                {task.daysOverdue === 1
                                  ? "1 day overdue"
                                  : `${task.daysOverdue} days overdue`}
                              </Badge>
                            </div>
                            <p className="truncate text-xs font-medium">{task.title}</p>
                            <p className="text-[11px] text-muted-foreground">
                              {task.projectCode} · Due {formatDate(task.deadline)}
                            </p>
                          </div>
                          <StatusBadge status={task.statusCode} />
                        </Link>
                      ))
                  )}
                </div>
              </CardContent>
            </Card>
          ) : null}

          <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
            <div className="space-y-6 xl:col-span-8">
              <Card>
                <CardHeader className="pb-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <CardTitle className="text-base">
                        {isDeveloperView ? "My Assigned Projects" : "Current Projects"}
                      </CardTitle>
                      <CardDescription>
                        {isDeveloperView
                          ? "Your active project assignments, weighted task progress, and deadlines"
                          : "Live weighted task progress, PM/SM assignments, and delivery deadlines"}
                      </CardDescription>
                    </div>
                    <Link
                      href={isDeveloperView ? "/projects/my-projects" : "/projects"}
                      className="text-xs font-medium text-primary hover:underline"
                    >
                      {isDeveloperView ? "My projects →" : "View all projects →"}
                    </Link>
                  </div>
                </CardHeader>
                <CardContent>
                  {data.currentProjects.length === 0 ? (
                    <EmptyState
                      title={isDeveloperView ? "No active assigned projects" : "No active projects"}
                      description={
                        isDeveloperView
                          ? "Projects assigned to you by a Project Manager will appear here."
                          : "Confirmed deals can be launched by a Project Assigner to create tracked projects."
                      }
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
                          <StatusBadge status={ms.isOverdue ? "Overdue" : ms.status} />
                        </div>
                        <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                          <span>{ms.projectCode}</span>
                          <span>
                            Due {formatDate(ms.deadline)}
                            {ms.isOverdue ? ` (${ms.daysOverdue}d overdue)` : ""}
                          </span>
                        </div>
                        <ProgressIndicator value={ms.progressPercent} showPercent={false} />
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>
            </div>
          </div>

          <div
            className={
              data.capabilities.canViewHandovers && !isDeveloperView
                ? "grid grid-cols-1 gap-6 lg:grid-cols-3"
                : "grid grid-cols-1 gap-6 lg:grid-cols-2"
            }
          >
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
                          {task.isOverdue ? (
                            <span className="text-[10px] font-semibold text-red-600 dark:text-red-400">
                              {task.daysOverdue}d overdue
                            </span>
                          ) : null}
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

            {data.capabilities.canViewHandovers && !isDeveloperView ? (
              <Card>
                <CardHeader className="pb-3">
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-base">Recent Shift Handovers</CardTitle>
                    <Link href="/handovers" className="text-xs font-medium text-primary hover:underline">
                      All →
                    </Link>
                  </div>
                  <CardDescription>Sales continuity transitions</CardDescription>
                </CardHeader>
                <CardContent className="space-y-2.5 text-xs">
                  {data.recentHandovers.length === 0 ? (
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
            ) : null}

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
