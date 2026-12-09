"use client";

import { useMemo, useState } from "react";
import { ActivityFeed } from "@/components/dashboard/activity-feed";
import { PageContainer } from "@/components/layout/page-container";
import { FilterToolbar } from "@/components/shared/filter-toolbar";
import { PageHeader } from "@/components/shared/page-header";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { PROJECT_ACTIVITIES, PROJECTS } from "@/data";

export default function ProjectTimelinePage() {
  const [projectFilter, setProjectFilter] = useState("All");
  const [typeFilter, setTypeFilter] = useState("All");

  const eventTypes = Array.from(new Set(PROJECT_ACTIVITIES.map((a) => a.eventType)));

  const filtered = useMemo(() => {
    return PROJECT_ACTIVITIES.filter((item) => {
      if (projectFilter !== "All" && item.projectId !== projectFilter) return false;
      if (typeFilter !== "All" && item.eventType !== typeFilter) return false;
      return true;
    });
  }, [projectFilter, typeFilter]);

  return (
    <PageContainer>
      <PageHeader
        title="Project Activity Timeline"
        description="Unified chronological stream of launches, assignments, task updates, deliverable reviews, and shift handovers."
      />

      <FilterToolbar>
        <Select value={projectFilter} onValueChange={(v) => v && setProjectFilter(v)}>
          <SelectTrigger className="w-60">
            <SelectValue placeholder="Filter by project">
              {projectFilter === "All"
                ? "All Projects"
                : (() => {
                    const p = PROJECTS.find((item) => item.id === projectFilter);
                    return p ? `${p.projectCode} — ${p.title}` : projectFilter;
                  })()}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="All">All Projects</SelectItem>
            {PROJECTS.map((p) => (
              <SelectItem key={p.id} value={p.id}>
                {p.projectCode} — {p.title}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select value={typeFilter} onValueChange={(v) => v && setTypeFilter(v)}>
          <SelectTrigger className="w-52">
            <SelectValue placeholder="Filter by event" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="All">All Event Types</SelectItem>
            {eventTypes.map((type) => (
              <SelectItem key={type} value={type}>
                {type}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </FilterToolbar>

      <ActivityFeed
        activities={filtered}
        title={`Timeline Events (${filtered.length})`}
        description="Chronological operational records"
        limit={50}
      />
    </PageContainer>
  );
}
