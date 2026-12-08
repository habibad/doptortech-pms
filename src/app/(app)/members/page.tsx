"use client";

import { useMemo, useState } from "react";
import { LayoutGridIcon, ListIcon } from "lucide-react";
import { PageContainer } from "@/components/layout/page-container";
import { MemberCard } from "@/components/members/member-card";
import { MemberTable } from "@/components/members/member-table";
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
import { AGENCY_MEMBERS } from "@/data";

export default function MembersPage() {
  const [search, setSearch] = useState("");
  const [deptFilter, setDeptFilter] = useState("All");
  const [viewMode, setViewMode] = useState<"table" | "cards">("table");

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return AGENCY_MEMBERS.filter((m) => {
      if (deptFilter !== "All" && m.department !== deptFilter) return false;
      if (!q) return true;
      return (
        m.name.toLowerCase().includes(q) ||
        m.email.toLowerCase().includes(q) ||
        m.designation.toLowerCase().includes(q)
      );
    });
  }, [search, deptFilter]);

  return (
    <PageContainer>
      <PageHeader
        title="Agency Members"
        description="Employee directory showing project assignments, active workload, and role responsibilities."
      />

      <FilterToolbar
        actions={
          <div className="flex items-center gap-1 rounded-md border bg-muted/40 p-0.5">
            <Button
              variant={viewMode === "table" ? "default" : "ghost"}
              size="xs"
              onClick={() => setViewMode("table")}
            >
              <ListIcon className="mr-1 size-3.5" />
              Table
            </Button>
            <Button
              variant={viewMode === "cards" ? "default" : "ghost"}
              size="xs"
              onClick={() => setViewMode("cards")}
            >
              <LayoutGridIcon className="mr-1 size-3.5" />
              Cards
            </Button>
          </div>
        }
      >
        <SearchInput value={search} onChange={setSearch} placeholder="Search member, email, role..." />
        <Select value={deptFilter} onValueChange={(v) => v && setDeptFilter(v)}>
          <SelectTrigger className="w-44">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="All">All Departments</SelectItem>
            <SelectItem value="Executive">Executive</SelectItem>
            <SelectItem value="Project Delivery">Project Delivery</SelectItem>
            <SelectItem value="Sales & Growth">Sales &amp; Growth</SelectItem>
            <SelectItem value="Engineering">Engineering</SelectItem>
          </SelectContent>
        </Select>
      </FilterToolbar>

      {filtered.length === 0 ? (
        <EmptyState title="No members match your filter" />
      ) : viewMode === "table" ? (
        <MemberTable members={filtered} />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {filtered.map((member) => (
            <MemberCard key={member.id} member={member} />
          ))}
        </div>
      )}
    </PageContainer>
  );
}
