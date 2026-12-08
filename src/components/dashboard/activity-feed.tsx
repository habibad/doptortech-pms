import Link from "next/link";
import {
  ArrowLeftRightIcon,
  CheckCircle2Icon,
  Code2Icon,
  FileCheck2Icon,
  MessageSquareIcon,
  RocketIcon,
  UserPlusIcon,
} from "lucide-react";
import { UserAvatar } from "@/components/shared/user-avatar";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getMemberById, getProjectById, type ProjectActivityEvent } from "@/data";
import { formatDateTime } from "@/lib/utils";

const EVENT_ICON_MAP: Record<ProjectActivityEvent["eventType"], typeof RocketIcon> = {
  "Project Launched": RocketIcon,
  "Assignment Changed": UserPlusIcon,
  "Task Status Changed": CheckCircle2Icon,
  "Sales Update": MessageSquareIcon,
  "Developer Update": Code2Icon,
  "Client Feedback": MessageSquareIcon,
  "Scope Change Request": FileCheck2Icon,
  "Deliverable Submitted": FileCheck2Icon,
  "Deliverable Reviewed": FileCheck2Icon,
  "Shift Handover": ArrowLeftRightIcon,
  "Project Status Changed": RocketIcon,
};

export function ActivityFeed({
  activities,
  title = "Recent Activity Feed",
  description = "Live operational stream across sales, delivery, and engineering",
  limit = 6,
}: {
  activities: ProjectActivityEvent[];
  title?: string;
  description?: string;
  limit?: number;
}) {
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base">{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {activities.slice(0, limit).map((event) => {
          const actor = getMemberById(event.actorId);
          const project = getProjectById(event.projectId);
          const Icon = EVENT_ICON_MAP[event.eventType] ?? RocketIcon;

          return (
            <div key={event.id} className="flex items-start gap-3 border-b pb-3 last:border-b-0 last:pb-0">
              <UserAvatar member={actor} size="sm" />
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs font-semibold text-foreground">{actor?.name}</span>
                  <Badge variant="outline" className="gap-1 px-1.5 py-0 text-[10px]">
                    <Icon className="size-2.5" />
                    {event.eventType}
                  </Badge>
                  {project ? (
                    <Link
                      href={`/projects/${project.id}`}
                      className="font-mono text-[11px] font-medium text-primary hover:underline"
                    >
                      {project.projectCode}
                    </Link>
                  ) : null}
                </div>
                <p className="text-xs text-muted-foreground">{event.description}</p>
                <p className="text-[10px] text-muted-foreground/80">
                  {formatDateTime(event.createdAt)}
                </p>
              </div>
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}
