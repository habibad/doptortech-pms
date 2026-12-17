"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ArrowLeftIcon, ExternalLinkIcon, ShieldCheckIcon } from "lucide-react";
import { toast } from "sonner";
import { PageContainer } from "@/components/layout/page-container";
import { useAuthorization } from "@/components/providers/auth-session-provider";
import { EmptyState } from "@/components/shared/empty-state";
import { LoadingSkeleton } from "@/components/shared/loading-skeleton";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { PERMISSION_CODES } from "@/modules/auth";
import { DELIVERABLE_TYPE_LABELS, type DeliverableDto } from "@/modules/deliverables";
import { DELIVERABLE_STATUS_LABELS } from "@/modules/projects";
import { formatDateTime } from "@/lib/utils";

const SELECT_CLS =
  "h-9 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground shadow-xs outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30";

export function DeliverableDetailView({ deliverableId }: { deliverableId: string }) {
  const { user, hasPermission } = useAuthorization();
  const canReviewPermission = hasPermission(PERMISSION_CODES.DELIVERABLES_REVIEW);

  const [item, setItem] = useState<DeliverableDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  const [reviewOpen, setReviewOpen] = useState(false);
  const [decision, setDecision] = useState<"APPROVED" | "UNDER_REVIEW" | "REVISION_REQUIRED">("APPROVED");
  const [revisionCause, setRevisionCause] = useState<
    "DEVELOPER_DEFECT" | "SCOPE_CHANGE" | "CLIENT_REQUEST" | "REQUIREMENT_CLARIFICATION"
  >("DEVELOPER_DEFECT");
  const [feedback, setFeedback] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const refresh = useCallback(() => {
    setReloadNonce((n) => n + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/deliverables/${deliverableId}`, { cache: "no-store" })
      .then((res) => res.json())
      .then((payload: { success: boolean; data?: DeliverableDto; error?: { message?: string } }) => {
        if (cancelled) return;
        if (!payload.success || !payload.data) {
          setErrorMessage(payload.error?.message ?? "Deliverable not found.");
        } else {
          setItem(payload.data);
          setErrorMessage(null);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setErrorMessage(err instanceof Error ? err.message : "Failed to load deliverable.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [deliverableId, reloadNonce]);

  if (loading && !item) {
    return (
      <PageContainer>
        <LoadingSkeleton rows={5} />
      </PageContainer>
    );
  }

  if (errorMessage || !item) {
    return (
      <PageContainer>
        <EmptyState
          title="Deliverable unavailable"
          description={errorMessage ?? undefined}
          action={
            <Button variant="outline" render={<Link href="/deliverables" />}>
              Back to Deliverables
            </Button>
          }
        />
      </PageContainer>
    );
  }

  const isSelf = item.submittedById === user?.employeeId;
  const canReviewThis =
    canReviewPermission &&
    !isSelf &&
    (item.status === "SUBMITTED" || item.status === "UNDER_REVIEW");

  async function handleReviewSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!item) return;
    setSubmitting(true);
    setFormError(null);
    try {
      const res = await fetch(`/api/deliverables/${item.id}/review`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          decision,
          reviewType: "INTERNAL_REVIEW",
          ...(decision === "REVISION_REQUIRED" ? { revisionCause } : {}),
          feedback,
        }),
      });
      const payload = (await res.json()) as { success: boolean; error?: { message?: string } };
      if (!res.ok || !payload.success) {
        setFormError(payload.error?.message ?? "Failed to review deliverable.");
        return;
      }
      toast.success(`Deliverable updated to ${decision}.`);
      setReviewOpen(false);
      refresh();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Network error reviewing deliverable.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <PageContainer>
      <div className="mb-2 flex items-center gap-3 text-xs text-muted-foreground">
        <Link href="/deliverables" className="inline-flex items-center gap-1 hover:text-foreground">
          <ArrowLeftIcon className="size-3.5" />
          Back to Deliverables
        </Link>
        <span>·</span>
        <Link href={`/projects/${item.projectId}`} className="font-mono text-primary hover:underline">
          {item.projectCode}
        </Link>
        <span>·</span>
        <Link href={`/tasks/${item.taskId}`} className="font-mono text-primary hover:underline">
          {item.taskCode}
        </Link>
      </div>

      <PageHeader
        title={`${item.deliverableCode} (v${item.versionNumber}) — ${item.title}`}
        description={`Submitted by ${item.submittedByName} (${item.submittedByDesignation}) · ${formatDateTime(item.submittedAt)}`}
        badge={<StatusBadge status={DELIVERABLE_STATUS_LABELS[item.status]} />}
        actions={
          <div className="flex flex-wrap gap-2">
            {item.referenceUrl ? (
              <Button
                size="sm"
                variant="outline"
                render={<a href={item.referenceUrl} target="_blank" rel="noreferrer" />}
              >
                <ExternalLinkIcon className="mr-1.5 size-3.5" />
                Open Reference Link
              </Button>
            ) : null}
            {canReviewThis ? (
              <Button
                size="sm"
                onClick={() => {
                  setFormError(null);
                  setDecision("APPROVED");
                  setFeedback("");
                  setReviewOpen(true);
                }}
              >
                <ShieldCheckIcon className="mr-1.5 size-3.5" />
                Review Deliverable
              </Button>
            ) : null}
          </div>
        }
      />

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Deliverable Details</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div className="flex flex-wrap gap-2">
              <Badge variant="secondary">
                {DELIVERABLE_TYPE_LABELS[item.deliverableType] ?? item.deliverableType}
              </Badge>
              <Badge variant="outline">Version v{item.versionNumber}</Badge>
            </div>
            <div>
              <div className="text-xs text-muted-foreground">Description</div>
              <p className="mt-1 whitespace-pre-wrap text-xs text-foreground">{item.description}</p>
            </div>
            {item.approvedAt ? (
              <div className="text-xs text-emerald-700">
                ✓ Internally Approved: {formatDateTime(item.approvedAt)}
              </div>
            ) : null}
            {item.clientConfirmedAt ? (
              <div className="text-xs text-emerald-700">
                ✓ Confirmed in Final Delivery: {formatDateTime(item.clientConfirmedAt)}
              </div>
            ) : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Internal Review History</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            {item.reviews.length === 0 ? (
              <p className="text-muted-foreground">
                No reviews recorded yet. Only an authorized Project Manager (not the submitter)
                can approve or request revisions.
              </p>
            ) : (
              item.reviews.map((rev) => (
                <div key={rev.id} className="space-y-1 rounded border p-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <StatusBadge status={DELIVERABLE_STATUS_LABELS[rev.decision]} />
                    <span className="text-muted-foreground">{formatDateTime(rev.reviewedAt)}</span>
                  </div>
                  <p className="text-foreground">{rev.feedback}</p>
                  <div className="text-[11px] text-muted-foreground">
                    Reviewer: {rev.reviewerName} ({rev.reviewerDesignation})
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      <Dialog open={reviewOpen} onOpenChange={setReviewOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Review {item.deliverableCode}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleReviewSubmit} className="space-y-3">
            {formError ? (
              <div className="rounded border border-destructive/30 bg-destructive/10 p-2 text-xs text-destructive">
                {formError}
              </div>
            ) : null}
            <div className="space-y-1">
              <Label>Decision *</Label>
              <select
                value={decision}
                onChange={(e) =>
                  setDecision(
                    e.target.value as "APPROVED" | "UNDER_REVIEW" | "REVISION_REQUIRED",
                  )
                }
                className={SELECT_CLS}
              >
                <option value="APPROVED">Approve Deliverable</option>
                <option value="UNDER_REVIEW">Mark Under Review</option>
                <option value="REVISION_REQUIRED">Request Revision</option>
              </select>
            </div>
            {decision === "REVISION_REQUIRED" ? (
              <div className="space-y-1">
                <Label>Revision Cause (KPI Attribution)</Label>
                <select
                  value={revisionCause}
                  onChange={(e) =>
                    setRevisionCause(
                      e.target.value as
                        | "DEVELOPER_DEFECT"
                        | "SCOPE_CHANGE"
                        | "CLIENT_REQUEST"
                        | "REQUIREMENT_CLARIFICATION",
                    )
                  }
                  className={SELECT_CLS}
                >
                  <option value="DEVELOPER_DEFECT">Developer Defect / Quality Issue (Developer Fault)</option>
                  <option value="SCOPE_CHANGE">Approved Scope Change (Non-Fault)</option>
                  <option value="CLIENT_REQUEST">New Client Request (Non-Fault)</option>
                  <option value="REQUIREMENT_CLARIFICATION">Requirement Clarification (Non-Fault)</option>
                </select>
              </div>
            ) : null}
            <div className="space-y-1">
              <Label>Review Feedback *</Label>
              <Textarea
                required
                rows={3}
                value={feedback}
                onChange={(e) => setFeedback(e.target.value)}
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setReviewOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? "Submitting..." : "Submit Review"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </PageContainer>
  );
}
