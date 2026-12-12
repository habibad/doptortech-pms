"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ArrowLeftIcon, ArrowRightIcon, Edit3Icon, RocketIcon } from "lucide-react";
import { toast } from "sonner";
import { PageContainer } from "@/components/layout/page-container";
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
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useEffectiveCapabilities } from "@/hooks/use-effective-capabilities";
import { DEAL_STATUS_LABELS } from "@/modules/clients";
import type { DealSummaryDto } from "@/modules/sales";
import { formatCurrency, formatDate } from "@/lib/utils";

const SELECT_CLS =
  "h-9 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground shadow-xs outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30";

type PreLaunchDealStatus = "CONFIRMED" | "PENDING_SCOPE" | "LOST" | "CANCELLED";

export function DealDetailView({ dealId }: { dealId: string }) {
  const capabilities = useEffectiveCapabilities();
  const canMutate = capabilities.canCreateQuery;

  const [deal, setDeal] = useState<DealSummaryDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  const [editOpen, setEditOpen] = useState(false);
  const [nextStatus, setNextStatus] = useState<PreLaunchDealStatus>("CONFIRMED");
  const [notes, setNotes] = useState("");
  const [lossReason, setLossReason] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const refresh = useCallback(() => {
    setReloadNonce((n) => n + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function fetchDeal() {
      try {
        const res = await fetch(`/api/deals/${dealId}`, { cache: "no-store" });
        const payload = (await res.json()) as {
          success: boolean;
          data?: DealSummaryDto;
          error?: { message?: string };
        };
        if (!res.ok || !payload.success || !payload.data) {
          throw new Error(payload.error?.message ?? "Deal not found.");
        }
        if (!cancelled) {
          setDeal(payload.data);
          setErrorMessage(null);
        }
      } catch (err) {
        if (!cancelled) {
          setErrorMessage(err instanceof Error ? err.message : "Failed to load deal.");
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }
    void fetchDeal();
    return () => {
      cancelled = true;
    };
  }, [dealId, reloadNonce]);

  function openEditOutcome() {
    if (!deal || deal.status === "LAUNCHED") return;
    setFormError(null);
    setNextStatus(deal.status as PreLaunchDealStatus);
    setNotes(deal.notes ?? "");
    setLossReason(deal.lossReason ?? "");
    setEditOpen(true);
  }

  async function handleUpdateOutcome(e: React.FormEvent) {
    e.preventDefault();
    if (!deal) return;
    if (nextStatus === "LOST" && !lossReason.trim()) {
      setFormError("Provide a loss reason when marking a deal LOST.");
      return;
    }

    setSubmitting(true);
    setFormError(null);
    try {
      const res = await fetch(`/api/deals/${deal.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: nextStatus,
          notes: notes || null,
          lossReason: nextStatus === "LOST" ? lossReason : lossReason || null,
        }),
      });
      const payload = (await res.json()) as {
        success: boolean;
        error?: { message?: string };
      };
      if (!res.ok || !payload.success) {
        setFormError(payload.error?.message ?? "Failed to update deal.");
        return;
      }
      toast.success(`Deal ${deal.dealCode} updated.`);
      setEditOpen(false);
      refresh();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Network error updating deal.");
    } finally {
      setSubmitting(false);
    }
  }

  if (loading && !deal) {
    return (
      <PageContainer>
        <LoadingSkeleton rows={5} />
      </PageContainer>
    );
  }

  if (errorMessage || !deal) {
    return (
      <PageContainer>
        <EmptyState
          title="Deal not found"
          description={errorMessage ?? "The requested deal does not exist."}
          action={
            <Button variant="outline" render={<Link href="/sales/deals" />}>
              Back to Deals
            </Button>
          }
        />
      </PageContainer>
    );
  }

  const canModifyOutcome =
    canMutate && deal.status !== "LAUNCHED" && !deal.launchedProject;

  return (
    <PageContainer>
      <div className="mb-2">
        <Link
          href="/sales/deals"
          className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeftIcon className="size-3.5" />
          Back to Deals
        </Link>
      </div>

      <PageHeader
        title={`${deal.dealCode} — ${deal.clientName}`}
        description={`${formatDate(deal.lostAt ?? deal.confirmedAt)} · ${formatCurrency(Number(deal.confirmedBudget), deal.currency)} · Source: ${deal.leadSourceName}`}
        badge={<StatusBadge status={DEAL_STATUS_LABELS[deal.status]} />}
        actions={
          <div className="flex flex-wrap gap-2">
            {canModifyOutcome ? (
              <Button variant="outline" size="sm" onClick={openEditOutcome}>
                <Edit3Icon className="mr-1.5 size-3.5" />
                Update Outcome / Notes
              </Button>
            ) : null}
            {deal.status === "CONFIRMED" && capabilities.canLaunchProject ? (
              <Button size="sm" render={<Link href={`/projects/launches?dealId=${deal.id}`} />}>
                <RocketIcon className="mr-1.5 size-3.5" />
                Proceed to Project Launch
              </Button>
            ) : deal.launchedProject ? (
              <Button
                size="sm"
                variant="outline"
                render={<Link href={`/projects/${deal.launchedProject.id}`} />}
              >
                Open Launched Project ({deal.launchedProject.projectCode})
              </Button>
            ) : null}
          </div>
        }
      />

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Conversion Lifecycle</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center gap-4 text-sm">
          <div className="rounded-md border px-3 py-2">
            <div className="text-[11px] text-muted-foreground">1. Originating Query</div>
            <Link
              href={`/sales/queries/${deal.queryId}`}
              className="font-mono font-semibold text-primary hover:underline"
            >
              {deal.queryCode}
            </Link>
          </div>
          <ArrowRightIcon className="size-4 text-muted-foreground" />
          <div className="rounded-md border border-primary/40 bg-primary/5 px-3 py-2">
            <div className="text-[11px] text-muted-foreground">2. Deal Record</div>
            <div className="font-mono font-semibold">
              {deal.dealCode} ({DEAL_STATUS_LABELS[deal.status]})
            </div>
          </div>
          <ArrowRightIcon className="size-4 text-muted-foreground" />
          <div className="rounded-md border px-3 py-2">
            <div className="text-[11px] text-muted-foreground">3. Project Launch (Stage B)</div>
            {deal.launchedProject ? (
              <Link
                href={`/projects/${deal.launchedProject.id}`}
                className="font-mono font-semibold text-primary"
              >
                {deal.launchedProject.projectCode}
              </Link>
            ) : (
              <span className="text-xs text-muted-foreground">
                {deal.status === "CONFIRMED" ? "Ready for Project Assigner" : "Not eligible"}
              </span>
            )}
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Commercial Summary</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div>
              <div className="text-xs text-muted-foreground">Client Account</div>
              <Link
                href={`/clients/${deal.clientId}`}
                className="font-medium text-primary hover:underline"
              >
                {deal.clientName}
              </Link>
            </div>
            <div>
              <div className="text-xs text-muted-foreground">Accepted Proposal</div>
              <div className="font-mono font-medium">
                {deal.acceptedProposal
                  ? `${deal.acceptedProposal.proposalCode} (v${deal.acceptedProposal.versionNumber})`
                  : "None"}
              </div>
            </div>
            <div>
              <div className="text-xs text-muted-foreground">Sales Representative</div>
              <div className="font-medium">{deal.assignedSalesName ?? "Unassigned"}</div>
            </div>
            {deal.notes ? (
              <div>
                <div className="text-xs text-muted-foreground">Commercial Notes</div>
                <p className="mt-0.5 whitespace-pre-wrap text-xs text-foreground">{deal.notes}</p>
              </div>
            ) : null}
            {deal.lossReason ? (
              <div>
                <div className="text-xs text-destructive">Loss Reason</div>
                <p className="mt-0.5 text-xs text-destructive">{deal.lossReason}</p>
              </div>
            ) : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Agreed Services & Scope</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            {deal.services.length === 0 ? (
              <p className="text-xs text-muted-foreground">No services itemized.</p>
            ) : (
              deal.services.map((srv) => (
                <div key={srv.id} className="rounded border p-2.5 text-xs">
                  <div className="flex items-center justify-between font-medium">
                    <Badge variant="secondary">{srv.serviceName}</Badge>
                    <span className="tabular-nums">
                      {formatCurrency(Number(srv.agreedAmount), deal.currency)}
                    </span>
                  </div>
                  <p className="mt-1 text-muted-foreground">{srv.agreedScope}</p>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Update Deal {deal.dealCode}</DialogTitle>
            <DialogDescription>
              Adjust pre-launch commercial outcome or notes before Project Launch.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleUpdateOutcome} className="space-y-3">
            {formError ? (
              <div className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                {formError}
              </div>
            ) : null}
            <div className="space-y-1">
              <Label htmlFor="deal-edit-status">Status</Label>
              <select
                id="deal-edit-status"
                value={nextStatus}
                onChange={(e) => setNextStatus(e.target.value as PreLaunchDealStatus)}
                className={SELECT_CLS}
              >
                {deal.acceptedProposal ? <option value="CONFIRMED">Confirmed</option> : null}
                <option value="PENDING_SCOPE">Pending Scope</option>
                <option value="LOST">Lost</option>
                <option value="CANCELLED">Cancelled</option>
              </select>
            </div>
            {nextStatus === "LOST" ? (
              <div className="space-y-1">
                <Label htmlFor="deal-edit-loss">Loss Reason *</Label>
                <Textarea
                  id="deal-edit-loss"
                  required
                  rows={2}
                  value={lossReason}
                  onChange={(e) => setLossReason(e.target.value)}
                />
              </div>
            ) : null}
            <div className="space-y-1">
              <Label htmlFor="deal-edit-notes">Commercial Notes</Label>
              <Textarea
                id="deal-edit-notes"
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setEditOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? "Updating..." : "Save Deal Update"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </PageContainer>
  );
}
