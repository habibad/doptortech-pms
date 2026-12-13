"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ActivityIcon, RefreshCwIcon } from "lucide-react";
import { PageContainer } from "@/components/layout/page-container";
import { EmptyState } from "@/components/shared/empty-state";
import { FilterToolbar } from "@/components/shared/filter-toolbar";
import { LoadingSkeleton } from "@/components/shared/loading-skeleton";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import type { ProjectActivityDto } from "@/modules/projects";
import { formatDateTime } from "@/lib/utils";

interface TimelineEnvelope {
  success: boolean;
  data?: {
    items: ProjectActivityDto[];
    pagination: { page: number; pageSize: number; total: number; totalPages: number };
  };
  error?: { message?: string };
}

const SELECT_CLS =
  "h-9 rounded-md border border-input bg-background px-3 text-sm text-foreground shadow-xs outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30";

export function ProjectTimelineView() {
  const [activities, setActivities] = useState<ProjectActivityDto[]>([]);
  const [pagination, setPagination] = useState({ page: 1, pageSize: 30, total: 0, totalPages: 1 });
  const [eventFilter, setEventFilter] = useState("ALL");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  const refresh = useCallback(() => {
    setLoading(true);
    setErrorMessage(null);
    setReloadNonce((n) => n + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const params = new URLSearchParams({ page: String(page), pageSize: "30" });
        if (eventFilter !== "ALL") params.set("eventType", eventFilter);

        const res = await fetch(`/api/projects/activities?${params.toString()}`, {
          cache: "no-store",
        });
        const payload = (await res.json()) as TimelineEnvelope;
        if (!res.ok || !payload.success || !payload.data) {
          throw new Error(payload.error?.message ?? "Failed to load activity timeline.");
        }
        if (!cancelled) {
          setActivities(payload.data.items);
          setPagination(payload.data.pagination);
          setErrorMessage(null);
        }
      } catch (err) {
        if (!cancelled) {
          setErrorMessage(
            err instanceof Error ? err.message : "Failed to load activity timeline.",
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [page, eventFilter, reloadNonce]);

  return (
    <PageContainer>
      <PageHeader
        title="Project Activity Timeline"
        description="Unified chronological audit and execution stream across projects, assignments, briefs, milestones, tasks, and deliverables."
        badge={
          <Badge variant="outline" className="tabular-nums">
            {pagination.total} Events
          </Badge>
        }
        actions={
          <Button variant="outline" size="sm" onClick={refresh} disabled={loading}>
            <RefreshCwIcon className="mr-1.5 size-3.5" />
            Refresh
          </Button>
        }
      />

      <FilterToolbar>
        <select
          aria-label="Filter by event type"
          value={eventFilter}
          onChange={(e) => {
            setEventFilter(e.target.value);
            setPage(1);
          }}
          className={SELECT_CLS}
        >
          <option value="ALL">All Event Types</option>
          <option value="PROJECT_LAUNCHED">Project Launched</option>
          <option value="PROJECT_ASSIGNED">Project Assigned</option>
          <option value="SALES_BRIEF_CREATED">Sales Brief Created</option>
          <option value="SALES_BRIEF_VERIFIED">Sales Brief Verified</option>
          <option value="MILESTONE_CREATED">Milestone Created</option>
          <option value="TASK_CREATED">Task Created</option>
          <option value="TASK_ASSIGNED">Task Assigned</option>
          <option value="TASK_STATUS_CHANGED">Task Status Changed</option>
          <option value="DELIVERABLE_SUBMITTED">Deliverable Submitted</option>
          <option value="DELIVERABLE_REVIEWED">Deliverable Reviewed</option>
          <option value="CLIENT_APPROVAL_RECORDED">Client Approval</option>
          <option value="PROJECT_DELIVERY_CONFIRMED">Delivery Confirmed</option>
          <option value="SCOPE_CHANGE_REVIEWED">Scope Change Reviewed</option>
        </select>
      </FilterToolbar>

      {errorMessage ? (
        <div className="flex items-center justify-between rounded-md border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          <span>{errorMessage}</span>
          <Button size="sm" variant="outline" onClick={refresh}>
            Retry
          </Button>
        </div>
      ) : null}

      {loading ? (
        <LoadingSkeleton rows={6} />
      ) : activities.length === 0 ? (
        <EmptyState
          title="No project activities recorded yet"
          description="Launch a project and begin execution to populate the activity stream."
        />
      ) : (
        <div className="space-y-2.5">
          {activities.map((item) => (
            <Card key={item.id}>
              <CardContent className="flex flex-wrap items-start justify-between gap-2 pt-4 text-sm">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <ActivityIcon className="size-4 text-primary" />
                    {item.projectCode ? (
                      <Link
                        href={`/projects/${item.projectId}`}
                        className="font-mono text-xs font-semibold text-primary hover:underline"
                      >
                        {item.projectCode}
                      </Link>
                    ) : null}
                    <Badge variant="outline" className="text-[10px]">
                      {item.eventType}
                    </Badge>
                  </div>
                  <p className="text-xs text-foreground">{item.description}</p>
                  <div className="text-[11px] text-muted-foreground">
                    By {item.actorName} ({item.actorDesignation})
                  </div>
                </div>
                <span className="text-xs text-muted-foreground">
                  {formatDateTime(item.createdAt)}
                </span>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {pagination.totalPages > 1 ? (
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span>
            Page {pagination.page} of {pagination.totalPages}
          </span>
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={page <= 1 || loading}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              Previous
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={page >= pagination.totalPages || loading}
              onClick={() => setPage((p) => p + 1)}
            >
              Next
            </Button>
          </div>
        </div>
      ) : null}
    </PageContainer>
  );
}
