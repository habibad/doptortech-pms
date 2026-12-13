"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { RefreshCwIcon } from "lucide-react";
import { toast } from "sonner";
import { PageContainer } from "@/components/layout/page-container";
import { useAuthorization } from "@/components/providers/auth-session-provider";
import { EmptyState } from "@/components/shared/empty-state";
import { LoadingSkeleton } from "@/components/shared/loading-skeleton";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PERMISSION_CODES } from "@/modules/auth";
import { PROJECT_STATUS_LABELS, type ProjectSummaryDto } from "@/modules/projects";
import { formatDate } from "@/lib/utils";

export default function AssignmentOverviewPage() {
  const { hasPermission } = useAuthorization();
  const [projects, setProjects] = useState<ProjectSummaryDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [reloadNonce, setReloadNonce] = useState(0);

  const loadProjects = useCallback(() => {
    setLoading(true);
    setReloadNonce((n) => n + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function fetchProjects() {
      try {
        const scope = hasPermission(PERMISSION_CODES.PROJECTS_READ_ALL) ? "all" : "my";
        const response = await fetch(`/api/projects?scope=${scope}&pageSize=100`, {
          cache: "no-store",
        });
        const json = (await response.json()) as {
          data?: { items: ProjectSummaryDto[] };
          error?: { message?: string };
        };
        if (cancelled) return;
        if (!response.ok || !json.data) {
          toast.error(json.error?.message ?? "Failed to load project assignments.");
          return;
        }
        setProjects(json.data.items);
      } catch {
        if (!cancelled) toast.error("Unable to load project assignments.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void fetchProjects();
    return () => {
      cancelled = true;
    };
  }, [hasPermission, reloadNonce]);

  const activeNamesForRole = (
    p: ProjectSummaryDto,
    role: ProjectSummaryDto["assignments"][number]["assignmentRole"],
  ): string[] =>
    p.assignments
      .filter((a) => !a.endedAt && a.assignmentRole === role)
      .map((a) => a.employee.name);

  return (
    <PageContainer>
      <PageHeader
        title="Assignment Responsibility Overview"
        description="Agency-wide governance matrix enforcing Project Assigner, Project Manager, and Sales Manager assignment boundaries."
        actions={
          <Button size="sm" variant="outline" onClick={() => void loadProjects()} disabled={loading}>
            <RefreshCwIcon className="mr-1.5 size-4" />
            Refresh
          </Button>
        }
      />

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <Badge className="w-fit">1. Project Assigner</Badge>
            <CardTitle className="text-sm">Launches &amp; Assigns Managers</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Assigns <strong>Project Manager</strong> and <strong>Sales Manager</strong> at launch.
            Cannot directly assign Developers.
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <Badge className="w-fit" variant="secondary">
              2. Project Manager
            </Badge>
            <CardTitle className="text-sm">Developer Team Authority</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Assigns <strong>Primary Developer</strong>, <strong>Secondary Developer</strong>, and{" "}
            <strong>Additional Developers</strong>, plus dynamic task contribution percentages.
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <Badge className="w-fit" variant="outline">
              3. Sales Manager
            </Badge>
            <CardTitle className="text-sm">Client Sales Continuity</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Assigns dedicated <strong>Sales Member</strong> and verifies versioned Client Sales
            Briefs before execution starts.
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Active Project Assignment Matrix</CardTitle>
          <CardDescription>
            Live PostgreSQL assignment records across all launched agency projects
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {loading ? (
            <LoadingSkeleton rows={4} />
          ) : projects.length === 0 ? (
            <EmptyState
              title="No launched projects yet"
              description="Confirmed deals launched by a Project Assigner will appear here with PM, SM, Sales Member, and Developer assignments."
            />
          ) : (
            projects.map((p) => {
              const pm = activeNamesForRole(p, "PROJECT_MANAGER")[0] ?? "Unassigned";
              const sm = activeNamesForRole(p, "SALES_MANAGER")[0] ?? "Unassigned";
              const salesMember = activeNamesForRole(p, "SALES_MEMBER")[0] ?? "Unassigned";
              const primaryDev = activeNamesForRole(p, "PRIMARY_DEVELOPER")[0] ?? "Unassigned";
              const secondaryDev = activeNamesForRole(p, "SECONDARY_DEVELOPER")[0];
              const additionalDevs = activeNamesForRole(p, "ADDITIONAL_DEVELOPER");

              return (
                <div
                  key={p.id}
                  className="grid grid-cols-1 gap-3 rounded-lg border p-3 text-xs md:grid-cols-12 md:items-center"
                >
                  <div className="md:col-span-3">
                    <Link
                      href={`/projects/${p.id}`}
                      className="font-mono font-semibold text-primary hover:underline"
                    >
                      {p.projectCode}
                    </Link>
                    <div className="truncate font-medium text-foreground">{p.title}</div>
                    <div className="mt-1">
                      <StatusBadge status={PROJECT_STATUS_LABELS[p.status]} />
                    </div>
                  </div>
                  <div className="md:col-span-2">
                    <span className="text-muted-foreground">Launch Date:</span>
                    <div className="font-medium">{p.launchDate ? formatDate(p.launchDate) : "—"}</div>
                  </div>
                  <div className="md:col-span-2">
                    <span className="text-muted-foreground">PM (by Assigner):</span>
                    <div className="font-medium">{pm}</div>
                  </div>
                  <div className="md:col-span-2">
                    <span className="text-muted-foreground">SM / Sales Member:</span>
                    <div className="font-medium">
                      {sm} / {salesMember}
                    </div>
                  </div>
                  <div className="md:col-span-3">
                    <span className="text-muted-foreground">Developers (by PM):</span>
                    <div className="font-medium">
                      1° {primaryDev}
                      {secondaryDev ? ` · 2° ${secondaryDev}` : ""}
                      {additionalDevs.length > 0 ? ` · +${additionalDevs.join(", ")}` : ""}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </CardContent>
      </Card>
    </PageContainer>
  );
}
