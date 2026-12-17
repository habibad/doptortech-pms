"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { PlusIcon, RefreshCwIcon, SearchIcon } from "lucide-react";
import { toast } from "sonner";
import { PageContainer } from "@/components/layout/page-container";
import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import { EmptyState } from "@/components/shared/empty-state";
import { LoadingSkeleton } from "@/components/shared/loading-skeleton";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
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
import { REFUND_PAYMENT_METHODS, type RefundDto, type RefundMetadataDto } from "@/modules/refunds";
import { formatCurrency, formatDate, formatDateTime } from "@/lib/utils";

const SELECT_CLS =
  "h-9 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground shadow-xs outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30";

export default function RefundsPage() {
  const [items, setItems] = useState<RefundDto[]>([]);
  const [meta, setMeta] = useState<RefundMetadataDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [reloadNonce, setReloadNonce] = useState(0);

  // Create refund modal
  const [createOpen, setCreateOpen] = useState(false);
  const [cancellationId, setCancellationId] = useState("");
  const [refundAmount, setRefundAmount] = useState("");
  const [refundReason, setRefundReason] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<string>("BANK_TRANSFER");
  const [submitting, setSubmitting] = useState(false);

  // Action modal (Process / Fail / Reject) + Event Ledger modal
  const [actionTarget, setActionTarget] = useState<{
    refund: RefundDto;
    action: "APPROVE" | "PROCESS" | "MARK_FAILED" | "REJECT";
  } | null>(null);
  const [actionMethod, setActionMethod] = useState<string>("BANK_TRANSFER");
  const [actionReference, setActionReference] = useState("");
  const [actionNotes, setActionNotes] = useState("");
  const [ledgerRefund, setLedgerRefund] = useState<RefundDto | null>(null);

  const reload = useCallback(() => {
    setLoading(true);
    setErrorMessage(null);
    setReloadNonce((n) => n + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const params = new URLSearchParams({ pageSize: "50" });
        if (statusFilter !== "ALL") params.set("status", statusFilter);
        if (search.trim()) params.set("search", search.trim());

        const [listRes, metaRes] = await Promise.all([
          fetch(`/api/refunds?${params.toString()}`, { cache: "no-store" }),
          fetch("/api/refunds/metadata", { cache: "no-store" }),
        ]);
        const listJson = (await listRes.json()) as {
          success: boolean;
          data?: { items: RefundDto[] };
          error?: { message?: string };
        };
        const metaJson = (await metaRes.json()) as {
          success: boolean;
          data?: RefundMetadataDto;
        };
        if (cancelled) return;
        if (!listRes.ok || !listJson.success || !listJson.data) {
          setErrorMessage(listJson.error?.message ?? "Unable to load refunds.");
          return;
        }
        setItems(listJson.data.items);
        if (metaJson.success && metaJson.data) {
          setMeta(metaJson.data);
          const firstWithBalance =
            metaJson.data.eligibleCancellations.find(
              (c) => Number(c.remainingRefundableAmount) > 0,
            ) ?? metaJson.data.eligibleCancellations[0];
          setCancellationId((prev) => prev || firstWithBalance?.id || "");
        }
      } catch {
        if (!cancelled) setErrorMessage("Network error loading refund records.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [statusFilter, search, reloadNonce]);

  const selectedCancellation = meta?.eligibleCancellations.find((c) => c.id === cancellationId);

  async function handleCreateRefund(e: React.FormEvent) {
    e.preventDefault();
    if (!cancellationId) {
      toast.error("Select an approved cancellation.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch("/api/refunds", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cancellationId,
          refundAmount: Number(refundAmount),
          refundReason: refundReason.trim(),
          paymentMethod,
        }),
      });
      const json = (await res.json()) as {
        success: boolean;
        data?: RefundDto;
        error?: { message?: string };
      };
      if (!res.ok || !json.success || !json.data) {
        toast.error(json.error?.message ?? "Failed to create refund request.");
        return;
      }
      toast.success(`Refund ${json.data.refundCode} queued (${json.data.status}).`);
      setCreateOpen(false);
      setRefundAmount("");
      setRefundReason("");
      window.dispatchEvent(new CustomEvent("doptortech:notifications-changed"));
      reload();
    } catch {
      toast.error("Network error creating refund request.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleTransitionSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!actionTarget) return;
    setSubmitting(true);
    try {
      const res = await fetch(`/api/refunds/${actionTarget.refund.id}/transition`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: actionTarget.action,
          paymentMethod: actionTarget.action === "PROCESS" ? actionMethod : null,
          paymentReference: actionTarget.action === "PROCESS" ? actionReference.trim() : null,
          notes: actionNotes.trim() || null,
        }),
      });
      const json = (await res.json()) as {
        success: boolean;
        data?: RefundDto;
        error?: { message?: string };
      };
      if (!res.ok || !json.success || !json.data) {
        toast.error(json.error?.message ?? "Failed to update refund.");
        return;
      }
      toast.success(`Refund ${json.data.refundCode} transitioned to ${json.data.status}.`);
      setActionTarget(null);
      setActionReference("");
      setActionNotes("");
      window.dispatchEvent(new CustomEvent("doptortech:notifications-changed"));
      reload();
    } catch {
      toast.error("Network error updating refund.");
    } finally {
      setSubmitting(false);
    }
  }

  const processedTotal = items
    .filter((i) => i.status === "PROCESSED")
    .reduce((sum, i) => sum + Number(i.refundAmount), 0);
  const pendingTotal = items
    .filter((i) => i.status === "PENDING" || i.status === "UNDER_REVIEW")
    .reduce((sum, i) => sum + Number(i.refundAmount), 0);
  const failedOrRejectedCount = items.filter(
    (i) => i.status === "FAILED" || i.status === "REJECTED",
  ).length;

  const columns: DataTableColumn<RefundDto>[] = [
    {
      key: "code",
      header: "Refund ID",
      cell: (row) => (
        <button
          type="button"
          onClick={() => setLedgerRefund(row)}
          className="font-mono text-xs font-semibold text-primary hover:underline"
        >
          {row.refundCode}
        </button>
      ),
    },
    {
      key: "project",
      header: "Project & Cancellation",
      cell: (row) => (
        <div className="text-xs">
          <Link href={`/projects/${row.projectId}`} className="font-medium text-primary hover:underline">
            {row.projectCode} — {row.projectTitle}
          </Link>
          <div className="text-muted-foreground">
            <Link href={`/cancellations/${row.cancellationId}`} className="font-mono hover:underline">
              {row.cancellationCode}
            </Link>{" "}
            · {row.clientName}
          </div>
        </div>
      ),
    },
    {
      key: "amount",
      header: "Amount",
      cell: (row) => (
        <div className="text-xs">
          <div className="font-semibold tabular-nums">
            {formatCurrency(Number(row.refundAmount), row.currency)}
          </div>
          <div className="text-muted-foreground tabular-nums">{row.refundPercentage}% of value</div>
        </div>
      ),
    },
    {
      key: "ref",
      header: "Method & Reference",
      cell: (row) => (
        <div className="text-xs">
          <div>{row.paymentMethod ?? "Unassigned"}</div>
          <div className="font-mono text-muted-foreground">{row.paymentReference ?? "Pending ref"}</div>
        </div>
      ),
    },
    {
      key: "status",
      header: "Status",
      cell: (row) => <StatusBadge status={row.status} />,
    },
    {
      key: "processedAt",
      header: "Processed",
      cell: (row) => (
        <span className="text-xs text-muted-foreground">
          {row.processedAt ? formatDate(row.processedAt) : "Pending"}
        </span>
      ),
    },
    {
      key: "actions",
      header: "Actions",
      cell: (row) => (
        <div className="flex flex-wrap gap-1" onClick={(e) => e.stopPropagation()}>
          {row.status === "PENDING" ? (
            <Button
              size="xs"
              variant="outline"
              onClick={() => {
                setActionTarget({ refund: row, action: "APPROVE" });
                setActionNotes("");
              }}
            >
              Approve
            </Button>
          ) : null}
          {row.status === "PENDING" || row.status === "UNDER_REVIEW" ? (
            <>
              <Button
                size="xs"
                onClick={() => {
                  setActionTarget({ refund: row, action: "PROCESS" });
                  setActionMethod(row.paymentMethod ?? "BANK_TRANSFER");
                  setActionReference(row.paymentReference ?? "");
                  setActionNotes("");
                }}
              >
                Process
              </Button>
              <Button
                size="xs"
                variant="outline"
                onClick={() => {
                  setActionTarget({ refund: row, action: "MARK_FAILED" });
                  setActionNotes("");
                }}
              >
                Fail
              </Button>
              <Button
                size="xs"
                variant="destructive"
                onClick={() => {
                  setActionTarget({ refund: row, action: "REJECT" });
                  setActionNotes("");
                }}
              >
                Reject
              </Button>
            </>
          ) : (
            <Button size="xs" variant="ghost" onClick={() => setLedgerRefund(row)}>
              History ({row.events.length})
            </Button>
          )}
        </div>
      ),
    },
  ];

  return (
    <PageContainer>
      <PageHeader
        title="Refund Tracking"
        description="Partial and staged financial refund ledger enforced against Admin-approved cancellation refund caps."
        actions={
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={reload} disabled={loading}>
              <RefreshCwIcon className="mr-1.5 size-3.5" />
              Refresh
            </Button>
            <Button
              size="sm"
              onClick={() => setCreateOpen(true)}
              disabled={
                !meta ||
                meta.eligibleCancellations.every((c) => Number(c.remainingRefundableAmount) <= 0)
              }
            >
              <PlusIcon className="mr-1.5 size-3.5" />
              New Staged Refund
            </Button>
          </div>
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Card>
          <CardContent className="p-4">
            <div className="text-xs text-muted-foreground">Processed Refunds Total</div>
            <div className="mt-1 text-xl font-bold tabular-nums text-emerald-700">
              {formatCurrency(processedTotal, items[0]?.currency ?? "USD")}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="text-xs text-muted-foreground">Pending / In Review</div>
            <div className="mt-1 text-xl font-bold tabular-nums">
              {formatCurrency(pendingTotal, items[0]?.currency ?? "USD")}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="text-xs text-muted-foreground">Failed / Rejected Attempts (Excluded)</div>
            <div className="mt-1 text-xl font-bold tabular-nums">{failedOrRejectedCount}</div>
          </CardContent>
        </Card>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <SearchIcon className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search refund code, cancellation, project, or reference..."
            className="pl-8 text-xs"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className={`${SELECT_CLS} w-48 text-xs`}
          aria-label="Filter refund status"
        >
          <option value="ALL">All Statuses</option>
          <option value="PENDING">Pending</option>
          <option value="UNDER_REVIEW">Under Review</option>
          <option value="PROCESSED">Processed</option>
          <option value="FAILED">Failed</option>
          <option value="REJECTED">Rejected</option>
        </select>
      </div>

      {loading ? (
        <LoadingSkeleton rows={5} />
      ) : errorMessage ? (
        <EmptyState
          title="Unable to load refunds"
          description={errorMessage}
          action={
            <Button size="sm" variant="outline" onClick={reload}>
              Retry
            </Button>
          }
        />
      ) : items.length === 0 ? (
        <EmptyState
          title="No refund transactions recorded"
          description="Issue staged or partial refunds against Admin-approved cancellations with a positive refund limit."
        />
      ) : (
        <DataTable data={items} columns={columns} getRowId={(row) => row.id} />
      )}

      {/* New Refund Dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Create Staged Refund Request</DialogTitle>
            <DialogDescription>
              Cumulative non-failed/non-rejected refunds are capped at the approved cancellation limit.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateRefund} className="space-y-3">
            <Field>
              <FieldLabel>Approved Cancellation *</FieldLabel>
              <select
                className={SELECT_CLS}
                value={cancellationId}
                onChange={(e) => setCancellationId(e.target.value)}
                required
              >
                {meta?.eligibleCancellations.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.cancellationCode} — {c.projectCode} (Remaining:{" "}
                    {formatCurrency(Number(c.remainingRefundableAmount), c.currency)})
                  </option>
                ))}
              </select>
              {selectedCancellation ? (
                <p className="text-[11px] text-muted-foreground">
                  Approved Cap:{" "}
                  {formatCurrency(
                    Number(selectedCancellation.approvedRefundAmount),
                    selectedCancellation.currency,
                  )}{" "}
                  · Remaining:{" "}
                  {formatCurrency(
                    Number(selectedCancellation.remainingRefundableAmount),
                    selectedCancellation.currency,
                  )}
                </p>
              ) : null}
            </Field>
            <Field>
              <FieldLabel>Refund Amount ({selectedCancellation?.currency ?? "USD"}) *</FieldLabel>
              <Input
                type="number"
                min="0.01"
                step="0.01"
                max={selectedCancellation?.remainingRefundableAmount}
                value={refundAmount}
                onChange={(e) => setRefundAmount(e.target.value)}
                required
              />
            </Field>
            <Field>
              <FieldLabel>Planned Payment Method</FieldLabel>
              <select
                className={SELECT_CLS}
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value)}
              >
                {REFUND_PAYMENT_METHODS.map((pm) => (
                  <option key={pm} value={pm}>
                    {pm.replaceAll("_", " ")}
                  </option>
                ))}
              </select>
            </Field>
            <Field>
              <FieldLabel>Refund Reason *</FieldLabel>
              <Textarea
                rows={2}
                value={refundReason}
                onChange={(e) => setRefundReason(e.target.value)}
                placeholder="Tranche 1 partial settlement..."
                required
              />
            </Field>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? "Creating..." : "Create Refund Request"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Refund Transition Dialog */}
      <Dialog open={Boolean(actionTarget)} onOpenChange={(o) => !o && setActionTarget(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {actionTarget?.action === "APPROVE"
                ? "Approve Refund for Processing"
                : actionTarget?.action === "PROCESS"
                  ? "Confirm Refund Processed"
                  : actionTarget?.action === "MARK_FAILED"
                    ? "Mark Refund Attempt Failed"
                    : "Reject Refund Request"}
            </DialogTitle>
            <DialogDescription>
              {actionTarget?.refund.refundCode} ·{" "}
              {actionTarget
                ? formatCurrency(
                    Number(actionTarget.refund.refundAmount),
                    actionTarget.refund.currency,
                  )
                : ""}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleTransitionSubmit} className="space-y-3">
            {actionTarget?.action === "PROCESS" ? (
              <>
                <Field>
                  <FieldLabel>Payment Method *</FieldLabel>
                  <select
                    className={SELECT_CLS}
                    value={actionMethod}
                    onChange={(e) => setActionMethod(e.target.value)}
                    required
                  >
                    {REFUND_PAYMENT_METHODS.map((pm) => (
                      <option key={pm} value={pm}>
                        {pm.replaceAll("_", " ")}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field>
                  <FieldLabel>Payment Confirmation Reference *</FieldLabel>
                  <Input
                    value={actionReference}
                    onChange={(e) => setActionReference(e.target.value)}
                    placeholder="e.g., WIRE-2026-99145"
                    required
                  />
                </Field>
              </>
            ) : null}
            <Field>
              <FieldLabel>
                {actionTarget?.action === "MARK_FAILED" || actionTarget?.action === "REJECT"
                  ? "Reason *"
                  : "Notes (Optional)"}
              </FieldLabel>
              <Textarea
                rows={2}
                value={actionNotes}
                onChange={(e) => setActionNotes(e.target.value)}
                required={
                  actionTarget?.action === "MARK_FAILED" || actionTarget?.action === "REJECT"
                }
              />
            </Field>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setActionTarget(null)}>
                Cancel
              </Button>
              <Button
                type="submit"
                variant={
                  actionTarget?.action === "REJECT" ? "destructive" : "default"
                }
                disabled={submitting}
              >
                {submitting ? "Updating..." : "Confirm"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Immutable Ledger Modal */}
      <Dialog open={Boolean(ledgerRefund)} onOpenChange={(o) => !o && setLedgerRefund(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Financial Transaction Ledger — {ledgerRefund?.refundCode}</DialogTitle>
            <DialogDescription>
              Immutable audit trail for {ledgerRefund?.cancellationCode} ({ledgerRefund?.projectCode})
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 text-xs max-h-80 overflow-y-auto">
            {ledgerRefund?.events.map((ev) => (
              <div key={ev.id} className="rounded border p-2.5">
                <div className="flex items-center justify-between font-semibold">
                  <span>
                    {ev.eventType} · {formatCurrency(Number(ev.amount), ev.currency)}
                  </span>
                  <span className="text-muted-foreground">{formatDateTime(ev.createdAt)}</span>
                </div>
                <div className="mt-0.5 text-muted-foreground">
                  Actor: {ev.actorName} ({ev.actorDesignation})
                  {ev.paymentReference ? ` · Ref: ${ev.paymentReference}` : ""}
                </div>
                {ev.notes ? <p className="mt-1 text-foreground">{ev.notes}</p> : null}
              </div>
            ))}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setLedgerRefund(null)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </PageContainer>
  );
}
