import Link from "next/link";
import { PageContainer } from "@/components/layout/page-container";
import { AvatarStack } from "@/components/shared/avatar-stack";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  AGENCY_TEAMS,
  PROJECT_TASKS,
  getMemberById,
  type AgencyMember,
} from "@/data";

export default function TeamsPage() {
  return (
    <PageContainer>
      <PageHeader
        title="Agency Teams"
        description="Organizational groupings by discipline. Team membership does not grant project assignment authority (Project Manager assigns Developers; Project Assigner assigns PM & Sales Manager)."
      />

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {AGENCY_TEAMS.map((team) => {
          const members = team.memberIds
            .map((id) => getMemberById(id))
            .filter((m): m is AgencyMember => Boolean(m));
          const activeTasksCount = PROJECT_TASKS.filter(
            (t) =>
              t.status !== "Approved / Completed" &&
              t.assigneeIds.some((id) => team.memberIds.includes(id)),
          ).length;

          return (
            <Link key={team.id} href={`/teams/${team.id}`} className="block">
              <Card className="h-full transition-colors hover:border-primary/40">
                <CardHeader className="pb-3">
                  <div className="flex items-center justify-between gap-2">
                    <CardTitle className="text-base">{team.name}</CardTitle>
                    <Badge variant="outline">{team.department}</Badge>
                  </div>
                  <CardDescription>{team.serviceFocus}</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4 text-xs">
                  <p className="text-muted-foreground">{team.description}</p>

                  <div className="grid grid-cols-3 gap-2 rounded-md bg-muted/40 p-2.5 text-center">
                    <div>
                      <div className="text-[10px] text-muted-foreground">Members</div>
                      <div className="font-semibold tabular-nums">{members.length}</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-muted-foreground">Projects</div>
                      <div className="font-semibold tabular-nums">{team.projectIds.length}</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-muted-foreground">Active Tasks</div>
                      <div className="font-semibold tabular-nums">{activeTasksCount}</div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between border-t pt-3">
                    <AvatarStack members={members} max={5} size="sm" />
                    <span className="font-medium text-primary">View team →</span>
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
