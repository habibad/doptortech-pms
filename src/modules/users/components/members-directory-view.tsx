"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { LayoutGridIcon, ListIcon } from "lucide-react";
import { PageContainer } from "@/components/layout/page-container";
import { EmptyState } from "@/components/shared/empty-state";
import { FilterToolbar } from "@/components/shared/filter-toolbar";
import { LoadingSkeleton } from "@/components/shared/loading-skeleton";
import { PageHeader } from "@/components/shared/page-header";
import { SearchInput } from "@/components/shared/search-input";
import { UserAvatar } from "@/components/shared/user-avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { DepartmentOptionDto, MemberDirectoryItemDto } from "@/modules/users";

export function MembersDirectoryView() {
  const [items, setItems] = useState<MemberDirectoryItemDto[]>([]);
  const [departments, setDepartments] = useState<DepartmentOptionDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [deptFilter, setDeptFilter] = useState("ALL");
  const [viewMode, setViewMode] = useState<"table" | "cards">("table");

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setErrorMessage(null);
      try {
        const res = await fetch("/api/members", { cache: "no-store" });
        const json = (await res.json()) as {
          success: boolean;
          data?: { items: MemberDirectoryItemDto[]; departments: DepartmentOptionDto[] };
          error?: { message?: string };
        };
        if (cancelled) return;
        if (!res.ok || !json.success || !json.data) {
          setErrorMessage(json.error?.message ?? "Unable to load agency member directory.");
          return;
        }
        setItems(json.data.items);
        setDepartments(json.data.departments);
      } catch {
        if (!cancelled) setErrorMessage("Network error loading agency members.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((m) => {
      if (deptFilter !== "ALL" && m.department.id !== deptFilter) return false;
      if (!q) return true;
      return (
        m.name.toLowerCase().includes(q) ||
        m.email.toLowerCase().includes(q) ||
        m.designation.toLowerCase().includes(q) ||
        m.department.name.toLowerCase().includes(q)
      );
    });
  }, [items, search, deptFilter]);

  return (
    <PageContainer>
      <PageHeader
        title="Agency Members"
        description="Live PostgreSQL employee directory showing organizational departments, canonical roles, and active workload."
        badge={<Badge variant="outline">{items.length} Members</Badge>}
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
          <SelectTrigger className="w-48">
            <SelectValue placeholder="All Departments" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All Departments</SelectItem>
            {departments.map((d) => (
              <SelectItem key={d.id} value={d.id}>
                {d.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </FilterToolbar>

      {loading ? (
        <LoadingSkeleton rows={6} />
      ) : errorMessage ? (
        <EmptyState title="Unable to load agency members" description={errorMessage} />
      ) : filtered.length === 0 ? (
        <EmptyState
          title="No members found"
          description="Try clearing the search term or department filter."
        />
      ) : viewMode === "table" ? (
        <div className="overflow-x-auto rounded-lg border bg-card">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/40">
                <TableHead>Member</TableHead>
                <TableHead>Department</TableHead>
                <TableHead>Canonical Roles</TableHead>
                <TableHead>Employment</TableHead>
                <TableHead className="text-right">Active Projects</TableHead>
                <TableHead className="text-right">Active Tasks</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((member) => (
                <TableRow key={member.employeeId} className="hover:bg-muted/30">
                  <TableCell>
                    <Link
                      href={`/members/${member.employeeId}`}
                      className="flex items-center gap-2.5 hover:text-primary"
                    >
                      <UserAvatar name={member.name} size="sm" />
                      <div>
                        <div className="flex items-center gap-1.5 font-medium">
                          <span>{member.name}</span>
                          {!member.isActive ? (
                            <Badge variant="outline" className="text-[10px]">
                              Inactive
                            </Badge>
                          ) : null}
                        </div>
                        <div className="text-xs text-muted-foreground">{member.designation}</div>
                      </div>
                    </Link>
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground">
                    {member.department.name}
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-wrap gap-1">
                      {member.roles.map((r) => (
                        <Badge key={r.code} variant="secondary" className="text-[10px]">
                          {r.name}
                        </Badge>
                      ))}
                    </div>
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground">
                    {member.employmentType.replaceAll("_", " ")}
                  </TableCell>
                  <TableCell className="text-right font-medium tabular-nums">
                    {member.activeProjectCount}
                  </TableCell>
                  <TableCell className="text-right font-medium tabular-nums">
                    {member.activeTaskCount}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((member) => (
            <Link key={member.employeeId} href={`/members/${member.employeeId}`} className="block">
              <Card className="h-full transition-colors hover:border-primary/40">
                <CardHeader className="flex flex-row items-center gap-3 pb-3">
                  <UserAvatar name={member.name} size="md" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-semibold text-sm">{member.name}</div>
                    <div className="truncate text-xs text-muted-foreground">
                      {member.designation}
                    </div>
                    <div className="truncate text-[11px] text-muted-foreground">{member.email}</div>
                  </div>
                </CardHeader>
                <CardContent className="space-y-3 text-xs">
                  <div className="flex flex-wrap gap-1">
                    <Badge variant="outline">{member.department.name}</Badge>
                    {member.roles.map((r) => (
                      <Badge key={r.code} variant="secondary">
                        {r.name}
                      </Badge>
                    ))}
                  </div>
                  <div className="grid grid-cols-2 gap-2 rounded-md bg-muted/40 p-2.5 text-center">
                    <div>
                      <div className="text-[10px] text-muted-foreground">Active Projects</div>
                      <div className="font-semibold tabular-nums">{member.activeProjectCount}</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-muted-foreground">Active Tasks</div>
                      <div className="font-semibold tabular-nums">{member.activeTaskCount}</div>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </PageContainer>
  );
}
