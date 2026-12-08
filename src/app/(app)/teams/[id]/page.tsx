import Link from "next/link";
import { ArrowLeftIcon } from "lucide-react";
import { PageContainer } from "@/components/layout/page-container";
import { MemberCard } from "@/components/members/member-card";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  PROJECT_TASKS,
  getMemberById,
  getProjectById,
  getTeamById,
  type AgencyMember,
  type Project,
} from "@/data";

export default async function TeamDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const team = getTeamById(id);

  if (!team) {
    return (
      <PageContainer>
        <EmptyState
          title="Team not found"
          action={
            <Button variant="outline" render={<Link href="/teams" />}>
              Back to Teams
            </Button>
          }
        />
      </PageContainer>
    );
  }

  const members = team.memberIds
    .map((mId) => getMemberById(mId))
    .filter((m): m is AgencyMember => Boolean(m));
  const projects = team.projectIds
    .map((pId) => getProjectById(pId))
    .filter((p): p is Project => Boolean(p));
  const activeTasks = PROJECT_TASKS.filter(
    (t) =>
      t.status !== "Approved / Completed" &&
      t.assigneeIds.some((mId) => team.memberIds.includes(mId)),
  );

  return (
    <PageContainer>
      <div className="mb-2">
        <Link
          href="/teams"
          className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeftIcon className="size-3.5" />
          Back to Teams
        </Link>
      </div>

      <PageHeader
        title={team.name}
        description={`${team.department} · ${team.serviceFocus}`}
        badge={<Badge variant="outline">Organizational Grouping</Badge>}
      />

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Workload &amp; Recent Activity</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          <p className="text-muted-foreground">{team.description}</p>
          <div className="flex flex-wrap gap-6 pt-2 text-xs">
            <span>
              <strong>Members:</strong> {members.length}
            </span>
            <span>
              <strong>Projects Touched:</strong> {projects.length}
            </span>
            <span>
              <strong>Active Tasks:</strong> {activeTasks.length}
            </span>
          </div>
          <div className="rounded-md bg-muted/40 p-2.5 text-xs">
            <strong>Recent Activity:</strong> {team.recentActivity}
          </div>
        </CardContent>
      </Card>

      <section className="space-y-3">
        <h2 className="text-base font-semibold">Team Members</h2>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {members.map((member) => (
            <MemberCard key={member.id} member={member} />
          ))}
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold">Associated Projects</h2>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {projects.map((p) => (
            <Link key={p.id} href={`/projects/${p.id}`} className="block">
              <Card className="hover:border-primary/40">
                <CardContent className="flex items-center justify-between p-4">
                  <div>
                    <div className="font-mono text-xs font-semibold text-primary">
                      {p.projectCode}
                    </div>
                    <div className="text-sm font-medium">{p.title}</div>
                  </div>
                  <StatusBadge status={p.status} />
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
      </section>
    </PageContainer>
  );
}
