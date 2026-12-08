"use client";

import Link from "next/link";
import { Suspense, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { LayoutGridIcon, ListIcon, RocketIcon } from "lucide-react";
import { PageContainer } from "@/components/layout/page-container";
import { ProjectCard } from "@/components/projects/project-card";
import { ProjectTable } from "@/components/projects/project-table";
import { useRolePreview } from "@/components/providers/role-preview-provider";
import { EmptyState } from "@/components/shared/empty-state";
import { FilterToolbar } from "@/components/shared/filter-toolbar";
import { PageHeader } from "@/components/shared/page-header";
import { SearchInput } from "@/components/shared/search-input";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { PROJECTS, getClientById, type ProjectStatus } from "@/data";

const PROJECT_STATUS_FILTERS: ("All Projects" | ProjectStatus)[] = [
  "All Projects",
  "Draft",
  "Launched",
  "Assigned",
  "In Progress",
  "On Hold",
  "Internal Review",
  "Client Review",
  "Revision Required",
  "Delivered",
  "Cancelled",
];

function ProjectsListContent() {
  const searchParams = useSearchParams();
  const initialQuery = searchParams.get("q") ?? "";
  const { capabilities } = useRolePreview();

  const [search, setSearch] = useState(initialQuery);
  const [statusFilter, setStatusFilter] = useState<"All Projects" | ProjectStatus>("All Projects");
  const [viewMode, setViewMode] = useState<"table" | "cards">("table");

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return PROJECTS.filter((p) => {
      if (statusFilter !== "All Projects" && p.status !== statusFilter) return false;
      if (!q) return true;
      const client = getClientById(p.clientId);
      return (
        p.projectCode.toLowerCase().includes(q) ||
        p.title.toLowerCase().includes(q) ||
        (client?.companyName.toLowerCase().includes(q) ?? false)
      );
    });
  }, [search, statusFilter]);

  return (
    <PageContainer>
      <PageHeader
        title="All Projects"
        description="Agency project portfolio with full Project Manager, Sales Manager, and Developer visibility."
        actions={
          capabilities.canLaunchProject ? (
            <Button size="sm" render={<Link href="/projects/launches" />}>
              <RocketIcon className="mr-1.5 size-4" />
              Launch Project
            </Button>
          ) : (
            <Button
              size="sm"
              variant="outline"
              disabled
              title="Only Project Assigner & Admin can launch confirmed deals"
            >
              Launch Project (Assigner Only)
            </Button>
          )
        }
      />

      <FilterToolbar
        actions={
          <div className="flex items-center gap-1 rounded-md border bg-muted/40 p-0.5">
            <Button
              variant={viewMode === "table" ? "default" : "ghost"}
              size="xs"
              onClick={() => setViewMode("table")}
              aria-label="Table view"
            >
              <ListIcon className="mr-1 size-3.5" />
              Table
            </Button>
            <Button
              variant={viewMode === "cards" ? "default" : "ghost"}
              size="xs"
              onClick={() => setViewMode("cards")}
              aria-label="Card view"
            >
              <LayoutGridIcon className="mr-1 size-3.5" />
              Cards
            </Button>
          </div>
        }
      >
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder="Search code, title, client..."
        />
        <Select
          value={statusFilter}
          onValueChange={(v) => v && setStatusFilter(v as "All Projects" | ProjectStatus)}
        >
          <SelectTrigger className="w-48">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {PROJECT_STATUS_FILTERS.map((st) => (
              <SelectItem key={st} value={st}>
                {st}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </FilterToolbar>

      {filtered.length === 0 ? (
        <EmptyState title="No projects match your filters" />
      ) : viewMode === "table" ? (
        <ProjectTable projects={filtered} />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((project) => (
            <ProjectCard key={project.id} project={project} />
          ))}
        </div>
      )}
    </PageContainer>
  );
}

export default function ProjectsPage() {
  return (
    <Suspense fallback={<PageContainer>Loading projects...</PageContainer>}>
      <ProjectsListContent />
    </Suspense>
  );
}
