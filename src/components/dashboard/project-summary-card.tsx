import Link from "next/link";
import { CalendarIcon } from "lucide-react";
import { PriorityBadge } from "@/components/shared/priority-badge";
import { ProgressIndicator } from "@/components/shared/progress-indicator";
import { StatusBadge } from "@/components/shared/status-badge";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { getClientById, getMemberById, type Project } from "@/data";
import { formatDate } from "@/lib/utils";

export function ProjectSummaryCard({ project }: { project: Project }) {
  const client = getClientById(project.clientId);
  const pm = getMemberById(project.projectManagerId);
  const sm = getMemberById(project.salesManagerId);
  const primaryDev = getMemberById(project.primaryDeveloperId);
  const secondaryDev = project.secondaryDeveloperId
    ? getMemberById(project.secondaryDeveloperId)
    : undefined;
  const additionalDevs = project.additionalDeveloperIds
    .map((id) => getMemberById(id)?.name)
    .filter((n): n is string => Boolean(n));

  return (
    <Card className="flex flex-col justify-between transition-colors hover:border-primary/40">
      <CardHeader className="space-y-2 pb-3">
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-xs font-semibold text-primary">
            {project.projectCode}
          </span>
          <div className="flex items-center gap-1.5">
            <PriorityBadge priority={project.priority} />
            <StatusBadge status={project.status} />
          </div>
        </div>
        <div>
          <Link
            href={`/projects/${project.id}`}
            className="line-clamp-1 text-base font-semibold tracking-tight hover:text-primary"
          >
            {project.title}
          </Link>
          <p className="text-xs text-muted-foreground">{client?.companyName ?? "Unknown Client"}</p>
        </div>
      </CardHeader>
      <CardContent className="space-y-3 pt-0 text-xs">
        <ProgressIndicator value={project.progress} label="Completion" />

        <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 rounded-md bg-muted/40 p-2.5">
          <div>
            <span className="text-[11px] text-muted-foreground">Project Manager</span>
            <p className="truncate font-medium text-foreground">{pm?.name ?? "Unassigned"}</p>
          </div>
          <div>
            <span className="text-[11px] text-muted-foreground">Sales Manager</span>
            <p className="truncate font-medium text-foreground">{sm?.name ?? "Unassigned"}</p>
          </div>
          <div>
            <span className="text-[11px] text-muted-foreground">Primary Dev</span>
            <p className="truncate font-medium text-foreground">
              {primaryDev?.name ?? "Unassigned"}
            </p>
          </div>
          <div>
            <span className="text-[11px] text-muted-foreground">Secondary Dev</span>
            <p className="truncate font-medium text-foreground">{secondaryDev?.name ?? "—"}</p>
          </div>
          <div className="col-span-2">
            <span className="text-[11px] text-muted-foreground">Additional Developers: </span>
            <span className="font-medium text-foreground">
              {additionalDevs.length > 0 ? additionalDevs.join(", ") : "None"}
            </span>
          </div>
        </div>

        <div className="flex items-center justify-between border-t pt-2.5 text-muted-foreground">
          <span className="inline-flex items-center gap-1">
            <CalendarIcon className="size-3.5" />
            Deadline: {formatDate(project.deadline)}
          </span>
          <Link href={`/projects/${project.id}`} className="font-medium text-primary hover:underline">
            Open →
          </Link>
        </div>
      </CardContent>
    </Card>
  );
}
