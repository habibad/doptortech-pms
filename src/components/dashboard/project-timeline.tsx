"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { AvatarStack } from "@/components/shared/avatar-stack";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getMemberById, type AgencyMember, type Project } from "@/data";
import { formatDate } from "@/lib/utils";

type TimelineFilter = "Week" | "Month" | "Quarter";

const WINDOW_RANGES: Record<TimelineFilter, { start: string; end: string; label: string }> = {
  Week: { start: "2026-12-07", end: "2026-12-14", label: "Dec 7 – Dec 14, 2026" },
  Month: { start: "2026-12-01", end: "2026-12-31", label: "December 2026" },
  Quarter: { start: "2026-10-01", end: "2026-12-31", label: "Q4 2026" },
};

function computeTimelineBar(startDate: string, endDate: string, winStart: string, winEnd: string) {
  const minMs = new Date(winStart).getTime();
  const maxMs = new Date(winEnd).getTime();
  const span = Math.max(1, maxMs - minMs);

  const s = Math.max(minMs, Math.min(maxMs, new Date(startDate).getTime()));
  const e = Math.max(s, Math.min(maxMs, new Date(endDate).getTime()));

  const leftPercent = ((s - minMs) / span) * 100;
  const widthPercent = Math.max(8, ((e - s) / span) * 100);

  return { leftPercent, widthPercent };
}

export function ProjectTimeline({ projects }: { projects: Project[] }) {
  const [filter, setFilter] = useState<TimelineFilter>("Quarter");
  const activeWindow = WINDOW_RANGES[filter];

  const activeProjects = useMemo(
    () => projects.filter((p) => p.status !== "Cancelled"),
    [projects],
  );

  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 pb-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <CardTitle className="text-base">Project Timeline</CardTitle>
          <CardDescription>
            Delivery schedule & team coverage ({activeWindow.label})
          </CardDescription>
        </div>
        <div className="flex items-center gap-1 rounded-lg border bg-muted/40 p-0.5">
          {(["Week", "Month", "Quarter"] as TimelineFilter[]).map((mode) => (
            <Button
              key={mode}
              variant={filter === mode ? "default" : "ghost"}
              size="xs"
              onClick={() => setFilter(mode)}
            >
              {mode}
            </Button>
          ))}
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {activeProjects.map((project) => {
          const teamIds = Array.from(
            new Set(
              [
                project.projectManagerId,
                project.salesManagerId,
                project.primaryDeveloperId,
                project.secondaryDeveloperId,
                ...project.additionalDeveloperIds,
              ].filter((id): id is string => Boolean(id)),
            ),
          );
          const teamMembers = teamIds
            .map((id) => getMemberById(id))
            .filter((m): m is AgencyMember => Boolean(m));

          const { leftPercent, widthPercent } = computeTimelineBar(
            project.launchDate,
            project.deadline,
            activeWindow.start,
            activeWindow.end,
          );

          return (
            <div
              key={project.id}
              className="grid grid-cols-1 items-center gap-3 rounded-lg border bg-background/60 p-3 md:grid-cols-12"
            >
              <div className="min-w-0 md:col-span-4">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[11px] font-semibold text-primary">
                    {project.projectCode}
                  </span>
                  <StatusBadge status={project.status} />
                </div>
                <Link
                  href={`/projects/${project.id}`}
                  className="mt-1 block truncate text-sm font-medium hover:text-primary"
                >
                  {project.title}
                </Link>
                <div className="mt-0.5 text-[11px] text-muted-foreground">
                  {formatDate(project.launchDate)} → {formatDate(project.deadline)}
                </div>
              </div>

              <div className="md:col-span-5">
                <div className="relative h-6 w-full overflow-hidden rounded-md bg-muted">
                  <div
                    className="absolute top-1 bottom-1 flex items-center rounded bg-primary/20 px-2"
                    style={{ left: `${leftPercent}%`, width: `${widthPercent}%` }}
                  >
                    <div
                      className="h-2 rounded-full bg-primary"
                      style={{ width: `${project.progress}%` }}
                    />
                  </div>
                </div>
                <div className="mt-1 flex items-center justify-between text-[11px] text-muted-foreground">
                  <span>Progress</span>
                  <span className="font-medium text-foreground tabular-nums">
                    {project.progress}%
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-between md:col-span-3 md:justify-end">
                <span className="text-xs text-muted-foreground md:hidden">Team</span>
                <AvatarStack members={teamMembers} max={4} size="xs" />
              </div>
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}
