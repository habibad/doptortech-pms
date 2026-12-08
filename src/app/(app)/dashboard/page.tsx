import Link from "next/link";
import {
  ActivityIcon,
  AlertCircleIcon,
  BriefcaseIcon,
  CheckCircle2Icon,
  ClockIcon,
  FolderKanbanIcon,
  PauseCircleIcon,
  RocketIcon,
} from "lucide-react";
import { ActivityFeed } from "@/components/dashboard/activity-feed";
import { MetricCard } from "@/components/dashboard/metric-card";
import { ProjectSummaryCard } from "@/components/dashboard/project-summary-card";
import { ProjectTimeline } from "@/components/dashboard/project-timeline";
import { TaskStatusChart } from "@/components/dashboard/task-status-chart";
import { PageContainer } from "@/components/layout/page-container";
import { PageHeader } from "@/components/shared/page-header";
import { ProgressIndicator } from "@/components/shared/progress-indicator";
import { StatusBadge } from "@/components/shared/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  DEVELOPER_UPDATES,
  MILESTONES,
  PROJECT_ACTIVITIES,
  PROJECT_TASKS,
  PROJECTS,
  SALES_UPDATES,
  SHIFT_HANDOVER_NOTES,
  getDashboardKpiSummary,
  getMemberById,
  getProjectById,
  getTaskStatusDistribution,
} from "@/data";
import { formatDate } from "@/lib/utils";

export default function DashboardPage() {
  const kpis = getDashboardKpiSummary();
  const distribution = getTaskStatusDistribution();
  const currentProjects = PROJECTS.filter((p) => !["Delivered", "Cancelled"].includes(p.status));
  const overdueTasks = PROJECT_TASKS.filter(
    (t) => t.status !== "Approved / Completed" && t.deadline < "2026-12-08",
  );
  const upcomingDeadlines = [...PROJECT_TASKS]
    .filter((t) => t.status !== "Approved / Completed")
    .sort((a, b) => a.deadline.localeCompare(b.deadline))
    .slice(0, 4);

  return (
    <PageContainer>
      <PageHeader
        title="Agency Operations Dashboard"
        description="Unified visibility across client queries, launched projects, milestones, shift handovers, and developer delivery."
        badge={<Badge variant="secondary">Static Demo Workspace</Badge>}
        actions={
          <>
            <Button variant="outline" size="sm" render={<Link href="/sales/queries" />}>
              Client Queries
            </Button>
            <Button size="sm" render={<Link href="/projects/launches" />}>
              <RocketIcon className="mr-1.5 size-3.5" />
              Launch Project
            </Button>
          </>
        }
      />

      {/* 8 KPI Summary Cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard
          title="Total Projects"
          value={kpis.totalProjects}
          subtitle="Across all agency portfolios"
          icon={<FolderKanbanIcon className="size-4" />}
          tone="primary"
          href="/projects"
        />
        <MetricCard
          title="Active Projects"
          value={kpis.activeProjects}
          subtitle="Launched & executing"
          icon={<ActivityIcon className="size-4" />}
          tone="info"
          href="/projects"
        />
        <MetricCard
          title="Projects In Progress"
          value={kpis.projectsInProgress}
          subtitle="Active sprint delivery"
          icon={<RocketIcon className="size-4" />}
          tone="primary"
          href="/projects"
        />
        <MetricCard
          title="Projects Delivered"
          value={kpis.projectsDelivered}
          subtitle="Client delivery confirmed"
          icon={<CheckCircle2Icon className="size-4" />}
          tone="success"
          href="/projects"
        />
        <MetricCard
          title="Pending Tasks"
          value={kpis.pendingTasks}
          subtitle="Open across milestones"
          icon={<ClockIcon className="size-4" />}
          tone="info"
          href="/tasks"
        />
        <MetricCard
          title="Overdue Tasks"
          value={kpis.overdueTasks}
          subtitle="Requires PM escalation"
          icon={<AlertCircleIcon className="size-4" />}
          tone="danger"
          href="/tasks"
        />
        <MetricCard
          title="Active Client Queries"
          value={kpis.activeClientQueries}
          subtitle="In qualification & proposal"
          icon={<BriefcaseIcon className="size-4" />}
          tone="warning"
          href="/sales/queries"
        />
        <MetricCard
          title="Projects On Hold"
          value={kpis.projectsOnHold}
          subtitle="Paused pending client"
          icon={<PauseCircleIcon className="size-4" />}
          tone="warning"
          href="/projects"
        />
      </div>

      {/* Main Content Grid: Timeline + Task Distribution & Deadlines */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <div className="space-y-6 xl:col-span-8">
          <ProjectTimeline projects={PROJECTS} />

          {/* Current Projects Summary Cards */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-semibold tracking-tight">Current Projects</h2>
                <p className="text-xs text-muted-foreground">
                  Assigned PM, Sales Manager, and Developer hierarchy per project
                </p>
              </div>
              <Link href="/projects" className="text-xs font-medium text-primary hover:underline">
                View all projects →
              </Link>
            </div>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {currentProjects.slice(0, 4).map((project) => (
                <ProjectSummaryCard key={project.id} project={project} />
              ))}
            </div>
          </section>
        </div>

        {/* Right Contextual Column */}
        <div className="space-y-6 xl:col-span-4">
          <TaskStatusChart distribution={distribution} />

          <ActivityFeed activities={PROJECT_ACTIVITIES} limit={5} />

          {/* Milestone Summary */}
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
              {MILESTONES.slice(0, 4).map((ms) => {
                const prj = getProjectById(ms.projectId);
                return (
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
                      <span>{prj?.projectCode}</span>
                      <span>Due {formatDate(ms.deadline)}</span>
                    </div>
                    <ProgressIndicator value={ms.progress} showPercent={false} />
                  </div>
                );
              })}
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Bottom Operational Row: Upcoming Deadlines & Overdue, Recent Handovers, Recent Updates */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Upcoming & Overdue Deadlines</CardTitle>
            <CardDescription>
              {overdueTasks.length} overdue task(s) requiring immediate attention
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {upcomingDeadlines.map((task) => {
              const prj = getProjectById(task.projectId);
              const isOverdue = task.deadline < "2026-12-08";
              return (
                <Link
                  key={task.id}
                  href={`/tasks/${task.id}`}
                  className="flex items-center justify-between gap-2 rounded-md border p-2.5 transition-colors hover:bg-muted/40"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-[11px] font-semibold text-primary">
                        {task.taskCode}
                      </span>
                      {isOverdue ? <StatusBadge status="Overdue" /> : <StatusBadge status={task.status} />}
                    </div>
                    <p className="mt-0.5 truncate text-xs font-medium">{task.title}</p>
                    <p className="text-[11px] text-muted-foreground">{prj?.projectCode}</p>
                  </div>
                  <span className="shrink-0 text-[11px] font-medium text-muted-foreground">
                    {formatDate(task.deadline)}
                  </span>
                </Link>
              );
            })}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <CardTitle className="text-base">Recent Shift Handovers</CardTitle>
              <Link href="/handovers" className="text-xs font-medium text-primary hover:underline">
                View all →
              </Link>
            </div>
            <CardDescription>Sales shift continuity & acknowledgements</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {SHIFT_HANDOVER_NOTES.map((hnd) => {
              const prj = getProjectById(hnd.projectId);
              const outgoing = getMemberById(hnd.outgoingEmployeeId);
              const incoming = getMemberById(hnd.incomingEmployeeId);
              return (
                <Link
                  key={hnd.id}
                  href={`/handovers/${hnd.id}`}
                  className="block space-y-1 rounded-md border p-2.5 transition-colors hover:bg-muted/40"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] font-semibold text-primary">
                      {hnd.handoverCode} · {prj?.projectCode}
                    </span>
                    <StatusBadge status={hnd.acknowledgementStatus} />
                  </div>
                  <p className="line-clamp-2 text-xs text-muted-foreground">{hnd.pendingActions}</p>
                  <p className="text-[11px] text-foreground">
                    {outgoing?.name} → {incoming?.name}
                  </p>
                </Link>
              );
            })}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <CardTitle className="text-base">Recent Project Updates</CardTitle>
              <Link
                href="/communications/developer-updates"
                className="text-xs font-medium text-primary hover:underline"
              >
                Updates →
              </Link>
            </div>
            <CardDescription>Latest Sales & Developer status notes</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {DEVELOPER_UPDATES.slice(0, 2).map((upd) => {
              const author = getMemberById(upd.authorId);
              const prj = getProjectById(upd.projectId);
              return (
                <div key={upd.id} className="space-y-1 rounded-md border p-2.5">
                  <div className="flex items-center justify-between">
                    <Badge variant="outline" className="text-[10px]">
                      Dev Update · {prj?.projectCode}
                    </Badge>
                    {upd.hasBlocker ? <StatusBadge status="Blocked" /> : null}
                  </div>
                  <p className="line-clamp-2 text-xs text-foreground">{upd.technicalProgress}</p>
                  <p className="text-[11px] text-muted-foreground">
                    By {author?.name} · {formatDate(upd.updateDate)}
                  </p>
                </div>
              );
            })}
            {SALES_UPDATES.slice(0, 1).map((upd) => {
              const author = getMemberById(upd.authorId);
              const prj = getProjectById(upd.projectId);
              return (
                <div key={upd.id} className="space-y-1 rounded-md border p-2.5">
                  <Badge variant="outline" className="text-[10px]">
                    Sales Update · {prj?.projectCode}
                  </Badge>
                  <p className="line-clamp-2 text-xs text-foreground">
                    {upd.clientCommunicationSummary}
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    By {author?.name} · {formatDate(upd.updateDate)}
                  </p>
                </div>
              );
            })}
          </CardContent>
        </Card>
      </div>
    </PageContainer>
  );
}
