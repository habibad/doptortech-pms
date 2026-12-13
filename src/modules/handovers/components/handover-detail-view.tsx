"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import {
  ArrowLeftIcon,
  BanIcon,
  CheckCircle2Icon,
  Edit3Icon,
  GitBranchPlusIcon,
  SendIcon,
  XCircleIcon,
} from "lucide-react";
import { toast } from "sonner";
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { PERMISSION_CODES } from "@/modules/auth";
import {
  HANDOVER_STATUS_LABELS,
  type HandoverDto,
  type HandoverMetadataDto,
} from "@/modules/handovers";
import { formatDate, formatDateTime } from "@/lib/utils";

const SELECT_CLS =
  "h-9 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground shadow-xs outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30";

export function HandoverDetailView({ handoverId }: { handoverId: string }) {
  const router = useRouter();
  const { user, hasPermission } = useAuthorization();

  const [handover, setHandover] = useState<HandoverDto | null>(null);
  const [metadata, setMetadata] = useState<HandoverMetadataDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  // Action dialogs
  const [ackOpen, setAckOpen] = useState(false);
  const [ackNote, setAckNote] = useState("");
  const [rejectOpen, setRejectOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState("");
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const [editOrReviseMode, setEditOrReviseMode] = useState<"edit" | "revise" | null>(null);

  // Draft edit / controlled revision fields
  const [incomingId, setIncomingId] = useState("");
  const [title, setTitle] = useState("");
  const [lastComm, setLastComm] = useState("");
  const [convStatus, setConvStatus] = useState("");
  const [latestReqs, setLatestReqs] = useState("");
  const [pendingActs, setPendingActs] = useState("");
  const [unresolved, setUnresolved] = useState("");
  const [importantNotes, setImportantNotes] = useState("");
  const [refLinks, setRefLinks] = useState("");
  const [nextFollowUp, setNextFollowUp] = useState("");

  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const refresh = useCallback(() => {
    setErrorMessage(null);
    setReloadNonce((n) => n + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const [detailRes, metaRes] = await Promise.all([
          fetch(`/api/handovers/${handoverId}`, { cache: "no-store" }),
          fetch("/api/handovers/metadata", { cache: "no-store" }),
        ]);

        const detailJson = (await detailRes.json()) as {
          success: boolean;
          data?: HandoverDto;
          error?: { message?: string };
        };
        const metaJson = (await metaRes.json()) as {
          success: boolean;
          data?: HandoverMetadataDto;
        };

        if (cancelled) return;
        if (!detailRes.ok || !detailJson.success || !detailJson.data) {
          setErrorMessage(detailJson.error?.message ?? "Shift handover record not found.");
          return;
        }
        setHandover(detailJson.data);
        setErrorMessage(null);
        if (metaJson.success && metaJson.data) {
          setMetadata(metaJson.data);
        }
      } catch {
        if (!cancelled) {
          setErrorMessage("Network error loading shift handover.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [handoverId, reloadNonce]);

  if (loading && !handover) {
    return (
      <PageContainer>
        <LoadingSkeleton rows={6} />
      </PageContainer>
    );
  }

  if (errorMessage || !handover) {
    return (
      <PageContainer>
        <EmptyState
          title="Handover unavailable"
          description={errorMessage ?? "Handover record not found or access denied."}
          action={
            <Button variant="outline" render={<Link href="/handovers" />}>
              Back to Shift Handovers
            </Button>
          }
        />
      </PageContainer>
    );
  }

  const currentEmpId = user?.employeeId ?? null;
  const hasSalesOversight =
    hasPermission(PERMISSION_CODES.SYSTEM_MANAGE) ||
    hasPermission(PERMISSION_CODES.PROJECTS_ASSIGN_SALES_MEMBER);

  const isDesignatedIncoming =
    Boolean(currentEmpId) &&
    handover.incomingEmployee.id === currentEmpId &&
    handover.outgoingEmployee.id !== currentEmpId;

  const canManageOutgoing =
    hasPermission(PERMISSION_CODES.HANDOVERS_SUBMIT) &&
    (hasSalesOversight || (Boolean(currentEmpId) && handover.outgoingEmployee.id === currentEmpId));

  function openEditOrRevise(mode: "edit" | "revise") {
    if (!handover) return;
    setFormError(null);
    setIncomingId(handover.incomingEmployee.id);
    setTitle(handover.handoverTitle ?? "");
    setLastComm(handover.lastCommunication);
    setConvStatus(handover.conversationStatus);
    setLatestReqs(handover.latestRequirements);
    setPendingActs(handover.pendingActions);
    setUnresolved(handover.unresolvedIssues ?? "");
    setImportantNotes(handover.importantNotes ?? "");
    setRefLinks(handover.referenceLinks ?? "");
    setNextFollowUp(handover.nextFollowUpAt ? handover.nextFollowUpAt.slice(0, 10) : "");
    setEditOrReviseMode(mode);
  }

  async function handleSubmitDraft() {
    if (!handover) return;
    setSubmitting(true);
    try {
      const res = await fetch(`/api/handovers/${handover.id}/submit`, { method: "POST" });
      const json = (await res.json()) as {
        success: boolean;
        data?: HandoverDto;
        error?: { message?: string };
      };
      if (!res.ok || !json.success || !json.data) {
        toast.error(json.error?.message ?? "Failed to submit handover.");
        return;
      }
      toast.success(`Handover ${json.data.handoverCode} submitted.`);
      refresh();
    } catch {
      toast.error("Failed to submit handover.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleAcknowledge(e: React.FormEvent) {
    e.preventDefault();
    if (!handover) return;
    setSubmitting(true);
    setFormError(null);
    try {
      const res = await fetch(`/api/handovers/${handover.id}/acknowledge`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ acknowledgementNote: ackNote.trim() || null }),
      });
      const json = (await res.json()) as {
        success: boolean;
        data?: HandoverDto;
        error?: { message?: string };
      };
      if (!res.ok || !json.success || !json.data) {
        setFormError(json.error?.message ?? "Unable to acknowledge handover.");
        return;
      }
      toast.success(`Shift handover ${json.data.handoverCode} explicitly acknowledged.`);
      setAckOpen(false);
      setAckNote("");
      refresh();
    } catch {
      setFormError("Network error acknowledging handover.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleReject(e: React.FormEvent) {
    e.preventDefault();
    if (!handover) return;
    setSubmitting(true);
    setFormError(null);
    try {
      const res = await fetch(`/api/handovers/${handover.id}/reject`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rejectionReason: rejectReason.trim() }),
      });
      const json = (await res.json()) as {
        success: boolean;
        data?: HandoverDto;
        error?: { message?: string };
      };
      if (!res.ok || !json.success || !json.data) {
        setFormError(json.error?.message ?? "Unable to reject handover.");
        return;
      }
      toast.success(`Handover ${json.data.handoverCode} marked Rejected.`);
      setRejectOpen(false);
      setRejectReason("");
      refresh();
    } catch {
      setFormError("Network error rejecting handover.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCancel(e: React.FormEvent) {
    e.preventDefault();
    if (!handover) return;
    setSubmitting(true);
    setFormError(null);
    try {
      const res = await fetch(`/api/handovers/${handover.id}/cancel`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cancellationReason: cancelReason.trim() }),
      });
      const json = (await res.json()) as {
        success: boolean;
        data?: HandoverDto;
        error?: { message?: string };
      };
      if (!res.ok || !json.success || !json.data) {
        setFormError(json.error?.message ?? "Unable to cancel handover.");
        return;
      }
      toast.success(`Handover ${json.data.handoverCode} cancelled.`);
      setCancelOpen(false);
      setCancelReason("");
      refresh();
    } catch {
      setFormError("Network error cancelling handover.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSaveEditOrRevise(e: React.FormEvent) {
    e.preventDefault();
    if (!handover || !editOrReviseMode) return;
    setSubmitting(true);
    setFormError(null);
    try {
      const isRevise = editOrReviseMode === "revise";
      const url = isRevise
        ? `/api/handovers/${handover.id}/revise`
        : `/api/handovers/${handover.id}`;
      const res = await fetch(url, {
        method: isRevise ? "POST" : "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          incomingEmployeeId: incomingId,
          handoverTitle: title.trim() || null,
          lastCommunication: lastComm.trim(),
          conversationStatus: convStatus.trim(),
          latestRequirements: latestReqs.trim(),
          pendingActions: pendingActs.trim(),
          unresolvedIssues: unresolved.trim() || null,
          importantNotes: importantNotes.trim() || null,
          referenceLinks: refLinks.trim() || null,
          nextFollowUpAt: nextFollowUp || null,
          ...(isRevise ? { submitImmediately: true } : {}),
        }),
      });
      const json = (await res.json()) as {
        success: boolean;
        data?: HandoverDto;
        error?: { message?: string };
      };
      if (!res.ok || !json.success || !json.data) {
        setFormError(json.error?.message ?? "Failed to save handover changes.");
        return;
      }
      setEditOrReviseMode(null);
      if (isRevise) {
        toast.success(`Controlled revision ${json.data.handoverCode} created & submitted.`);
        router.push(`/handovers/${json.data.id}`);
      } else {
        toast.success("Draft handover updated.");
        refresh();
      }
    } catch {
      setFormError("Network error updating handover.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <PageContainer>
      <div className="mb-2">
        <Link
          href="/handovers"
          className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeftIcon className="size-3.5" />
          Back to Shift Handovers
        </Link>
      </div>

      <PageHeader
        title={`${handover.handoverCode}${handover.handoverTitle ? ` — ${handover.handoverTitle}` : ` — ${handover.projectTitle}`}`}
        description={`Created ${formatDateTime(handover.handoverAt)}${handover.nextFollowUpAt ? ` · Promised Follow-up: ${formatDate(handover.nextFollowUpAt)}` : ""}`}
        badge={<StatusBadge status={HANDOVER_STATUS_LABELS[handover.status]} />}
        actions={
          <div className="flex flex-wrap gap-2">
            {handover.status === "DRAFT" && canManageOutgoing ? (
              <>
                <Button size="sm" variant="outline" onClick={() => openEditOrRevise("edit")}>
                  <Edit3Icon className="mr-1.5 size-3.5" />
                  Edit Draft
                </Button>
                <Button
                  size="sm"
                  disabled={submitting}
                  onClick={() => void handleSubmitDraft()}
                >
                  <SendIcon className="mr-1.5 size-3.5" />
                  Submit Handover
                </Button>
              </>
            ) : null}

            {handover.status === "SUBMITTED" && isDesignatedIncoming ? (
              <>
                <Button
                  size="sm"
                  onClick={() => {
                    setFormError(null);
                    setAckNote("");
                    setAckOpen(true);
                  }}
                >
                  <CheckCircle2Icon className="mr-1.5 size-4" />
                  Acknowledge Incoming Handover
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setFormError(null);
                    setRejectReason("");
                    setRejectOpen(true);
                  }}
                >
                  <XCircleIcon className="mr-1.5 size-4" />
                  Reject / Return
                </Button>
              </>
            ) : null}

            {(handover.status === "SUBMITTED" || handover.status === "REJECTED") &&
            canManageOutgoing &&
            !handover.revisedByHandover ? (
              <Button size="sm" variant="outline" onClick={() => openEditOrRevise("revise")}>
                <GitBranchPlusIcon className="mr-1.5 size-3.5" />
                Create Controlled Revision
              </Button>
            ) : null}

            {(handover.status === "DRAFT" || handover.status === "SUBMITTED") &&
            canManageOutgoing ? (
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setFormError(null);
                  setCancelReason("");
                  setCancelOpen(true);
                }}
              >
                <BanIcon className="mr-1.5 size-3.5" />
                Cancel Handover
              </Button>
            ) : null}
          </div>
        }
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-base">Mandatory Shift Handover Summary</CardTitle>
            <CardDescription>
              Historical submitted/acknowledged handover evidence is immutable; updates create a
              new linked revision.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-sm">
            <div>
              <div className="text-xs font-semibold text-muted-foreground">
                Last Client Communication
              </div>
              <p className="mt-1 whitespace-pre-wrap">{handover.lastCommunication}</p>
            </div>
            <div>
              <div className="text-xs font-semibold text-muted-foreground">
                Current Conversation Status
              </div>
              <p className="mt-1 whitespace-pre-wrap">{handover.conversationStatus}</p>
            </div>
            <div>
              <div className="text-xs font-semibold text-muted-foreground">
                Latest Requirements &amp; Commitments
              </div>
              <p className="mt-1 whitespace-pre-wrap">{handover.latestRequirements}</p>
            </div>
            <div className="rounded-md bg-amber-50/70 p-3 dark:bg-amber-950/20">
              <div className="text-xs font-semibold text-amber-800 dark:text-amber-300">
                Pending Actions &amp; Client Responses
              </div>
              <p className="mt-1 whitespace-pre-wrap text-foreground">{handover.pendingActions}</p>
            </div>
            {handover.unresolvedIssues ? (
              <div className="rounded-md bg-destructive/10 p-3">
                <div className="text-xs font-semibold text-destructive">
                  Unresolved Issues &amp; Risks
                </div>
                <p className="mt-1 whitespace-pre-wrap">{handover.unresolvedIssues}</p>
              </div>
            ) : null}
            {handover.importantNotes ? (
              <div>
                <div className="text-xs font-semibold text-muted-foreground">
                  Important Instructions
                </div>
                <p className="mt-1 whitespace-pre-wrap">{handover.importantNotes}</p>
              </div>
            ) : null}
            {handover.referenceLinks ? (
              <div>
                <div className="text-xs font-semibold text-muted-foreground">Reference Links</div>
                <p className="mt-1 text-xs text-primary break-all">{handover.referenceLinks}</p>
              </div>
            ) : null}
            {handover.acknowledgementNote ? (
              <div className="rounded-md border border-emerald-300 bg-emerald-50/40 p-3 text-xs dark:border-emerald-900 dark:bg-emerald-950/20">
                <div className="font-semibold text-emerald-700 dark:text-emerald-300">
                  Incoming Acknowledgement Note ({formatDateTime(handover.acknowledgedAt ?? handover.updatedAt)})
                </div>
                <p className="mt-1 text-foreground">{handover.acknowledgementNote}</p>
              </div>
            ) : null}
            {handover.rejectionReason ? (
              <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-xs">
                <div className="font-semibold text-destructive">
                  Rejection Reason ({formatDateTime(handover.rejectedAt ?? handover.updatedAt)})
                </div>
                <p className="mt-1 text-foreground">{handover.rejectionReason}</p>
              </div>
            ) : null}
            {handover.cancellationReason ? (
              <div className="rounded-md border bg-muted/40 p-3 text-xs">
                <div className="font-semibold text-muted-foreground">
                  Cancellation Reason ({formatDateTime(handover.cancelledAt ?? handover.updatedAt)})
                </div>
                <p className="mt-1 text-foreground">{handover.cancellationReason}</p>
              </div>
            ) : null}
          </CardContent>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Handover Parties &amp; Audit</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4 text-xs">
              <div>
                <span className="text-muted-foreground">Project:</span>
                <div>
                  <Link
                    href={`/projects/${handover.projectId}`}
                    className="font-mono font-semibold text-primary hover:underline"
                  >
                    {handover.projectCode} — {handover.projectTitle}
                  </Link>
                </div>
                <div className="text-muted-foreground">{handover.clientName}</div>
              </div>
              <div className="flex items-center gap-2.5">
                <UserAvatar name={handover.outgoingEmployee.name} size="sm" />
                <div>
                  <div className="font-semibold">{handover.outgoingEmployee.name}</div>
                  <div className="text-muted-foreground">Outgoing Sales Member</div>
                </div>
              </div>
              <div className="flex items-center gap-2.5">
                <UserAvatar name={handover.incomingEmployee.name} size="sm" />
                <div>
                  <div className="font-semibold">{handover.incomingEmployee.name}</div>
                  <div className="text-muted-foreground">Designated Incoming Sales Member</div>
                </div>
              </div>
              <div className="space-y-1 border-t pt-3">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Status:</span>
                  <Badge variant="outline">{HANDOVER_STATUS_LABELS[handover.status]}</Badge>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Submitted At:</span>
                  <span>{handover.submittedAt ? formatDateTime(handover.submittedAt) : "Not submitted"}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Acknowledged At:</span>
                  <span>
                    {handover.acknowledgedAt ? formatDateTime(handover.acknowledgedAt) : "Pending"}
                  </span>
                </div>
              </div>
            </CardContent>
          </Card>

          {(handover.relatedInteraction ||
            handover.supersedesHandover ||
            handover.revisedByHandover) ? (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Linked Evidence &amp; Revisions</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                {handover.relatedInteraction ? (
                  <div className="rounded border p-2.5">
                    <div className="font-semibold">Referenced Client Interaction</div>
                    <div className="mt-1">
                      [{handover.relatedInteraction.channel}] {handover.relatedInteraction.subject}
                    </div>
                    <div className="text-muted-foreground">
                      {formatDateTime(handover.relatedInteraction.occurredAt)}
                    </div>
                  </div>
                ) : null}
                {handover.supersedesHandover ? (
                  <div>
                    <span className="text-muted-foreground">Supersedes prior handover: </span>
                    <Link
                      href={`/handovers/${handover.supersedesHandover.id}`}
                      className="font-mono font-semibold text-primary hover:underline"
                    >
                      {handover.supersedesHandover.handoverCode}
                    </Link>
                  </div>
                ) : null}
                {handover.revisedByHandover ? (
                  <div>
                    <span className="text-muted-foreground">Superseded by revision: </span>
                    <Link
                      href={`/handovers/${handover.revisedByHandover.id}`}
                      className="font-mono font-semibold text-primary hover:underline"
                    >
                      {handover.revisedByHandover.handoverCode}
                    </Link>
                  </div>
                ) : null}
              </CardContent>
            </Card>
          ) : null}
        </div>
      </div>

      {/* ACKNOWLEDGE DIALOG */}
      <Dialog open={ackOpen} onOpenChange={setAckOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Explicitly Acknowledge Shift Handover</DialogTitle>
            <DialogDescription>
              Confirms you reviewed all pending actions and client context for{" "}
              {handover.handoverCode}.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleAcknowledge} className="space-y-3">
            {formError ? (
              <div className="rounded border border-destructive/30 bg-destructive/10 p-2 text-xs text-destructive">
                {formError}
              </div>
            ) : null}
            <div className="space-y-1">
              <Label htmlFor="ack-note">Acknowledgement Note (Optional)</Label>
              <Textarea
                id="ack-note"
                rows={3}
                value={ackNote}
                onChange={(e) => setAckNote(e.target.value)}
                placeholder="Confirming handover receipt and scheduled client follow-up..."
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setAckOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? "Acknowledging..." : "Confirm Acknowledgement"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* REJECT DIALOG */}
      <Dialog open={rejectOpen} onOpenChange={setRejectOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Reject / Return Shift Handover</DialogTitle>
            <DialogDescription>
              Returns {handover.handoverCode} to the outgoing Sales Member when mandatory context is
              missing or inaccurate.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleReject} className="space-y-3">
            {formError ? (
              <div className="rounded border border-destructive/30 bg-destructive/10 p-2 text-xs text-destructive">
                {formError}
              </div>
            ) : null}
            <div className="space-y-1">
              <Label htmlFor="reject-reason">Rejection Reason *</Label>
              <Textarea
                id="reject-reason"
                required
                rows={3}
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="Specify missing client details or follow-up clarification required..."
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setRejectOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="destructive" disabled={submitting}>
                {submitting ? "Rejecting..." : "Confirm Rejection"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* CANCEL DIALOG */}
      <Dialog open={cancelOpen} onOpenChange={setCancelOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Cancel Shift Handover</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleCancel} className="space-y-3">
            {formError ? (
              <div className="rounded border border-destructive/30 bg-destructive/10 p-2 text-xs text-destructive">
                {formError}
              </div>
            ) : null}
            <div className="space-y-1">
              <Label htmlFor="cancel-reason">Cancellation Reason *</Label>
              <Textarea
                id="cancel-reason"
                required
                rows={3}
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCancelOpen(false)}>
                Back
              </Button>
              <Button type="submit" variant="destructive" disabled={submitting}>
                {submitting ? "Cancelling..." : "Cancel Handover"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* EDIT DRAFT OR CREATE REVISION DIALOG */}
      <Dialog
        open={editOrReviseMode !== null}
        onOpenChange={(open) => !open && setEditOrReviseMode(null)}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>
              {editOrReviseMode === "revise"
                ? `Create Controlled Revision (${handover.handoverCode})`
                : `Edit Draft (${handover.handoverCode})`}
            </DialogTitle>
            <DialogDescription>
              {editOrReviseMode === "revise"
                ? "Creates a new linked handover record while keeping the historical record unchanged."
                : "Updates draft fields prior to submission."}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveEditOrRevise} className="space-y-3">
            {formError ? (
              <div className="rounded border border-destructive/30 bg-destructive/10 p-2 text-xs text-destructive">
                {formError}
              </div>
            ) : null}
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label>Incoming Sales Member</Label>
                <select
                  value={incomingId}
                  onChange={(e) => setIncomingId(e.target.value)}
                  className={SELECT_CLS}
                >
                  {(metadata?.salesCandidates ?? []).map((c) => (
                    <option key={c.employeeId} value={c.employeeId}>
                      {c.name} ({c.designation})
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <Label>Follow-Up Deadline *</Label>
                <Input
                  type="date"
                  required
                  value={nextFollowUp}
                  onChange={(e) => setNextFollowUp(e.target.value)}
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label>Summary Title</Label>
              <Input value={title} onChange={(e) => setTitle(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label>Last Client Communication *</Label>
              <Textarea rows={2} required value={lastComm} onChange={(e) => setLastComm(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label>Current Conversation Status *</Label>
              <Textarea rows={2} required value={convStatus} onChange={(e) => setConvStatus(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label>Latest Requirements *</Label>
              <Textarea rows={2} required value={latestReqs} onChange={(e) => setLatestReqs(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label>Pending Actions *</Label>
              <Textarea rows={2} required value={pendingActs} onChange={(e) => setPendingActs(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label>Unresolved Issues &amp; Risks</Label>
              <Textarea rows={2} value={unresolved} onChange={(e) => setUnresolved(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label>Important Instructions</Label>
              <Input value={importantNotes} onChange={(e) => setImportantNotes(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label>Reference Links</Label>
              <Input value={refLinks} onChange={(e) => setRefLinks(e.target.value)} />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setEditOrReviseMode(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting
                  ? "Saving..."
                  : editOrReviseMode === "revise"
                    ? "Submit Controlled Revision"
                    : "Save Draft"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </PageContainer>
  );
}
