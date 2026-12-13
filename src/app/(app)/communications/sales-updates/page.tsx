"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { PlusIcon, RefreshCwIcon } from "lucide-react";
import { toast } from "sonner";
import { PageContainer } from "@/components/layout/page-container";
import { useAuthorization } from "@/components/providers/auth-session-provider";
import { EmptyState } from "@/components/shared/empty-state";
import { LoadingSkeleton } from "@/components/shared/loading-skeleton";
import { PageHeader } from "@/components/shared/page-header";
import { UserAvatar } from "@/components/shared/user-avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { PERMISSION_CODES } from "@/modules/auth";
import type { ProjectSummaryDto, ProjectUpdateDto } from "@/modules/projects";
import { formatDate, formatDateTime } from "@/lib/utils";

const SELECT_CLS =
  "h-9 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground shadow-xs outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30";

export default function SalesUpdatesPage() {
  const { hasAnyPermission, hasPermission } = useAuthorization();
  const canPostUpdate = hasAnyPermission([
    PERMISSION_CODES.QUERIES_CREATE,
    PERMISSION_CODES.PROJECTS_ASSIGN_SALES_MEMBER,
    PERMISSION_CODES.PROJECTS_VERIFY_SALES_BRIEF,
    PERMISSION_CODES.SYSTEM_MANAGE,
  ]);

  const [updates, setUpdates] = useState<ProjectUpdateDto[]>([]);
  const [projects, setProjects] = useState<ProjectSummaryDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [projectId, setProjectId] = useState("");
  const [title, setTitle] = useState("");
  const [summary, setSummary] = useState("");
  const [newReq, setNewReq] = useState("");
  const [pendingActions, setPendingActions] = useState("");
  const [nextDate, setNextDate] = useState("");
  const [reloadNonce, setReloadNonce] = useState(0);

  const loadData = useCallback(() => {
    setLoading(true);
    setReloadNonce((n) => n + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function fetchUpdates() {
      try {
        const scope = hasPermission(PERMISSION_CODES.PROJECTS_READ_ALL) ? "all" : "my";
        const [updatesRes, projectsRes] = await Promise.all([
          fetch("/api/project-updates?updateType=SALES_UPDATE&pageSize=50", {
            cache: "no-store",
          }),
          fetch(`/api/projects?scope=${scope}&pageSize=100`, { cache: "no-store" }),
        ]);
        const updatesJson = (await updatesRes.json()) as {
          data?: { items: ProjectUpdateDto[] };
          error?: { message?: string };
        };
        const projectsJson = (await projectsRes.json()) as {
          data?: { items: ProjectSummaryDto[] };
        };
        if (cancelled) return;
        if (!updatesRes.ok || !updatesJson.data) {
          toast.error(updatesJson.error?.message ?? "Failed to load sales updates.");
          return;
        }
        setUpdates(updatesJson.data.items);
        const projList = projectsJson.data?.items ?? [];
        setProjects(projList);
        setProjectId((prev) => prev || projList[0]?.id || "");
      } catch {
        if (!cancelled) toast.error("Unable to load sales updates.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void fetchUpdates();
    return () => {
      cancelled = true;
    };
  }, [hasPermission, reloadNonce]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!projectId) {
      toast.error("Please select a project.");
      return;
    }
    if (title.trim().length < 3) {
      toast.error("Update title must be at least 3 characters.");
      return;
    }
    if (summary.trim().length < 5) {
      toast.error("Client communication summary must be at least 5 characters.");
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch(`/api/projects/${projectId}/updates`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          updateType: "SALES_UPDATE",
          visibility: "INTERNAL",
          title: title.trim(),
          content: summary.trim(),
          workCompleted: newReq.trim() || undefined,
          remainingWork: pendingActions.trim() || undefined,
          nextFollowUpAt: nextDate || undefined,
        }),
      });
      const json = (await response.json()) as {
        data?: ProjectUpdateDto;
        error?: { message?: string };
      };
      if (!response.ok || !json.data) {
        toast.error(json.error?.message ?? "Failed to post sales update.");
        return;
      }

      setUpdates((prev) => [json.data!, ...prev]);
      setTitle("");
      setSummary("");
      setNewReq("");
      setPendingActions("");
      setNextDate("");
      setOpen(false);
      toast.success("Sales project update saved.");
    } catch {
      toast.error("Failed to post sales update.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <PageContainer>
      <PageHeader
        title="Sales Project Updates"
        description="Structured sales communication summaries, emerging client requirements, and follow-up commitments."
        actions={
          <div className="flex items-center gap-2">
            <Button size="sm" variant="outline" onClick={() => void loadData()} disabled={loading}>
              <RefreshCwIcon className="mr-1.5 size-4" />
              Refresh
            </Button>
            {canPostUpdate ? (
              <Button size="sm" onClick={() => setOpen(true)} disabled={projects.length === 0}>
                <PlusIcon className="mr-1.5 size-4" />
                Post Sales Update
              </Button>
            ) : null}
          </div>
        }
      />

      {loading ? (
        <LoadingSkeleton rows={4} />
      ) : updates.length === 0 ? (
        <EmptyState
          title="No sales updates recorded yet"
          description="Client check-ins and sales updates posted against active projects will appear here."
        />
      ) : (
        <div className="space-y-4">
          {updates.map((upd) => {
            const structured = upd.structuredData ?? {};
            const newReqText =
              typeof structured.workCompleted === "string" ? structured.workCompleted : "None.";
            const pendingText =
              typeof structured.remainingWork === "string" ? structured.remainingWork : "—";

            return (
              <Card key={upd.id}>
                <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-2">
                  <div className="flex items-center gap-2.5">
                    <UserAvatar name={upd.authorName} size="sm" />
                    <div>
                      <div className="text-sm font-semibold">{upd.authorName}</div>
                      <div className="text-xs text-muted-foreground">
                        {formatDateTime(upd.createdAt)} ·{" "}
                        <Link
                          href={`/projects/${upd.projectId}`}
                          className="font-mono font-medium text-primary hover:underline"
                        >
                          {upd.projectCode ?? "Project"} — {upd.projectTitle ?? ""}
                        </Link>
                      </div>
                    </div>
                  </div>
                  <Badge variant="outline">{upd.visibility}</Badge>
                </CardHeader>
                <CardContent className="space-y-2 text-xs">
                  <div className="text-sm font-semibold text-foreground">{upd.title}</div>
                  <p className="text-sm text-foreground">{upd.content}</p>
                  <div className="grid grid-cols-1 gap-2 rounded-md bg-muted/40 p-3 md:grid-cols-3">
                    <div>
                      <span className="font-semibold text-foreground">New Requirements:</span>
                      <p className="mt-0.5 text-muted-foreground">{newReqText}</p>
                    </div>
                    <div>
                      <span className="font-semibold text-foreground">Pending Actions:</span>
                      <p className="mt-0.5 text-muted-foreground">{pendingText}</p>
                    </div>
                    <div>
                      <span className="font-semibold text-foreground">Next Follow-up:</span>
                      <p className="mt-0.5 text-muted-foreground">
                        {upd.nextFollowUpAt ? formatDate(upd.nextFollowUpAt) : "—"}
                      </p>
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Post Sales Project Update</DialogTitle>
            <DialogDescription>
              Saved directly to the project timeline and shared with Project Manager &amp; team.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-3">
            <Field>
              <FieldLabel>Project *</FieldLabel>
              <select
                className={SELECT_CLS}
                value={projectId}
                onChange={(e) => setProjectId(e.target.value)}
                required
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.projectCode} — {p.title}
                  </option>
                ))}
              </select>
            </Field>
            <Field>
              <FieldLabel>Update Title *</FieldLabel>
              <Input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Weekly client sync & feedback summary"
                required
              />
            </Field>
            <Field>
              <FieldLabel>Client Communication Summary *</FieldLabel>
              <Textarea
                rows={3}
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
                required
              />
            </Field>
            <Field>
              <FieldLabel>New Client Requirements (if any)</FieldLabel>
              <Input value={newReq} onChange={(e) => setNewReq(e.target.value)} />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field>
                <FieldLabel>Pending Actions</FieldLabel>
                <Input
                  value={pendingActions}
                  onChange={(e) => setPendingActions(e.target.value)}
                />
              </Field>
              <Field>
                <FieldLabel>Next Follow-up Date</FieldLabel>
                <Input type="date" value={nextDate} onChange={(e) => setNextDate(e.target.value)} />
              </Field>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? "Posting..." : "Post Update"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </PageContainer>
  );
}
