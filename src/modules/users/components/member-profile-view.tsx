"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowLeftIcon } from "lucide-react";
import { PageContainer } from "@/components/layout/page-container";
import { useAuthorization } from "@/components/providers/auth-session-provider";
import { EmptyState } from "@/components/shared/empty-state";
import { LoadingSkeleton } from "@/components/shared/loading-skeleton";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { UserAvatar } from "@/components/shared/user-avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatDate } from "@/lib/utils";
import { PERMISSION_CODES } from "@/modules/auth";
import type { MemberProfileDetailDto } from "@/modules/users";

export function MemberProfileView({ employeeId }: { employeeId: string }) {
  const { hasAnyPermission } = useAuthorization();
  const canBrowseDirectory = hasAnyPermission([
    PERMISSION_CODES.SYSTEM_MANAGE,
    PERMISSION_CODES.PROJECTS_ASSIGN_MANAGERS,
    PERMISSION_CODES.PROJECTS_ASSIGN_DEVELOPERS,
    PERMISSION_CODES.PROJECTS_ASSIGN_SALES_MEMBER,
  ]);

  const [profile, setProfile] = useState<MemberProfileDetailDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setErrorMessage(null);
      try {
        const res = await fetch(`/api/members/${employeeId}`, { cache: "no-store" });
        const json = (await res.json()) as {
          success: boolean;
          data?: MemberProfileDetailDto;
          error?: { message?: string };
        };
        if (cancelled) return;
        if (!res.ok || !json.success || !json.data) {
          setErrorMessage(json.error?.message ?? "Unable to load member profile.");
          return;
        }
        setProfile(json.data);
      } catch {
        if (!cancelled) setErrorMessage("Network error loading member profile.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [employeeId]);

  if (loading) {
    return (
      <PageContainer>
        <LoadingSkeleton rows={6} />
      </PageContainer>
    );
  }

  if (errorMessage || !profile) {
    return (
      <PageContainer>
        <EmptyState
          title="Member profile unavailable"
          description={errorMessage ?? "The requested member profile could not be loaded."}
          action={
            <Button
              variant="outline"
              render={<Link href={canBrowseDirectory ? "/members" : "/dashboard"} />}
            >
              {canBrowseDirectory ? "Back to Members" : "Back to Dashboard"}
            </Button>
          }
        />
      </PageContainer>
    );
  }

  return (
    <PageContainer>
      {canBrowseDirectory ? (
        <div className="mb-2">
          <Link
            href="/members"
            className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
          >
            <ArrowLeftIcon className="size-3.5" />
            Back to Members
          </Link>
        </div>
      ) : null}

      <PageHeader
        title={profile.name}
        description={`${profile.designation} · ${profile.department.name}`}
        badge={
          <Badge variant={profile.isActive ? "secondary" : "outline"}>
            {profile.isActive ? "Active" : "Inactive"}
          </Badge>
        }
        actions={
          <Button size="sm" variant="outline" render={<Link href={`/performance/${profile.employeeId}`} />}>
            View KPI Performance
          </Button>
        }
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader className="flex flex-row items-center gap-3 pb-3">
            <UserAvatar name={profile.name} size="lg" />
            <div className="min-w-0">
              <CardTitle className="text-base">{profile.name}</CardTitle>
              <CardDescription className="truncate">{profile.email}</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            <div>
              <div className="text-muted-foreground">Department</div>
              <div className="font-medium">{profile.department.name}</div>
            </div>
            <div>
              <div className="text-muted-foreground">Employment Type</div>
              <div className="font-medium">{profile.employmentType.replaceAll("_", " ")}</div>
            </div>
            <div>
              <div className="text-muted-foreground">Joined Date</div>
              <div className="font-medium">{formatDate(profile.joinedAt)}</div>
            </div>
            <div>
              <div className="mb-1 text-muted-foreground">Assigned Roles</div>
              <div className="flex flex-wrap gap-1.5">
                {profile.roles.map((r) => (
                  <Badge key={r.code} variant="secondary">
                    {r.name}
                  </Badge>
                ))}
              </div>
            </div>
            {profile.bio ? (
              <div>
                <div className="text-muted-foreground">Profile Bio</div>
                <p className="mt-0.5 text-muted-foreground">{profile.bio}</p>
              </div>
            ) : null}
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-base">
              Project Assignments ({profile.assignments.length})
            </CardTitle>
            <CardDescription>
              Active and historical project staffing records in PostgreSQL.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {profile.assignments.length === 0 ? (
              <p className="text-xs text-muted-foreground">No project assignments recorded yet.</p>
            ) : (
              profile.assignments.map((a) => (
                <Link
                  key={a.id}
                  href={`/projects/${a.projectId}`}
                  className="flex flex-col gap-1.5 rounded-lg border p-3 text-xs transition-colors hover:border-primary/40 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div>
                    <div className="font-semibold">
                      <span className="font-mono text-primary">{a.projectCode}</span> —{" "}
                      {a.projectTitle}
                    </div>
                    <div className="text-muted-foreground">
                      Role: {a.assignmentRole.replaceAll("_", " ")} · Assigned{" "}
                      {formatDate(a.assignedAt)}
                      {a.endedAt ? ` · Ended ${formatDate(a.endedAt)}` : ""}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant={a.endedAt ? "outline" : "default"}>
                      {a.endedAt ? "Ended" : "Active"}
                    </Badge>
                    <StatusBadge status={a.projectStatus} />
                  </div>
                </Link>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Active Tasks ({profile.activeTasks.length})</CardTitle>
          <CardDescription>Currently open leaf/execution tasks assigned to this member.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          {profile.activeTasks.length === 0 ? (
            <p className="text-xs text-muted-foreground">No active open tasks assigned.</p>
          ) : (
            profile.activeTasks.map((task) => (
              <Link
                key={task.id}
                href={`/tasks/${task.id}`}
                className="flex flex-col gap-1 rounded-md border p-3 text-xs transition-colors hover:border-primary/40 sm:flex-row sm:items-center sm:justify-between"
              >
                <div>
                  <div className="font-semibold">
                    <span className="font-mono text-primary">{task.taskCode}</span> — {task.title}
                  </div>
                  <div className="text-muted-foreground">
                    {task.projectCode} ({task.projectTitle}) · Due {formatDate(task.deadline)}
                  </div>
                </div>
                <StatusBadge status={task.statusName} />
              </Link>
            ))
          )}
        </CardContent>
      </Card>
    </PageContainer>
  );
}
