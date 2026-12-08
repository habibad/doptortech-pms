import Link from "next/link";
import { ArrowLeftIcon } from "lucide-react";
import { ActivityFeed } from "@/components/dashboard/activity-feed";
import { PageContainer } from "@/components/layout/page-container";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { UserAvatar } from "@/components/shared/user-avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  PROJECT_ACTIVITIES,
  PROJECT_TASKS,
  PROJECTS,
  getMemberById,
  getPerformanceByEmployeeId,
} from "@/data";
import { formatDate } from "@/lib/utils";

export default async function MemberDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const member = getMemberById(id);

  if (!member) {
    return (
      <PageContainer>
        <EmptyState
          title="Member not found"
          action={
            <Button variant="outline" render={<Link href="/members" />}>
              Back to Members
            </Button>
          }
        />
      </PageContainer>
    );
  }

  const assignedProjects = PROJECTS.filter(
    (p) =>
      p.projectAssignerId === member.id ||
      p.projectManagerId === member.id ||
      p.salesManagerId === member.id ||
      p.salesMemberId === member.id ||
      p.primaryDeveloperId === member.id ||
      p.secondaryDeveloperId === member.id ||
      p.additionalDeveloperIds.includes(member.id),
  );
  const assignedTasks = PROJECT_TASKS.filter((t) => t.assigneeIds.includes(member.id));
  const activities = PROJECT_ACTIVITIES.filter((a) => a.actorId === member.id);
  const performance = getPerformanceByEmployeeId(member.id);

  const getRoleInProject = (p: (typeof PROJECTS)[number]) => {
    const roles: string[] = [];
    if (p.projectAssignerId === member.id) roles.push("Project Assigner");
    if (p.projectManagerId === member.id) roles.push("Project Manager");
    if (p.salesManagerId === member.id) roles.push("Sales Manager");
    if (p.salesMemberId === member.id) roles.push("Sales Member");
    if (p.primaryDeveloperId === member.id) roles.push("Primary Developer");
    if (p.secondaryDeveloperId === member.id) roles.push("Secondary Developer");
    if (p.additionalDeveloperIds.includes(member.id)) roles.push("Additional Developer");
    return roles.join(", ");
  };

  return (
    <PageContainer>
      <div className="mb-2">
        <Link
          href="/members"
          className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeftIcon className="size-3.5" />
          Back to Members
        </Link>
      </div>

      <PageHeader
        title={member.name}
        description={`${member.designation} · ${member.department} · ${member.email}`}
        badge={<StatusBadge status={member.accountStatus} />}
        actions={
          performance ? (
            <Button variant="outline" size="sm" render={<Link href={`/performance/${member.id}`} />}>
              Open KPI Analytics
            </Button>
          ) : null
        }
      />

      <Tabs defaultValue="overview" className="space-y-4">
        <TabsList className="flex h-auto flex-wrap justify-start">
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="projects">Assigned Projects ({assignedProjects.length})</TabsTrigger>
          <TabsTrigger value="tasks">Assigned Tasks ({assignedTasks.length})</TabsTrigger>
          <TabsTrigger value="activity">Activity History</TabsTrigger>
          <TabsTrigger value="performance">Performance</TabsTrigger>
          <TabsTrigger value="assignments">Assignment History</TabsTrigger>
        </TabsList>

        <TabsContent value="overview">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <Card className="md:col-span-2">
              <CardHeader>
                <CardTitle className="text-base">Employee Profile</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4 text-sm">
                <div className="flex items-center gap-4">
                  <UserAvatar member={member} size="lg" />
                  <div>
                    <div className="text-base font-semibold">{member.name}</div>
                    <div className="text-xs text-muted-foreground">{member.designation}</div>
                    <div className="mt-1 flex flex-wrap gap-1.5">
                      {member.assignedRoles.map((role) => (
                        <Badge key={role} variant="secondary" className="text-[11px]">
                          {role}
                        </Badge>
                      ))}
                    </div>
                  </div>
                </div>
                <p className="text-muted-foreground">{member.bio}</p>
                <div className="flex flex-wrap gap-1.5">
                  {member.skills.map((skill) => (
                    <Badge key={skill} variant="outline" className="text-xs">
                      {skill}
                    </Badge>
                  ))}
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">Workload Summary</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2.5 text-sm">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Employment Type</span>
                  <span className="font-medium">{member.employmentType}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Joined</span>
                  <span className="font-medium">{formatDate(member.joinedAt)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Assigned Projects</span>
                  <span className="font-semibold">{assignedProjects.length}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Assigned Tasks</span>
                  <span className="font-semibold">{assignedTasks.length}</span>
                </div>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="projects">
          <Card>
            <CardContent className="space-y-2.5 pt-6">
              {assignedProjects.map((p) => (
                <Link
                  key={p.id}
                  href={`/projects/${p.id}`}
                  className="flex items-center justify-between rounded-lg border p-3 hover:bg-muted/40"
                >
                  <div>
                    <div className="font-mono text-xs font-semibold text-primary">
                      {p.projectCode}
                    </div>
                    <div className="text-sm font-medium">{p.title}</div>
                    <div className="text-xs text-muted-foreground">Role: {getRoleInProject(p)}</div>
                  </div>
                  <StatusBadge status={p.status} />
                </Link>
              ))}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="tasks">
          <Card>
            <CardContent className="space-y-2.5 pt-6">
              {assignedTasks.length === 0 ? (
                <p className="text-sm text-muted-foreground">No engineering tasks assigned.</p>
              ) : (
                assignedTasks.map((t) => (
                  <Link
                    key={t.id}
                    href={`/tasks/${t.id}`}
                    className="flex items-center justify-between rounded-lg border p-3 hover:bg-muted/40"
                  >
                    <div>
                      <div className="font-mono text-xs font-semibold text-primary">
                        {t.taskCode}
                      </div>
                      <div className="text-sm font-medium">{t.title}</div>
                    </div>
                    <StatusBadge status={t.status} />
                  </Link>
                ))
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="activity">
          {activities.length === 0 ? (
            <EmptyState title="No recent logged activity" />
          ) : (
            <ActivityFeed activities={activities} title="Member Activity History" limit={20} />
          )}
        </TabsContent>

        <TabsContent value="performance">
          {!performance ? (
            <EmptyState
              title="Insufficient Data"
              description="No eligible KPI evaluation data exists for this member in the current period."
            />
          ) : (
            <Card>
              <CardHeader className="flex flex-row items-center justify-between">
                <div>
                  <CardTitle className="text-base">{performance.periodLabel} KPI Summary</CardTitle>
                  <p className="text-xs text-muted-foreground">{performance.formulaType}</p>
                </div>
                <StatusBadge status={performance.resultStatus} />
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                <div className="text-2xl font-bold">
                  {performance.finalScore !== null ? `${performance.finalScore}%` : "Insufficient Data"}
                </div>
                <Button variant="outline" size="sm" render={<Link href={`/performance/${member.id}`} />}>
                  View Detailed KPI Breakdown
                </Button>
              </CardContent>
            </Card>
          )}
        </TabsContent>

        <TabsContent value="assignments">
          <Card>
            <CardContent className="space-y-2.5 pt-6">
              {assignedProjects.map((p) => (
                <div key={p.id} className="flex items-center justify-between rounded-lg border p-3 text-sm">
                  <div>
                    <div className="font-medium">{p.projectCode} — {p.title}</div>
                    <div className="text-xs text-muted-foreground">
                      Assigned Role: {getRoleInProject(p)}
                    </div>
                  </div>
                  <span className="text-xs text-muted-foreground">
                    Since {formatDate(p.launchDate)}
                  </span>
                </div>
              ))}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </PageContainer>
  );
}
