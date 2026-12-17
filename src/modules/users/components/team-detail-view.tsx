"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowLeftIcon } from "lucide-react";
import { PageContainer } from "@/components/layout/page-container";
import { EmptyState } from "@/components/shared/empty-state";
import { LoadingSkeleton } from "@/components/shared/loading-skeleton";
import { PageHeader } from "@/components/shared/page-header";
import { UserAvatar } from "@/components/shared/user-avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { TeamSummaryDto } from "@/modules/users";

export function TeamDetailView({ teamId }: { teamId: string }) {
  const [team, setTeam] = useState<TeamSummaryDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setErrorMessage(null);
      try {
        const res = await fetch(`/api/teams/${teamId}`, { cache: "no-store" });
        const json = (await res.json()) as {
          success: boolean;
          data?: TeamSummaryDto;
          error?: { message?: string };
        };
        if (cancelled) return;
        if (!res.ok || !json.success || !json.data) {
          setErrorMessage(json.error?.message ?? "Team record not found.");
          return;
        }
        setTeam(json.data);
      } catch {
        if (!cancelled) setErrorMessage("Network error loading team details.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [teamId]);

  if (loading) {
    return (
      <PageContainer>
        <LoadingSkeleton rows={5} />
      </PageContainer>
    );
  }

  if (errorMessage || !team) {
    return (
      <PageContainer>
        <EmptyState
          title="Team unavailable"
          description={errorMessage ?? "The requested team could not be found."}
          action={
            <Button variant="outline" render={<Link href="/teams" />}>
              Back to Teams
            </Button>
          }
        />
      </PageContainer>
    );
  }

  return (
    <PageContainer>
      <div className="mb-2">
        <Link
          href="/teams"
          className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeftIcon className="size-3.5" />
          Back to Teams
        </Link>
      </div>

      <PageHeader
        title={team.name}
        description={`${team.departmentName} · ${team.serviceFocus}`}
        badge={<Badge variant="outline">{team.memberCount} Active Members</Badge>}
      />

      {team.description ? (
        <p className="text-sm text-muted-foreground">{team.description}</p>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Active Team Members</CardTitle>
        </CardHeader>
        <CardContent>
          {team.members.length === 0 ? (
            <p className="text-xs text-muted-foreground">No active members linked to this team.</p>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {team.members.map((member) => (
                <Link
                  key={member.employeeId}
                  href={`/members/${member.employeeId}`}
                  className="block"
                >
                  <Card className="h-full transition-colors hover:border-primary/40">
                    <CardHeader className="flex flex-row items-center gap-3 pb-2">
                      <UserAvatar name={member.name} size="md" />
                      <div className="min-w-0">
                        <div className="truncate text-sm font-semibold">{member.name}</div>
                        <div className="truncate text-xs text-muted-foreground">
                          {member.designation}
                        </div>
                      </div>
                    </CardHeader>
                    <CardContent className="space-y-2 text-xs">
                      <div className="flex flex-wrap gap-1">
                        {member.roles.map((r) => (
                          <Badge key={r.code} variant="secondary" className="text-[10px]">
                            {r.name}
                          </Badge>
                        ))}
                      </div>
                      <div className="text-muted-foreground">
                        {member.activeProjectCount} projects · {member.activeTaskCount} active tasks
                      </div>
                    </CardContent>
                  </Card>
                </Link>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </PageContainer>
  );
}
