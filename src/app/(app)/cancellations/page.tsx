"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { PlusIcon, RefreshCwIcon, SearchIcon } from "lucide-react";
import { toast } from "sonner";
import { PageContainer } from "@/components/layout/page-container";
import { useAuthorization } from "@/components/providers/auth-session-provider";
import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import { EmptyState } from "@/components/shared/empty-state";
import { LoadingSkeleton } from "@/components/shared/loading-skeleton";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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
  CancellationMetadataDto,
  CancellationSummaryDto,
} from "@/modules/cancellations";
import { formatCurrency, formatDate } from "@/lib/utils";

const SELECT_CLS =
  "h-9 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground shadow-xs outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30";

export default function CancellationsPage() {
  const router = useRouter();
  const { hasAnyPermission } = useAuthorization();
  const canRequest = hasAnyPermission([
    PERMISSION_CODES.CANCELLATIONS_APPROVE,
    PERMISSION_CODES.PROJECTS_LAUNCH,
    PERMISSION_CODES.PROJECTS_CONFIRM_DELIVERY,
    PERMISSION_CODES.PROJECTS_VERIFY_SALES_BRIEF,
    PERMISSION_CODES.SYSTEM_MANAGE,
  ]);

  const [items, setItems] = useState<CancellationSummaryDto[]>([]);
  const [meta, setMeta] = useState<CancellationMetadataDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [reloadNonce, setReloadNonce] = useState(0);

  // Create request dialog
  const [open, setOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [projectId, setProjectId] = useState("");
  const [reasonId, setReasonId] = useState("");
  const [details, setDetails] = useState("");
  const [evidenceReference, setEvidenceReference] = useState("");
  const [proposedRefund, setProposedRefund] = useState("0");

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
          fetch(`/api/cancellations?${params.toString()}`, { cache: "no-store" }),
          fetch("/api/cancellations/metadata", { cache: "no-store" }),
        ]);

        const listJson = (await listRes.json()) as {
          success: boolean;
          data?: { items: CancellationSummaryDto[] };
          error?: { message?: string };
        };
        const metaJson = (await metaRes.json()) as {
          success: boolean;
          data?: CancellationMetadataDto;
        };
        if (cancelled) return;
        if (!listRes.ok || !listJson.success || !listJson.data) {
          setErrorMessage(listJson.error?.message ?? "Unable to load cancellations.");
          return;
        }
        setItems(listJson.data.items);
        if (metaJson.success && metaJson.data) {
          setMeta(metaJson.data);
          setProjectId((prev) => prev || metaJson.data!.eligibleProjects[0]?.id || "");
          setReasonId((prev) => prev || metaJson.data!.reasons[0]?.id || "");
        }
      } catch {
        if (!cancelled) setErrorMessage("Network error loading cancellation records.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [statusFilter, search, reloadNonce]);

  async function handleRequestCancellation(e: React.FormEvent) {
    e.preventDefault();
    if (!projectId || !reasonId) {
      toast.error("Select both a project and cancellation reason.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch("/api/cancellations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId,
          reasonId,
          cancellationDetails: details.trim(),
          evidenceReference: evidenceReference.trim() || null,
          approvedRefundAmount: Number(proposedRefund) || 0,
        }),
      });
      const json = (await res.json()) as {
        success: boolean;
        data?: CancellationSummaryDto;
        error?: { message?: string };
      };
      if (!res.ok || !json.success || !json.data) {
        toast.error(json.error?.message ?? "Failed to submit cancellation request.");
        return;
      }
      toast.success(`Cancellation request ${json.data.cancellationCode} created.`);
      setOpen(false);
      setDetails("");
      setEvidenceReference("");
      setProposedRefund("0");
      window.dispatchEvent(new CustomEvent("doptortech:notifications-changed"));
      router.push(`/cancellations/${json.data.id}`);
    } catch {
      toast.error("Network error submitting cancellation request.");
    } finally {
      setSubmitting(false);
    }
  }

  const columns: DataTableColumn<CancellationSummaryDto>[] = [
    {
      key: "code",
      header: "Case ID",
      cell: (row) => (
        <Link
          href={`/cancellations/${row.id}`}
          onClick={(e) => e.stopPropagation()}
          className="font-mono text-xs font-semibold text-primary hover:underline"
        >
          {row.cancellationCode}
        </Link>
      ),
    },
    {
      key: "project",
      header: "Project & Client",
      cell: (row) => (
        <div>
          <div className="font-medium">{row.projectTitle}</div>
          <div className="text-xs text-muted-foreground">
            {row.projectCode} · {row.clientName}
          </div>
        </div>
      ),
    },
    {
      key: "reason",
      header: "Reason",
      cell: (row) => <span className="text-xs">{row.reasonName}</span>,
    },
    {
      key: "requestedBy",
      header: "Requested By",
      cell: (row) => <span className="text-xs">{row.requestedByName}</span>,
    },
    {
      key: "allocation",
      header: "Responsibility",
      cell: (row) => {
        const valid = Number(row.totalResponsibilityShare) === 100;
        return (
          <Badge variant={valid ? "secondary" : "outline"} className="text-[11px] tabular-nums">
            {row.totalResponsibilityShare}% ({row.allocations.length})
          </Badge>
        );
      },
    },
    {
      key: "approval",
      header: "Approval Status",
      cell: (row) => <StatusBadge status={row.approvalStatus} />,
    },
    {
      key: "value",
      header: "Value / Refund Cap",
      cell: (row) => (
        <div className="text-xs">
          <div className="font-semibold tabular-nums">
            {formatCurrency(Number(row.originalProjectValue), row.currency)}
          </div>
          <div className="text-muted-foreground tabular-nums">
            Cap: {formatCurrency(Number(row.approvedRefundAmount), row.currency)}
          </div>
        </div>
      ),
    },
    {
      key: "date",
      header: "Date",
      cell: (row) => (
        <span className="text-xs text-muted-foreground">
          {formatDate(row.cancelledAt ?? row.requestedAt)}
        </span>
      ),
    },
  ];

  const selectedProjectBudget = meta?.eligibleProjects.find((p) => p.id === projectId);

  return (
    <PageContainer>
      <PageHeader
        title="Project Cancellations"
        description="Controlled project cancellation workflow requiring Admin / CEO approval and 100% KPI responsibility allocation."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={reload} disabled={loading}>
              <RefreshCwIcon className="mr-1.5 size-3.5" />
              Refresh
            </Button>
            <Button variant="outline" size="sm" render={<Link href="/cancellations/allocations" />}>
              Responsibility Allocation
            </Button>
            <Button variant="outline" size="sm" render={<Link href="/refunds" />}>
              Refund Tracking
            </Button>
            {canRequest ? (
              <Button
                size="sm"
                onClick={() => setOpen(true)}
                disabled={!meta || meta.eligibleProjects.length === 0}
              >
                <PlusIcon className="mr-1.5 size-3.5" />
                Request Cancellation
              </Button>
            ) : null}
          </div>
        }
      />

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <SearchIcon className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search case code, project code, or client..."
            className="pl-8 text-xs"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className={`${SELECT_CLS} w-52 text-xs`}
          aria-label="Filter by approval status"
        >
          <option value="ALL">All Approval States</option>
          <option value="PENDING_ADMIN_APPROVAL">Pending Admin Approval</option>
          <option value="APPROVED">Approved</option>
          <option value="REJECTED">Rejected</option>
        </select>
      </div>

      {loading ? (
        <LoadingSkeleton rows={5} />
      ) : errorMessage ? (
        <EmptyState
          title="Unable to load cancellations"
          description={errorMessage}
          action={
            <Button size="sm" variant="outline" onClick={reload}>
              Retry
            </Button>
          }
        />
      ) : items.length === 0 ? (
        <EmptyState
          title="No cancellation cases recorded"
          description="Active or historical project cancellation cases will appear here."
        />
      ) : (
        <DataTable
          data={items}
          columns={columns}
          getRowId={(row) => row.id}
          onRowClick={(row) => router.push(`/cancellations/${row.id}`)}
        />
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Request Project Cancellation</DialogTitle>
            <DialogDescription>
              Creates a review case in PostgreSQL without altering project tasks or deleting records.
              Admin / CEO approval with 100% responsibility allocation is required next.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleRequestCancellation} className="space-y-3">
            <Field>
              <FieldLabel>Project *</FieldLabel>
              <select
                className={SELECT_CLS}
                value={projectId}
                onChange={(e) => setProjectId(e.target.value)}
                required
              >
                {meta?.eligibleProjects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.projectCode} — {p.title} ({p.clientName})
                  </option>
                ))}
              </select>
              {selectedProjectBudget ? (
                <p className="text-[11px] text-muted-foreground">
                  Original Project Value:{" "}
                  {formatCurrency(Number(selectedProjectBudget.budget), selectedProjectBudget.currency)}
                </p>
              ) : null}
            </Field>
            <Field>
              <FieldLabel>Cancellation Reason *</FieldLabel>
              <select
                className={SELECT_CLS}
                value={reasonId}
                onChange={(e) => setReasonId(e.target.value)}
                required
              >
                {meta?.reasons.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.reasonName}
                  </option>
                ))}
              </select>
            </Field>
            <Field>
              <FieldLabel>Proposed Refund Cap ({selectedProjectBudget?.currency ?? "USD"})</FieldLabel>
              <Input
                type="number"
                min="0"
                step="0.01"
                value={proposedRefund}
                onChange={(e) => setProposedRefund(e.target.value)}
              />
            </Field>
            <Field>
              <FieldLabel>Detailed Explanation *</FieldLabel>
              <Textarea
                rows={3}
                value={details}
                onChange={(e) => setDetails(e.target.value)}
                placeholder="Document timeline, client agreements, and factual cancellation background..."
                required
              />
            </Field>
            <Field>
              <FieldLabel>Evidence / Reference Link (Optional)</FieldLabel>
              <Input
                value={evidenceReference}
                onChange={(e) => setEvidenceReference(e.target.value)}
                placeholder="Ticket ID, client email link, or agreement reference"
              />
            </Field>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? "Submitting..." : "Submit Request"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </PageContainer>
  );
}
