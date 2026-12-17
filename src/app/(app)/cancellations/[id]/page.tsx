"use client";

import Link from "next/link";
import { Suspense, use, useCallback, useEffect, useState } from "react";
import {
  ArrowLeftIcon,
  CheckCircle2Icon,
  PlusIcon,
  SaveIcon,
  ShieldCheckIcon,
  Trash2Icon,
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
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { PERMISSION_CODES } from "@/modules/auth";
import type {
  CancellationDetailDto,
  CancellationMetadataDto,
} from "@/modules/cancellations";
import { formatCurrency, formatDate, formatDateTime } from "@/lib/utils";

interface AllocationRowDraft {
  employeeId: string;
  responsibilityShare: string;
  justification: string;
}

const SELECT_CLS =
  "h-8 w-full rounded-md border border-input bg-background px-2.5 text-xs text-foreground shadow-xs outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30";

function CancellationDetailContent({ cancellationId }: { cancellationId: string }) {
  const { hasPermission, hasAnyPermission } = useAuthorization();
  const canApproveOrReject = hasPermission(PERMISSION_CODES.CANCELLATIONS_APPROVE);
  const canEditAllocations = hasAnyPermission([
    PERMISSION_CODES.CANCELLATIONS_APPROVE,
    PERMISSION_CODES.PROJECTS_LAUNCH,
    PERMISSION_CODES.PROJECTS_CONFIRM_DELIVERY,
    PERMISSION_CODES.PROJECTS_VERIFY_SALES_BRIEF,
    PERMISSION_CODES.SYSTEM_MANAGE,
  ]);
  const canManageRefunds = hasPermission(PERMISSION_CODES.REFUNDS_PROCESS);

  const [detail, setDetail] = useState<CancellationDetailDto | null>(null);
  const [employees, setEmployees] = useState<CancellationMetadataDto["employees"]>([]);
  const [drafts, setDrafts] = useState<AllocationRowDraft[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [savingAlloc, setSavingAlloc] = useState(false);

  // Approve / Reject dialogs
  const [approveOpen, setApproveOpen] = useState(false);
  const [approveRefundCap, setApproveRefundCap] = useState("0");
  const [approveNotes, setApproveNotes] = useState("");
  const [rejectOpen, setRejectOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState("");
  const [actionBusy, setActionBusy] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);

  const reload = useCallback(() => {
    setReloadNonce((n) => n + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const [detailRes, metaRes] = await Promise.all([
          fetch(`/api/cancellations/${cancellationId}`, { cache: "no-store" }),
          fetch("/api/cancellations/metadata", { cache: "no-store" }),
        ]);
        const detailJson = (await detailRes.json()) as {
          success: boolean;
          data?: CancellationDetailDto;
          error?: { message?: string };
        };
        const metaJson = (await metaRes.json()) as {
          success: boolean;
          data?: CancellationMetadataDto;
        };
        if (cancelled) return;
        if (!detailRes.ok || !detailJson.success || !detailJson.data) {
          setErrorMessage(detailJson.error?.message ?? "Unable to load cancellation case.");
          return;
        }
        const d = detailJson.data;
        setDetail(d);
        setApproveRefundCap(d.approvedRefundAmount);
        setDrafts(
          d.allocations.map((a) => ({
            employeeId: a.employeeId,
            responsibilityShare: a.responsibilityShare,
            justification: a.justification,
          })),
        );
        if (metaJson.success && metaJson.data) {
          setEmployees(metaJson.data.employees);
        }
      } catch {
        if (!cancelled) setErrorMessage("Network error loading cancellation case.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [cancellationId, reloadNonce]);

  const totalBasisPoints = drafts.reduce(
    (sum, item) => sum + Math.round((Number(item.responsibilityShare) || 0) * 100),
    0,
  );
  const totalSharePct = totalBasisPoints / 100;
  const isTotalValid = drafts.length > 0 && totalBasisPoints === 10_000;
  const isLocked = detail?.approvalStatus !== "PENDING_ADMIN_APPROVAL";

  const savedBasisPoints = detail
    ? Math.round(Number(detail.totalResponsibilityShare) * 100)
    : 0;
  const isSavedValidForApproval =
    Boolean(detail && detail.allocations.length > 0 && savedBasisPoints === 10_000);

  function addDraftRow() {
    const usedIds = new Set(drafts.map((d) => d.employeeId));
    const candidate = employees.find((e) => !usedIds.has(e.id)) ?? employees[0];
    if (!candidate) return;
    const remaining = Math.max(0, (10_000 - totalBasisPoints) / 100);
    setDrafts((prev) => [
      ...prev,
      {
        employeeId: candidate.id,
        responsibilityShare: remaining > 0 ? String(remaining) : "0",
        justification: "",
      },
    ]);
  }

  async function handleSaveAllocations(e: React.FormEvent) {
    e.preventDefault();
    if (!detail) return;
    setSavingAlloc(true);
    try {
      const res = await fetch(`/api/cancellations/${detail.id}/allocations`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          allocations: drafts.map((d) => ({
            employeeId: d.employeeId,
            responsibilityShare: Number(d.responsibilityShare),
            justification: d.justification.trim(),
          })),
        }),
      });
      const json = (await res.json()) as {
        success: boolean;
        data?: CancellationDetailDto;
        error?: { message?: string };
      };
      if (!res.ok || !json.success || !json.data) {
        toast.error(json.error?.message ?? "Failed to save responsibility allocations.");
        return;
      }
      toast.success("Responsibility allocations saved (100% validated).");
      window.dispatchEvent(new CustomEvent("doptortech:notifications-changed"));
      reload();
    } catch {
      toast.error("Network error saving responsibility allocations.");
    } finally {
      setSavingAlloc(false);
    }
  }

  async function handleApproveCancellation(e: React.FormEvent) {
    e.preventDefault();
    if (!detail) return;
    setActionBusy(true);
    try {
      const res = await fetch(`/api/cancellations/${detail.id}/approve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          approvedRefundAmount: Number(approveRefundCap),
          notes: approveNotes.trim() || null,
        }),
      });
      const json = (await res.json()) as {
        success: boolean;
        data?: CancellationDetailDto;
        error?: { message?: string };
      };
      if (!res.ok || !json.success || !json.data) {
        toast.error(json.error?.message ?? "Unable to approve cancellation.");
        return;
      }
      toast.success(`Cancellation ${json.data.cancellationCode} approved and allocations locked.`);
      setApproveOpen(false);
      window.dispatchEvent(new CustomEvent("doptortech:notifications-changed"));
      reload();
    } catch {
      toast.error("Network error approving cancellation.");
    } finally {
      setActionBusy(false);
    }
  }

  async function handleRejectCancellation(e: React.FormEvent) {
    e.preventDefault();
    if (!detail) return;
    setActionBusy(true);
    try {
      const res = await fetch(`/api/cancellations/${detail.id}/reject`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rejectionReason: rejectReason.trim() }),
      });
      const json = (await res.json()) as {
        success: boolean;
        data?: CancellationDetailDto;
        error?: { message?: string };
      };
      if (!res.ok || !json.success || !json.data) {
        toast.error(json.error?.message ?? "Unable to reject cancellation.");
        return;
      }
      toast.success(`Cancellation ${json.data.cancellationCode} rejected.`);
      setRejectOpen(false);
      window.dispatchEvent(new CustomEvent("doptortech:notifications-changed"));
      reload();
    } catch {
      toast.error("Network error rejecting cancellation.");
    } finally {
      setActionBusy(false);
    }
  }

  if (loading) {
    return (
      <PageContainer>
        <LoadingSkeleton rows={6} />
      </PageContainer>
    );
  }

  if (errorMessage || !detail) {
    return (
      <PageContainer>
        <EmptyState
          title="Cancellation case unavailable"
          description={errorMessage ?? "Record not found."}
          action={
            <Button variant="outline" render={<Link href="/cancellations" />}>
              Back to Cancellations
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
          href="/cancellations"
          className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeftIcon className="size-3.5" />
          Back to Cancellations
        </Link>
      </div>

      <PageHeader
        title={`${detail.cancellationCode} — ${detail.projectTitle}`}
        description={`${detail.projectCode} · ${detail.clientName} · Requested ${formatDate(detail.requestedAt)} by ${detail.requestedByName}`}
        badge={<StatusBadge status={detail.approvalStatus} />}
        actions={
          !isLocked && canApproveOrReject ? (
            <div className="flex flex-wrap gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setRejectOpen(true)}
                disabled={actionBusy}
              >
                <XCircleIcon className="mr-1.5 size-4" />
                Reject Request
              </Button>
              <Button
                size="sm"
                disabled={!isSavedValidForApproval || actionBusy}
                onClick={() => setApproveOpen(true)}
                title={
                  !isSavedValidForApproval
                    ? "Save 100% responsibility allocation before approving"
                    : "Approve cancellation and lock responsibility allocation"
                }
              >
                <CheckCircle2Icon className="mr-1.5 size-4" />
                Approve Cancellation (Admin / CEO)
              </Button>
            </div>
          ) : null
        }
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Cancellation Reason &amp; Details</CardTitle>
              <CardDescription>{detail.reasonName}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <p className="leading-relaxed">{detail.cancellationDetails}</p>
              {detail.evidenceReference ? (
                <p className="text-xs text-muted-foreground">
                  Evidence / Reference: <span className="font-mono">{detail.evidenceReference}</span>
                </p>
              ) : null}
              {detail.rejectionReason ? (
                <div className="rounded border border-destructive/30 bg-destructive/10 p-2.5 text-xs text-destructive">
                  Rejection Reason: {detail.rejectionReason}
                </div>
              ) : null}
              <div className="grid grid-cols-2 gap-4 rounded-md bg-muted/40 p-3 text-xs sm:grid-cols-4">
                <div>
                  <div className="text-muted-foreground">Original Project Value</div>
                  <div className="font-semibold">
                    {formatCurrency(Number(detail.originalProjectValue), detail.currency)}
                  </div>
                </div>
                <div>
                  <div className="text-muted-foreground">Approved Refund Cap</div>
                  <div className="font-semibold">
                    {formatCurrency(Number(detail.approvedRefundAmount), detail.currency)}
                  </div>
                </div>
                <div>
                  <div className="text-muted-foreground">Requested By</div>
                  <div className="font-medium">{detail.requestedByName}</div>
                </div>
                <div>
                  <div className="text-muted-foreground">Reviewer</div>
                  <div className="font-medium">
                    {detail.approvedByName ?? detail.rejectedByName ?? "Pending Admin / CEO"}
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Responsibility Allocation Editor & Governance */}
          <Card>
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle className="text-base">
                  Responsibility Allocation &amp; KPI Attribution
                </CardTitle>
                <CardDescription>
                  Must total exactly 100% before Admin approval. Impacts the 15% Developer KPI metric
                  only — never salary deductions.
                </CardDescription>
              </div>
              <Badge variant={isTotalValid ? "default" : "destructive"} className="text-xs">
                Total: {totalSharePct.toFixed(2)}% {isTotalValid ? "✓ Valid" : "(Must equal 100%)"}
              </Badge>
            </CardHeader>
            <CardContent className="space-y-4">
              {!isLocked && canEditAllocations ? (
                <form onSubmit={handleSaveAllocations} className="space-y-3">
                  {drafts.map((row, idx) => (
                    <div key={`${row.employeeId}-${idx}`} className="space-y-2 rounded-lg border p-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <div className="flex-1 min-w-[180px]">
                          <select
                            className={SELECT_CLS}
                            value={row.employeeId}
                            aria-label={`Select employee ${idx + 1}`}
                            onChange={(e) =>
                              setDrafts((prev) =>
                                prev.map((it, i) =>
                                  i === idx ? { ...it, employeeId: e.target.value } : it,
                                ),
                              )
                            }
                          >
                            {employees.map((emp) => (
                              <option key={emp.id} value={emp.id}>
                                {emp.name} ({emp.designation})
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <Input
                            type="number"
                            min="0.01"
                            max="100"
                            step="0.01"
                            value={row.responsibilityShare}
                            onChange={(e) =>
                              setDrafts((prev) =>
                                prev.map((it, i) =>
                                  i === idx ? { ...it, responsibilityShare: e.target.value } : it,
                                ),
                              )
                            }
                            aria-label={`Responsibility share ${idx + 1}`}
                            className="h-8 w-24 text-right text-xs font-semibold tabular-nums"
                          />
                          <span className="text-xs font-medium">%</span>
                          <Button
                            type="button"
                            size="icon-xs"
                            variant="ghost"
                            onClick={() =>
                              setDrafts((prev) => prev.filter((_, i) => i !== idx))
                            }
                            aria-label="Remove allocation row"
                          >
                            <Trash2Icon className="size-3.5 text-destructive" />
                          </Button>
                        </div>
                      </div>
                      <Input
                        value={row.justification}
                        onChange={(e) =>
                          setDrafts((prev) =>
                            prev.map((it, i) =>
                              i === idx ? { ...it, justification: e.target.value } : it,
                            ),
                          )
                        }
                        placeholder="Explicit justification & evidence for responsibility attribution *"
                        className="text-xs"
                        required
                      />
                    </div>
                  ))}

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={addDraftRow}
                      disabled={employees.length === 0}
                    >
                      <PlusIcon className="mr-1.5 size-3.5" />
                      Add Employee Share
                    </Button>
                    <Button type="submit" size="sm" disabled={savingAlloc || !isTotalValid}>
                      <SaveIcon className="mr-1.5 size-3.5" />
                      {savingAlloc ? "Saving..." : "Save 100% Allocation"}
                    </Button>
                  </div>
                </form>
              ) : (
                <div className="space-y-2.5">
                  {detail.allocations.length === 0 ? (
                    <p className="text-xs text-muted-foreground">No allocations recorded.</p>
                  ) : (
                    detail.allocations.map((alloc) => (
                      <div key={alloc.id} className="space-y-1.5 rounded-lg border p-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2.5">
                            <UserAvatar name={alloc.employeeName} size="sm" />
                            <div>
                              <div className="text-sm font-semibold">{alloc.employeeName}</div>
                              <div className="text-xs text-muted-foreground">{alloc.designation}</div>
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            <Badge variant="secondary" className="tabular-nums">
                              {alloc.responsibilityShare}%
                            </Badge>
                            <StatusBadge status={alloc.status} />
                          </div>
                        </div>
                        <p className="text-xs text-muted-foreground">{alloc.justification}</p>
                      </div>
                    ))
                  )}
                </div>
              )}

              <div className="flex items-center gap-2 rounded-md bg-muted/40 p-2.5 text-xs text-muted-foreground">
                <ShieldCheckIcon className="size-4 shrink-0 text-primary" />
                <span>
                  Note: Cancellation responsibility allocation adjusts the 15% Developer KPI impact
                  metric and accountability history only; it is never a financial or payroll deduction.
                </span>
              </div>
            </CardContent>
          </Card>

          {detail.allocationHistory.length > 0 ? (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Responsibility Allocation Audit History</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-xs">
                {detail.allocationHistory.map((h) => (
                  <div key={h.id} className="rounded border p-2.5">
                    <div className="flex flex-wrap justify-between gap-1 font-medium">
                      <span>
                        {h.action} — {h.oldShare !== null ? `${h.oldShare}% → ` : ""}
                        {h.newShare !== null ? `${h.newShare}%` : "Removed"}
                      </span>
                      <span className="text-muted-foreground">
                        {h.changedByName} · {formatDateTime(h.createdAt)}
                      </span>
                    </div>
                    <p className="mt-1 text-muted-foreground">{h.justification}</p>
                  </div>
                ))}
              </CardContent>
            </Card>
          ) : null}
        </div>

        {/* Refund Summary */}
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Refund Governance Summary</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Approved Refund Cap</span>
                <span className="font-semibold">
                  {formatCurrency(Number(detail.approvedRefundAmount), detail.currency)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Processed Total</span>
                <span className="font-semibold text-emerald-700">
                  {formatCurrency(Number(detail.totalProcessedRefund), detail.currency)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Pending / Reserved</span>
                <span className="font-medium">
                  {formatCurrency(Number(detail.totalReservedRefund), detail.currency)}
                </span>
              </div>
              <div className="flex justify-between border-t pt-2">
                <span className="text-muted-foreground">Remaining Refundable</span>
                <span className="font-bold">
                  {formatCurrency(Number(detail.remainingRefundableAmount), detail.currency)}
                </span>
              </div>

              {detail.refunds.length === 0 ? (
                <p className="text-muted-foreground">No refund transactions recorded yet.</p>
              ) : (
                <div className="space-y-2 pt-1">
                  {detail.refunds.map((r) => (
                    <div key={r.id} className="rounded border p-2">
                      <div className="flex items-center justify-between">
                        <span className="font-mono font-semibold">{r.refundCode}</span>
                        <StatusBadge status={r.status} />
                      </div>
                      <div className="mt-1 flex justify-between text-muted-foreground">
                        <span>{formatCurrency(Number(r.refundAmount), r.currency)}</span>
                        <span>{r.paymentReference ?? "Awaiting payout ref"}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {canManageRefunds ? (
                <Button variant="outline" size="sm" className="w-full" render={<Link href="/refunds" />}>
                  Open Refund Tracking
                </Button>
              ) : null}
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Approve Cancellation Dialog */}
      <Dialog open={approveOpen} onOpenChange={setApproveOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Approve Project Cancellation</DialogTitle>
            <DialogDescription>
              Transitions {detail.projectCode} to CANCELLED and permanently locks responsibility allocations
              at {detail.totalResponsibilityShare}%. Historical tasks and deliverables remain preserved.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleApproveCancellation} className="space-y-3">
            <Field>
              <FieldLabel>Approved Refund Amount Cap ({detail.currency})</FieldLabel>
              <Input
                type="number"
                min="0"
                max={detail.originalProjectValue}
                step="0.01"
                value={approveRefundCap}
                onChange={(e) => setApproveRefundCap(e.target.value)}
                required
              />
            </Field>
            <Field>
              <FieldLabel>Approval Review Notes (Optional)</FieldLabel>
              <Textarea
                rows={2}
                value={approveNotes}
                onChange={(e) => setApproveNotes(e.target.value)}
              />
            </Field>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setApproveOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={actionBusy}>
                {actionBusy ? "Approving..." : "Confirm Approval"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Reject Cancellation Dialog */}
      <Dialog open={rejectOpen} onOpenChange={setRejectOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Reject Cancellation Request</DialogTitle>
            <DialogDescription>
              Rejects the cancellation request while preserving historical allocations. The project
              remains active.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleRejectCancellation} className="space-y-3">
            <Field>
              <FieldLabel>Rejection Reason *</FieldLabel>
              <Textarea
                rows={3}
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="Explain why cancellation was declined..."
                required
              />
            </Field>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setRejectOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="destructive" disabled={actionBusy}>
                {actionBusy ? "Rejecting..." : "Confirm Rejection"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </PageContainer>
  );
}

function CancellationDetailInner({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <CancellationDetailContent cancellationId={id} />;
}

export default function CancellationDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense
      fallback={
        <PageContainer>
          <LoadingSkeleton rows={6} />
        </PageContainer>
      }
    >
      <CancellationDetailInner params={params} />
    </Suspense>
  );
}
