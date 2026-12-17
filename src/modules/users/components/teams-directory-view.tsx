"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { PageContainer } from "@/components/layout/page-container";
import { AvatarStack } from "@/components/shared/avatar-stack";
import { EmptyState } from "@/components/shared/empty-state";
import { LoadingSkeleton } from "@/components/shared/loading-skeleton";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { TeamsDirectoryDto } from "@/modules/users";

export function TeamsDirectoryView() {
  const [data, setData] = useState<TeamsDirectoryDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setErrorMessage(null);
      try {
        const res = await fetch("/api/teams", { cache: "no-store" });
        const json = (await res.json()) as {
          success: boolean;
          data?: TeamsDirectoryDto;
          error?: { message?: string };
        };
        if (cancelled) return;
        if (!res.ok || !json.success || !json.data) {
          setErrorMessage(json.error?.message ?? "Unable to load organizational teams.");
          return;
        }
        setData(json.data);
      } catch {
        if (!cancelled) setErrorMessage("Network error loading teams directory.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <PageContainer>
      <PageHeader
        title="Agency Teams & Departments"
        description="Read-only organizational groupings stored in PostgreSQL. Project staffing authority remains strictly project-scoped (Project Assigner assigns PM & SM; Project Manager assigns Developers; Sales Manager assigns Sales Member)."
      />

      {loading ? (
        <LoadingSkeleton rows={5} />
      ) : errorMessage || !data ? (
        <EmptyState
          title="Unable to load teams"
          description={errorMessage ?? "Teams data could not be retrieved."}
        />
      ) : (
        <div className="space-y-6">
          {/* Active Departments Summary */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {data.departments.map((dept) => (
              <Card key={dept.id}>
                <CardHeader className="pb-2">
                  <CardDescription className="text-xs">Department</CardDescription>
                  <CardTitle className="text-base">{dept.name}</CardTitle>
                </CardHeader>
                <CardContent className="text-xs text-muted-foreground">
                  <span className="text-lg font-semibold text-foreground tabular-nums">
                    {dept.activeMemberCount}
                  </span>{" "}
                  active employees
                </CardContent>
              </Card>
            ))}
          </div>

          {data.teams.length === 0 ? (
            <EmptyState
              title="No organizational teams configured"
              description="Active project delivery uses role-based assignments directly on projects rather than static team rosters. View Assignment Overview or Agency Members for staffing details."
              action={
                <Link
                  href="/assignments"
                  className="inline-flex h-8 items-center rounded-md border bg-background px-3 text-xs font-medium hover:bg-muted"
                >
                  Open Assignment Overview
                </Link>
              }
            />
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {data.teams.map((team) => (
                <Link key={team.id} href={`/teams/${team.id}`} className="block">
                  <Card className="h-full transition-colors hover:border-primary/40">
                    <CardHeader className="pb-3">
                      <div className="flex items-center justify-between gap-2">
                        <CardTitle className="text-base">{team.name}</CardTitle>
                        <Badge variant="outline">{team.departmentName}</Badge>
                      </div>
                      <CardDescription>{team.serviceFocus}</CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-4 text-xs">
                      {team.description ? (
                        <p className="text-muted-foreground">{team.description}</p>
                      ) : null}

                      <div className="grid grid-cols-2 gap-2 rounded-md bg-muted/40 p-2.5 text-center">
                        <div>
                          <div className="text-[10px] text-muted-foreground">Active Members</div>
                          <div className="font-semibold tabular-nums">{team.memberCount}</div>
                        </div>
                        <div>
                          <div className="text-[10px] text-muted-foreground">Open Member Tasks</div>
                          <div className="font-semibold tabular-nums">{team.activeTaskCount}</div>
                        </div>
                      </div>

                      <div className="flex items-center justify-between border-t pt-3">
                        <AvatarStack
                          members={team.members.map((m) => ({
                            id: m.employeeId,
                            name: m.name,
                            designation: m.designation,
                          }))}
                          max={5}
                          size="sm"
                        />
                        <span className="font-medium text-primary">View team →</span>
                      </div>
                    </CardContent>
                  </Card>
                </Link>
              ))}
            </div>
          )}
        </div>
      )}
    </PageContainer>
  );
}
