import Link from "next/link";
import { StatusBadge } from "@/components/shared/status-badge";
import { UserAvatar } from "@/components/shared/user-avatar";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { PROJECT_TASKS, PROJECTS, type AgencyMember } from "@/data";

export function MemberCard({ member }: { member: AgencyMember }) {
  const activeProjectsCount = PROJECTS.filter(
    (p) =>
      !["Delivered", "Cancelled"].includes(p.status) &&
      (p.projectAssignerId === member.id ||
        p.projectManagerId === member.id ||
        p.salesManagerId === member.id ||
        p.salesMemberId === member.id ||
        p.primaryDeveloperId === member.id ||
        p.secondaryDeveloperId === member.id ||
        p.additionalDeveloperIds.includes(member.id)),
  ).length;

  const assignedTasksCount = PROJECT_TASKS.filter((t) =>
    t.assigneeIds.includes(member.id),
  ).length;

  return (
    <Link href={`/members/${member.id}`} className="block">
      <Card className="h-full transition-colors hover:border-primary/40">
        <CardContent className="space-y-3 p-4">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-3">
              <UserAvatar member={member} size="lg" />
              <div className="min-w-0">
                <div className="truncate text-sm font-semibold">{member.name}</div>
                <div className="truncate text-xs text-muted-foreground">{member.designation}</div>
              </div>
            </div>
            <StatusBadge status={member.accountStatus} />
          </div>

          <div className="flex flex-wrap gap-1">
            {member.assignedRoles.map((r) => (
              <Badge key={r} variant="secondary" className="text-[10px]">
                {r}
              </Badge>
            ))}
          </div>

          <div className="grid grid-cols-3 gap-2 rounded-md bg-muted/40 p-2 text-center text-xs">
            <div>
              <div className="text-[10px] text-muted-foreground">Dept</div>
              <div className="truncate font-medium">{member.department}</div>
            </div>
            <div>
              <div className="text-[10px] text-muted-foreground">Projects</div>
              <div className="font-semibold tabular-nums">{activeProjectsCount}</div>
            </div>
            <div>
              <div className="text-[10px] text-muted-foreground">Tasks</div>
              <div className="font-semibold tabular-nums">{assignedTasksCount}</div>
            </div>
          </div>
        </CardContent>
      </Card>
    </Link>
  );
}
