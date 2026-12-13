"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { PlusIcon, RefreshCwIcon, RocketIcon } from "lucide-react";
import { toast } from "sonner";
import { PageContainer } from "@/components/layout/page-container";
import { EmptyState } from "@/components/shared/empty-state";
import { FilterToolbar } from "@/components/shared/filter-toolbar";
import { LoadingSkeleton } from "@/components/shared/loading-skeleton";
import { PageHeader } from "@/components/shared/page-header";
import { SearchInput } from "@/components/shared/search-input";
import { StatusBadge } from "@/components/shared/status-badge";
import { Badge } from "@/components/ui/badge";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { useEffectiveCapabilities } from "@/hooks/use-effective-capabilities";
import { DEAL_STATUS_LABELS, type QuerySummaryDto } from "@/modules/clients";
import { DEAL_STATUSES, type DealSummaryDto, type ProposalSummaryDto } from "@/modules/sales";
import { formatCurrency, formatDate } from "@/lib/utils";

interface DealsEnvelope {
  success: boolean;
  data?: {
    items: DealSummaryDto[];
    pagination: { page: number; pageSize: number; total: number; totalPages: number };
  };
  error?: { message?: string };
}

const SELECT_CLS =
  "h-9 rounded-md border border-input bg-background px-3 text-sm text-foreground shadow-xs outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30";

export function DealsListView() {
  const router = useRouter();
  const capabilities = useEffectiveCapabilities();
  const canMutate = capabilities.canCreateQuery;

  const [deals, setDeals] = useState<DealSummaryDto[]>([]);
  const [pagination, setPagination] = useState({ page: 1, pageSize: 20, total: 0, totalPages: 1 });
  const [queries, setQueries] = useState<QuerySummaryDto[]>([]);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [page, setPage] = useState(1);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Convert Query to Deal dialog
  const [convertOpen, setConvertOpen] = useState(false);
  const [selectedQueryId, setSelectedQueryId] = useState("");
  const [queryProposals, setQueryProposals] = useState<ProposalSummaryDto[]>([]);
  const [proposalsLoadedForQueryId, setProposalsLoadedForQueryId] = useState<string | null>(null);
  const proposalsLoading = Boolean(
    convertOpen && selectedQueryId && proposalsLoadedForQueryId !== selectedQueryId,
  );
  const [outcome, setOutcome] = useState<"CONFIRMED" | "LOST">("CONFIRMED");
  const [acceptedProposalId, setAcceptedProposalId] = useState("");
  const [confirmedBudget, setConfirmedBudget] = useState("");
  const [notes, setNotes] = useState("");
  const [lossReason, setLossReason] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [metaLoaded, setMetaLoaded] = useState(false);

  const prefillHandledRef = useRef(false);

  const refresh = useCallback(() => {
    setLoading(true);
    setErrorMessage(null);
    setReloadNonce((n) => n + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/queries?page=1&pageSize=100", { cache: "no-store" })
      .then((res) => res.json())
      .then((payload: { success: boolean; data?: { items: QuerySummaryDto[] } }) => {
        if (cancelled || !payload.success || !payload.data) return;
        setQueries(payload.data.items);

        const firstEligible = payload.data.items.find(
          (q) => !q.deal && q.status !== "UNQUALIFIED" && q.status !== "LOST",
        );
        if (firstEligible) {
          setSelectedQueryId((prev) => prev || firstEligible.id);
          setConfirmedBudget((prev) => prev || firstEligible.estimatedBudget);
        }

        if (!prefillHandledRef.current && typeof window !== "undefined") {
          const qs = new URLSearchParams(window.location.search);
          const convertQueryId = qs.get("convertQueryId");
          const proposalId = qs.get("proposalId");
          if (convertQueryId && canMutate) {
            prefillHandledRef.current = true;
            const eligible = payload.data.items.find(
              (q) =>
                q.id === convertQueryId &&
                !q.deal &&
                q.status !== "UNQUALIFIED" &&
                q.status !== "LOST",
            );
            if (eligible) {
              setSelectedQueryId(eligible.id);
              setAcceptedProposalId(proposalId ?? "");
              setOutcome("CONFIRMED");
              setConfirmedBudget(eligible.estimatedBudget);
              setConvertOpen(true);
            }
          }
        }
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setMetaLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [reloadNonce, canMutate]);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const params = new URLSearchParams({ page: String(page), pageSize: "20" });
        if (search.trim()) params.set("search", search.trim());
        if (statusFilter !== "ALL") params.set("status", statusFilter);

        const res = await fetch(`/api/deals?${params.toString()}`, { cache: "no-store" });
        const payload = (await res.json()) as DealsEnvelope;
        if (!res.ok || !payload.success || !payload.data) {
          throw new Error(payload.error?.message ?? "Failed to load deals.");
        }
        if (!cancelled) {
          setDeals(payload.data.items);
          setPagination(payload.data.pagination);
          setErrorMessage(null);
        }
      } catch (err) {
        if (!cancelled) {
          setErrorMessage(err instanceof Error ? err.message : "Failed to load deals.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [page, search, statusFilter, reloadNonce]);

  const eligibleQueries = queries.filter(
    (q) => !q.deal && q.status !== "UNQUALIFIED" && q.status !== "LOST",
  );
  const selectedQuery = eligibleQueries.find((q) => q.id === selectedQueryId);

  useEffect(() => {
    if (!convertOpen || !selectedQueryId) return;
    let cancelled = false;
    fetch(`/api/proposals?queryId=${encodeURIComponent(selectedQueryId)}&pageSize=50`, {
      cache: "no-store",
    })
      .then((res) => res.json())
      .then((payload: { success: boolean; data?: { items: ProposalSummaryDto[] } }) => {
        if (cancelled) return;
        const active = (payload.data?.items ?? []).filter((p) => p.status !== "DECLINED");
        setQueryProposals(active);
        const preferred =
          active.find((p) => p.status === "ACCEPTED") ?? active[0] ?? null;
        setAcceptedProposalId((prev) =>
          prev && active.some((p) => p.id === prev) ? prev : preferred?.id ?? "",
        );
        if (preferred) {
          setConfirmedBudget(preferred.totalAmount);
        } else if (selectedQuery) {
          setConfirmedBudget(selectedQuery.estimatedBudget);
        }
      })
      .catch(() => {
        if (!cancelled) setQueryProposals([]);
      })
      .finally(() => {
        if (!cancelled) setProposalsLoadedForQueryId(selectedQueryId);
      });
    return () => {
      cancelled = true;
    };
  }, [convertOpen, selectedQueryId, selectedQuery]);

  function openConvertDialog() {
    setFormError(null);
    const first = eligibleQueries[0];
    setSelectedQueryId(first?.id ?? "");
    setOutcome("CONFIRMED");
    setAcceptedProposalId("");
    setConfirmedBudget(first?.estimatedBudget ?? "");
    setNotes("");
    setLossReason("");
    setConvertOpen(true);
  }

  async function handleConvertDeal(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedQuery) {
      setFormError("Select an eligible Client Query.");
      return;
    }
    if (outcome === "CONFIRMED" && !acceptedProposalId) {
      setFormError(
        "A Confirmed Deal requires selecting an active or accepted Proposal. Create a Proposal first or record the Deal as Lost.",
      );
      return;
    }
    if (outcome === "LOST" && !lossReason.trim()) {
      setFormError("Provide a loss reason when recording a LOST deal outcome.");
      return;
    }

    setSubmitting(true);
    setFormError(null);
    try {
      const res = await fetch("/api/deals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          queryId: selectedQuery.id,
          outcome,
          acceptedProposalId: acceptedProposalId || null,
          confirmedBudget:
            outcome === "CONFIRMED" && confirmedBudget ? Number(confirmedBudget) : undefined,
          currency: selectedQuery.currency,
          notes: notes || null,
          lossReason: outcome === "LOST" ? lossReason : null,
        }),
      });
      const payload = (await res.json()) as {
        success: boolean;
        data?: { id: string; dealCode: string };
        error?: { message?: string };
      };
      if (!res.ok || !payload.success || !payload.data) {
        setFormError(payload.error?.message ?? "Failed to record deal.");
        return;
      }

      toast.success(`Deal ${payload.data.dealCode} recorded (${outcome}).`);
      setConvertOpen(false);
      router.push(`/sales/deals/${payload.data.id}`);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Network error creating deal.");
    } finally {
      setSubmitting(false);
    }
  }

  const hasFilters = search.trim().length > 0 || statusFilter !== "ALL";

  return (
    <PageContainer>
      <PageHeader
        title="Deals Pipeline"
        description="Confirmed commercial agreements and closed sales outcomes. Only Confirmed deals are eligible for Project Launch."
        badge={
          <Badge variant="outline" className="tabular-nums">
            {pagination.total} Deals
          </Badge>
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" onClick={refresh} disabled={loading}>
              <RefreshCwIcon className="mr-1.5 size-3.5" />
              Refresh
            </Button>
            {canMutate ? (
              <Button size="sm" onClick={openConvertDialog}>
                <PlusIcon className="mr-1.5 size-4" />
                Convert Query to Deal
              </Button>
            ) : null}
          </div>
        }
      />

      <FilterToolbar>
        <SearchInput
          value={search}
          onChange={(v) => {
            setSearch(v);
            setPage(1);
          }}
          placeholder="Search deal code, query code, or client..."
          className="w-full sm:w-80"
        />
        <select
          aria-label="Filter by deal status"
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setPage(1);
          }}
          className={SELECT_CLS}
        >
          <option value="ALL">All Outcomes</option>
          {DEAL_STATUSES.map((st) => (
            <option key={st} value={st}>
              {DEAL_STATUS_LABELS[st]}
            </option>
          ))}
        </select>
        {hasFilters ? (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              setSearch("");
              setStatusFilter("ALL");
              setPage(1);
            }}
          >
            Clear Filters
          </Button>
        ) : null}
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
      ) : deals.length === 0 ? (
        <EmptyState
          title="No deals recorded yet"
          description={
            hasFilters
              ? "No deals matched your current search or outcome filter."
              : eligibleQueries.length === 0
                ? "Create a Client Query and Proposal first, then convert the query into a Confirmed or Lost Deal."
                : "Convert a qualified or negotiated Query into a Confirmed or Lost Deal."
          }
          action={
            hasFilters ? (
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setSearch("");
                  setStatusFilter("ALL");
                  setPage(1);
                }}
              >
                Clear Filters
              </Button>
            ) : canMutate ? (
              eligibleQueries.length > 0 ? (
                <Button size="sm" onClick={openConvertDialog}>
                  <PlusIcon className="mr-1.5 size-4" />
                  Convert Query to Deal
                </Button>
              ) : (
                <Button size="sm" variant="outline" render={<Link href="/sales/queries" />}>
                  View Client Queries
                </Button>
              )
            ) : null
          }
        />
      ) : (
        <Card>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Deal Code</TableHead>
                    <TableHead>Client</TableHead>
                    <TableHead>Budget</TableHead>
                    <TableHead>Agreed Services</TableHead>
                    <TableHead>Accepted Proposal</TableHead>
                    <TableHead>Outcome Date</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Workflow</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {deals.map((deal) => (
                    <TableRow
                      key={deal.id}
                      className="cursor-pointer hover:bg-muted/40"
                      onClick={() => router.push(`/sales/deals/${deal.id}`)}
                    >
                      <TableCell>
                        <Link
                          href={`/sales/deals/${deal.id}`}
                          onClick={(e) => e.stopPropagation()}
                          className="font-mono text-xs font-semibold text-primary hover:underline"
                        >
                          {deal.dealCode}
                        </Link>
                      </TableCell>
                      <TableCell>
                        <div className="font-medium">{deal.clientName}</div>
                        <div className="font-mono text-[11px] text-muted-foreground">
                          {deal.queryCode}
                        </div>
                      </TableCell>
                      <TableCell className="font-semibold tabular-nums">
                        {formatCurrency(Number(deal.confirmedBudget), deal.currency)}
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-wrap gap-1">
                          {deal.services.map((s) => (
                            <Badge key={s.id} variant="secondary" className="text-[10px]">
                              {s.serviceName}
                            </Badge>
                          ))}
                        </div>
                      </TableCell>
                      <TableCell className="font-mono text-xs">
                        {deal.acceptedProposal?.proposalCode ?? "—"}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {formatDate(deal.lostAt ?? deal.confirmedAt)}
                      </TableCell>
                      <TableCell>
                        <StatusBadge status={DEAL_STATUS_LABELS[deal.status]} />
                      </TableCell>
                      <TableCell>
                        {deal.status === "CONFIRMED" && capabilities.canLaunchProject ? (
                          <Button
                            size="xs"
                            onClick={(e) => {
                              e.stopPropagation();
                              router.push(`/projects/launches?dealId=${deal.id}`);
                            }}
                          >
                            <RocketIcon className="mr-1 size-3" />
                            Launch Project
                          </Button>
                        ) : deal.launchedProject ? (
                          <Link
                            href={`/projects/${deal.launchedProject.id}`}
                            onClick={(e) => e.stopPropagation()}
                            className="text-xs font-medium text-primary hover:underline"
                          >
                            Open {deal.launchedProject.projectCode} →
                          </Link>
                        ) : (
                          <Link
                            href={`/sales/deals/${deal.id}`}
                            onClick={(e) => e.stopPropagation()}
                            className="text-xs font-medium text-primary hover:underline"
                          >
                            Manage →
                          </Link>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>
      )}

      {pagination.totalPages > 1 ? (
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span>
            Page {pagination.page} of {pagination.totalPages} ({pagination.total} deals)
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

      <Dialog open={convertOpen} onOpenChange={setConvertOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Convert Query to Deal</DialogTitle>
            <DialogDescription>
              Confirm a winning proposal as a Deal or close a Query as Lost. One deal per Query is
              enforced in PostgreSQL.
            </DialogDescription>
          </DialogHeader>

          {!metaLoaded ? (
            <div className="py-6 text-center text-xs text-muted-foreground">
              Loading eligible client queries...
            </div>
          ) : eligibleQueries.length === 0 ? (
            <div className="space-y-4 py-2 text-sm">
              <div className="rounded-md border bg-muted/30 p-3 text-xs text-muted-foreground">
                No unconverted active Client Queries exist yet. Create a Query and Proposal first.
              </div>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setConvertOpen(false)}>
                  Close
                </Button>
                <Button render={<Link href="/sales/queries" />}>Go to Client Queries</Button>
              </DialogFooter>
            </div>
          ) : (
            <form onSubmit={handleConvertDeal} className="space-y-3">
              {formError ? (
                <div className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                  {formError}
                </div>
              ) : null}

              <div className="space-y-1">
                <Label htmlFor="deal-query">Client Query *</Label>
                <select
                  id="deal-query"
                  required
                  value={selectedQueryId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setSelectedQueryId(nextId);
                    setAcceptedProposalId("");
                  }}
                  className={`w-full ${SELECT_CLS}`}
                >
                  {eligibleQueries.map((q) => (
                    <option key={q.id} value={q.id}>
                      {q.queryCode} — {q.client.companyName} ({q.subject})
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <Label htmlFor="deal-outcome">Deal Outcome *</Label>
                <select
                  id="deal-outcome"
                  value={outcome}
                  onChange={(e) => setOutcome(e.target.value as "CONFIRMED" | "LOST")}
                  className={`w-full ${SELECT_CLS}`}
                >
                  <option value="CONFIRMED">Confirmed (Won Deal)</option>
                  <option value="LOST">Lost</option>
                </select>
              </div>

              {outcome === "CONFIRMED" ? (
                <>
                  <div className="space-y-1">
                    <Label htmlFor="deal-proposal">Accepted / Active Proposal *</Label>
                    {proposalsLoading ? (
                      <div className="text-xs text-muted-foreground">Loading proposals...</div>
                    ) : queryProposals.length === 0 ? (
                      <div className="space-y-2 rounded-md border border-amber-300 bg-amber-50/70 p-2.5 text-xs text-amber-900">
                        <p>No active proposals exist for this Query yet.</p>
                        <Button
                          type="button"
                          size="xs"
                          variant="outline"
                          render={<Link href={`/sales/queries/${selectedQueryId}?tab=proposals`} />}
                        >
                          Draft Proposal on {selectedQuery?.queryCode}
                        </Button>
                      </div>
                    ) : (
                      <select
                        id="deal-proposal"
                        required
                        value={acceptedProposalId}
                        onChange={(e) => {
                          const nextPrpId = e.target.value;
                          setAcceptedProposalId(nextPrpId);
                          const match = queryProposals.find((p) => p.id === nextPrpId);
                          if (match) setConfirmedBudget(match.totalAmount);
                        }}
                        className={`w-full ${SELECT_CLS}`}
                      >
                        {queryProposals.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.proposalCode} (v{p.versionNumber} · {p.status} ·{" "}
                            {formatCurrency(Number(p.totalAmount), p.currency)})
                          </option>
                        ))}
                      </select>
                    )}
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor="deal-budget">
                      Confirmed Deal Value ({selectedQuery?.currency ?? "USD"}) *
                    </Label>
                    <Input
                      id="deal-budget"
                      type="number"
                      min={0}
                      step="0.01"
                      required
                      value={confirmedBudget}
                      onChange={(e) => setConfirmedBudget(e.target.value)}
                    />
                  </div>
                </>
              ) : (
                <div className="space-y-1">
                  <Label htmlFor="deal-loss-reason">Loss Reason *</Label>
                  <Textarea
                    id="deal-loss-reason"
                    required
                    rows={2}
                    value={lossReason}
                    onChange={(e) => setLossReason(e.target.value)}
                    placeholder="Client selected an internal team or delayed budget..."
                  />
                </div>
              )}

              <div className="space-y-1">
                <Label htmlFor="deal-notes">Commercial Notes</Label>
                <Textarea
                  id="deal-notes"
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Billing schedule, signed agreement notes..."
                />
              </div>

              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setConvertOpen(false)}>
                  Cancel
                </Button>
                <Button
                  type="submit"
                  disabled={submitting || (outcome === "CONFIRMED" && !acceptedProposalId)}
                >
                  {submitting ? "Saving..." : "Save Deal Outcome"}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </PageContainer>
  );
}
