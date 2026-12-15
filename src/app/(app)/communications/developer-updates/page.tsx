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
import { StatusBadge } from "@/components/shared/status-badge";
import { UserAvatar } from "@/components/shared/user-avatar";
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
import type {
  ProjectSummaryDto,
  ProjectUpdateCommentDto,
  ProjectUpdateDto,
} from "@/modules/projects";
import { formatDateTime } from "@/lib/utils";

const SELECT_CLS =
  "h-9 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground shadow-xs outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30";

export default function DeveloperUpdatesPage() {
  const { hasAnyPermission, hasPermission } = useAuthorization();
  const canPostUpdate = hasAnyPermission([
    PERMISSION_CODES.DELIVERABLES_SUBMIT,
    PERMISSION_CODES.TASKS_MANAGE,
    PERMISSION_CODES.SYSTEM_MANAGE,
  ]);

  const [updates, setUpdates] = useState<ProjectUpdateDto[]>([]);
  const [projects, setProjects] = useState<ProjectSummaryDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [projectId, setProjectId] = useState("");
  const [title, setTitle] = useState("");
  const [progress, setProgress] = useState("");
  const [completedWork, setCompletedWork] = useState("");
  const [blockers, setBlockers] = useState("");
  const [pendingWork, setPendingWork] = useState("");
  const [referenceUrl, setReferenceUrl] = useState("");
  const [reloadNonce, setReloadNonce] = useState(0);
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});
  const [commentingId, setCommentingId] = useState<string | null>(null);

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
          fetch("/api/project-updates?updateType=DEVELOPER_UPDATE&pageSize=50", {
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
          toast.error(updatesJson.error?.message ?? "Failed to load developer updates.");
          return;
        }
        setUpdates(updatesJson.data.items);
        const projList = projectsJson.data?.items ?? [];
        setProjects(projList);
        setProjectId((prev) => prev || projList[0]?.id || "");
      } catch {
        if (!cancelled) toast.error("Unable to load developer updates.");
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
    if (progress.trim().length < 5) {
      toast.error("Technical progress summary must be at least 5 characters.");
      return;
    }

    setSubmitting(true);
    try {
      const hasBlocker = Boolean(
        blockers.trim() && blockers.trim().toLowerCase() !== "none",
      );
      const response = await fetch(`/api/projects/${projectId}/updates`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          updateType: "DEVELOPER_UPDATE",
          visibility: "INTERNAL",
          title: title.trim(),
          content: progress.trim(),
          hasBlocker,
          workCompleted: completedWork.trim() || undefined,
          blockerDetails: hasBlocker ? blockers.trim() : undefined,
          remainingWork: pendingWork.trim() || undefined,
          referenceUrl: referenceUrl.trim() || undefined,
        }),
      });
      const json = (await response.json()) as {
        data?: ProjectUpdateDto;
        error?: { message?: string };
      };
      if (!response.ok || !json.data) {
        toast.error(json.error?.message ?? "Failed to post developer update.");
        return;
      }

      setUpdates((prev) => [json.data!, ...prev]);
      setTitle("");
      setProgress("");
      setCompletedWork("");
      setBlockers("");
      setPendingWork("");
      setReferenceUrl("");
      setOpen(false);
      window.dispatchEvent(new CustomEvent("doptortech:notifications-changed"));
      toast.success("Developer technical update saved.");
    } catch {
      toast.error("Failed to post developer update.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleAddComment = async (updateId: string) => {
    const content = (commentDrafts[updateId] ?? "").trim();
    if (content.length < 2) {
      toast.error("Comment must be at least 2 characters.");
      return;
    }
    setCommentingId(updateId);
    try {
      const response = await fetch(`/api/project-updates/${updateId}/comments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content }),
      });
      const json = (await response.json()) as {
        data?: ProjectUpdateCommentDto;
        error?: { message?: string };
      };
      if (!response.ok || !json.data) {
        toast.error(json.error?.message ?? "Failed to post comment.");
        return;
      }
      const createdComment = json.data;
      setUpdates((prev) =>
        prev.map((item) =>
          item.id === updateId
            ? { ...item, comments: [...(item.comments ?? []), createdComment] }
            : item,
        ),
      );
      setCommentDrafts((prev) => ({ ...prev, [updateId]: "" }));
      window.dispatchEvent(new CustomEvent("doptortech:notifications-changed"));
      toast.success("Comment posted and project developers notified.");
    } catch {
      toast.error("Failed to post comment.");
    } finally {
      setCommentingId(null);
    }
  };

  return (
    <PageContainer>
      <PageHeader
        title="Developer Technical Updates"
        description="Engineering progress reports, completed work, active blockers, and PM support requests."
        actions={
          <div className="flex items-center gap-2">
            <Button size="sm" variant="outline" onClick={() => void loadData()} disabled={loading}>
              <RefreshCwIcon className="mr-1.5 size-4" />
              Refresh
            </Button>
            {canPostUpdate ? (
              <Button size="sm" onClick={() => setOpen(true)} disabled={projects.length === 0}>
                <PlusIcon className="mr-1.5 size-4" />
                Post Technical Update
              </Button>
            ) : null}
          </div>
        }
      />

      {loading ? (
        <LoadingSkeleton rows={4} />
      ) : updates.length === 0 ? (
        <EmptyState
          title="No developer updates recorded yet"
          description="Technical updates posted by Developers or Project Managers on active projects will appear here."
        />
      ) : (
        <div className="space-y-4">
          {updates.map((upd) => {
            const structured = upd.structuredData ?? {};
            const workDone =
              typeof structured.workCompleted === "string" ? structured.workCompleted : "—";
            const blockerText =
              typeof structured.blockerDetails === "string"
                ? structured.blockerDetails
                : upd.hasBlocker
                  ? "Blocker flagged"
                  : "None.";
            const remaining =
              typeof structured.remainingWork === "string" ? structured.remainingWork : "—";
            const refLink =
              typeof structured.referenceUrl === "string" ? structured.referenceUrl : null;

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
                  <StatusBadge status={upd.hasBlocker ? "Blocked" : "In Progress"} />
                </CardHeader>
                <CardContent className="space-y-2 text-xs">
                  <div className="text-sm font-semibold text-foreground">{upd.title}</div>
                  <p className="text-sm text-foreground">{upd.content}</p>
                  <div className="grid grid-cols-1 gap-3 rounded-md bg-muted/40 p-3 md:grid-cols-2 lg:grid-cols-4">
                    <div>
                      <span className="font-semibold text-foreground">Completed Work:</span>
                      <p className="mt-0.5 text-muted-foreground">{workDone}</p>
                    </div>
                    <div>
                      <span className="font-semibold text-foreground">Current Blockers:</span>
                      <p className="mt-0.5 text-muted-foreground">{blockerText}</p>
                    </div>
                    <div>
                      <span className="font-semibold text-foreground">Pending Work:</span>
                      <p className="mt-0.5 text-muted-foreground">{remaining}</p>
                    </div>
                    <div>
                      <span className="font-semibold text-foreground">Reference:</span>
                      <p className="mt-0.5 truncate text-muted-foreground">{refLink ?? "—"}</p>
                    </div>
                  </div>
                  {(upd.comments?.length ?? 0) > 0 ? (
                    <div className="space-y-1.5 rounded-md border bg-muted/20 p-2.5">
                      <div className="text-[11px] font-semibold text-foreground">
                        PM &amp; Team Comments ({upd.comments!.length})
                      </div>
                      {upd.comments!.map((c) => (
                        <div key={c.id} className="text-xs">
                          <span className="font-semibold text-foreground">{c.authorName}</span>{" "}
                          <span className="text-[11px] text-muted-foreground">
                            ({c.authorDesignation})
                          </span>
                          : <span className="text-foreground">{c.content}</span>
                          <span className="ml-2 text-[10px] text-muted-foreground">
                            {formatDateTime(c.createdAt)}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : null}
                  {canPostUpdate ? (
                    <div className="flex gap-2 pt-1">
                      <Input
                        value={commentDrafts[upd.id] ?? ""}
                        onChange={(e) =>
                          setCommentDrafts((prev) => ({ ...prev, [upd.id]: e.target.value }))
                        }
                        placeholder="Add PM feedback or developer reply..."
                        className="h-8 text-xs"
                      />
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={commentingId === upd.id}
                        onClick={() => void handleAddComment(upd.id)}
                      >
                        {commentingId === upd.id ? "Posting..." : "Comment"}
                      </Button>
                    </div>
                  ) : null}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Post Developer Technical Update</DialogTitle>
            <DialogDescription>
              Saved directly to the project timeline and visible to assigned team &amp; PM.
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
                placeholder="e.g., Auth module integration complete"
                required
              />
            </Field>
            <Field>
              <FieldLabel>Technical Progress Summary *</FieldLabel>
              <Textarea
                rows={2}
                value={progress}
                onChange={(e) => setProgress(e.target.value)}
                required
              />
            </Field>
            <Field>
              <FieldLabel>Completed Work</FieldLabel>
              <Input value={completedWork} onChange={(e) => setCompletedWork(e.target.value)} />
            </Field>
            <Field>
              <FieldLabel>Current Blockers (leave blank if none)</FieldLabel>
              <Input value={blockers} onChange={(e) => setBlockers(e.target.value)} />
            </Field>
            <Field>
              <FieldLabel>Pending Work</FieldLabel>
              <Input value={pendingWork} onChange={(e) => setPendingWork(e.target.value)} />
            </Field>
            <Field>
              <FieldLabel>Reference URL (PR / Staging Link)</FieldLabel>
              <Input
                value={referenceUrl}
                onChange={(e) => setReferenceUrl(e.target.value)}
                placeholder="https://..."
              />
            </Field>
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
