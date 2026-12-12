"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Edit3Icon, EyeIcon, PlusIcon, RefreshCwIcon, Trash2Icon } from "lucide-react";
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
import { Checkbox } from "@/components/ui/checkbox";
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
import type { ProposalStatus } from "@/generated/prisma/enums";
import { useEffectiveCapabilities } from "@/hooks/use-effective-capabilities";
import {
  PROPOSAL_STATUS_LABELS,
  type QueryMetadataDto,
  type QuerySummaryDto,
} from "@/modules/clients";
import { PROPOSAL_STATUSES, type ProposalSummaryDto } from "@/modules/sales";
import { formatCurrency, formatDate, formatDateTime } from "@/lib/utils";

interface ProposalsEnvelope {
  success: boolean;
  data?: {
    items: ProposalSummaryDto[];
    pagination: { page: number; pageSize: number; total: number; totalPages: number };
  };
  error?: { message?: string };
}

interface ProposalLineItemForm {
  serviceId: string;
  scopeDescription: string;
  amount: string;
}

const SELECT_CLS =
  "h-9 rounded-md border border-input bg-background px-3 text-sm text-foreground shadow-xs outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30";

export function ProposalsListView() {
  const capabilities = useEffectiveCapabilities();
  const canMutate = capabilities.canCreateQuery;

  const [items, setItems] = useState<ProposalSummaryDto[]>([]);
  const [pagination, setPagination] = useState({ page: 1, pageSize: 20, total: 0, totalPages: 1 });
  const [queries, setQueries] = useState<QuerySummaryDto[]>([]);
  const [metadata, setMetadata] = useState<QueryMetadataDto | null>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [page, setPage] = useState(1);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // View proposal detail modal
  const [inspectTarget, setInspectTarget] = useState<ProposalSummaryDto | null>(null);

  // Create / Edit Draft dialog
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingProposal, setEditingProposal] = useState<ProposalSummaryDto | null>(null);
  const [selectedQueryId, setSelectedQueryId] = useState("");
  const [scopeSummary, setScopeSummary] = useState("");
  const [currency, setCurrency] = useState("USD");
  const [validUntil, setValidUntil] = useState("");
  const [notes, setNotes] = useState("");
  const [sendImmediately, setSendImmediately] = useState(true);
  const [lineItems, setLineItems] = useState<ProposalLineItemForm[]>([]);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [metaLoaded, setMetaLoaded] = useState(false);

  const refresh = useCallback(() => {
    setLoading(true);
    setErrorMessage(null);
    setReloadNonce((n) => n + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      fetch("/api/queries?page=1&pageSize=100", { cache: "no-store" }).then((r) => r.json()),
      fetch("/api/queries/metadata", { cache: "no-store" }).then((r) => r.json()),
    ])
      .then(([qPayload, mPayload]) => {
        if (cancelled) return;
        const qRes = qPayload as { success: boolean; data?: { items: QuerySummaryDto[] } };
        const mRes = mPayload as { success: boolean; data?: QueryMetadataDto };
        const nextQueries = qRes.success && qRes.data ? qRes.data.items : [];
        const nextMeta = mRes.success && mRes.data ? mRes.data : null;
        if (qRes.success && qRes.data) setQueries(nextQueries);
        if (nextMeta) setMetadata(nextMeta);

        const firstEligible = nextQueries.find(
          (q) => q.status !== "WON" && q.status !== "LOST" && q.status !== "UNQUALIFIED",
        );
        if (firstEligible) {
          setSelectedQueryId((prev) => prev || firstEligible.id);
          setCurrency((prev) => prev || firstEligible.currency);
          setScopeSummary((prev) => prev || `Delivery proposal for ${firstEligible.subject}`);
          setLineItems((prev) => {
            if (prev.length > 0) return prev;
            if (firstEligible.services.length > 0) {
              const perItem = Math.max(
                0,
                Math.round((Number(firstEligible.estimatedBudget) || 0) / firstEligible.services.length),
              );
              return firstEligible.services.map((srv) => ({
                serviceId: srv.id,
                scopeDescription: `Commercial scope for ${srv.name}`,
                amount: String(perItem),
              }));
            }
            const defaultSrv = nextMeta?.services[0];
            return defaultSrv
              ? [
                  {
                    serviceId: defaultSrv.id,
                    scopeDescription: `Commercial scope for ${defaultSrv.name}`,
                    amount: String(Number(firstEligible.estimatedBudget) || 0),
                  },
                ]
              : [];
          });
        }
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setMetaLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [reloadNonce]);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const params = new URLSearchParams({ page: String(page), pageSize: "20" });
        if (search.trim()) params.set("search", search.trim());
        if (statusFilter !== "ALL") params.set("status", statusFilter);

        const res = await fetch(`/api/proposals?${params.toString()}`, { cache: "no-store" });
        const payload = (await res.json()) as ProposalsEnvelope;
        if (!res.ok || !payload.success || !payload.data) {
          throw new Error(payload.error?.message ?? "Failed to load proposals.");
        }
        if (!cancelled) {
          setItems(payload.data.items);
          setPagination(payload.data.pagination);
          setErrorMessage(null);
        }
      } catch (err) {
        if (!cancelled) {
          setErrorMessage(err instanceof Error ? err.message : "Failed to load proposals.");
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
    (q) => q.status !== "WON" && q.status !== "LOST" && q.status !== "UNQUALIFIED",
  );

  function buildInitialItemsForQuery(query: QuerySummaryDto): ProposalLineItemForm[] {
    if (query.services.length > 0) {
      const perItem = Math.max(0, Math.round((Number(query.estimatedBudget) || 0) / query.services.length));
      return query.services.map((srv) => ({
        serviceId: srv.id,
        scopeDescription: `Commercial scope for ${srv.name}`,
        amount: String(perItem),
      }));
    }
    const defaultSrv = metadata?.services[0];
    return defaultSrv
      ? [
          {
            serviceId: defaultSrv.id,
            scopeDescription: `Commercial scope for ${defaultSrv.name}`,
            amount: String(Number(query.estimatedBudget) || 0),
          },
        ]
      : [];
  }

  function openCreateDialog() {
    setFormError(null);
    setEditingProposal(null);
    const firstQuery = eligibleQueries[0];
    setSelectedQueryId(firstQuery?.id ?? "");
    setCurrency(firstQuery?.currency ?? "USD");
    setScopeSummary(firstQuery ? `Delivery proposal for ${firstQuery.subject}` : "");
    setValidUntil("");
    setNotes("");
    setSendImmediately(true);
    setLineItems(firstQuery ? buildInitialItemsForQuery(firstQuery) : []);
    setEditorOpen(true);
  }

  function openEditDraftDialog(proposal: ProposalSummaryDto) {
    setFormError(null);
    setEditingProposal(proposal);
    setSelectedQueryId(proposal.queryId);
    setCurrency(proposal.currency);
    setScopeSummary(proposal.scopeSummary ?? "");
    setValidUntil(proposal.validUntil ?? "");
    setNotes(proposal.notes ?? "");
    setLineItems(
      proposal.items.map((it) => ({
        serviceId: it.serviceId,
        scopeDescription: it.scopeDescription,
        amount: String(Number(it.amount)),
      })),
    );
    setEditorOpen(true);
  }

  function handleQuerySelectionChange(nextQueryId: string) {
    setSelectedQueryId(nextQueryId);
    const match = eligibleQueries.find((q) => q.id === nextQueryId);
    if (match) {
      setCurrency(match.currency);
      setScopeSummary(`Delivery proposal for ${match.subject}`);
      setLineItems(buildInitialItemsForQuery(match));
    }
  }

  function addLineItem() {
    const defaultSrv = metadata?.services[0];
    if (!defaultSrv) return;
    setLineItems((prev) => [
      ...prev,
      {
        serviceId: defaultSrv.id,
        scopeDescription: `Additional ${defaultSrv.name} deliverable`,
        amount: "0",
      },
    ]);
  }

  function removeLineItem(index: number) {
    setLineItems((prev) => (prev.length > 1 ? prev.filter((_, idx) => idx !== index) : prev));
  }

  async function handleSaveProposal(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    if (lineItems.length === 0) {
      setFormError("Add at least one service line item.");
      return;
    }
    setSubmitting(true);
    try {
      const formattedItems = lineItems.map((it) => ({
        serviceId: it.serviceId,
        scopeDescription: it.scopeDescription.trim(),
        amount: Number(it.amount) || 0,
      }));

      if (editingProposal) {
        const res = await fetch(`/api/proposals/${editingProposal.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            scopeSummary: scopeSummary || null,
            currency,
            validUntil: validUntil || null,
            notes: notes || null,
            items: formattedItems,
          }),
        });
        const payload = (await res.json()) as { success: boolean; error?: { message?: string } };
        if (!res.ok || !payload.success) {
          setFormError(payload.error?.message ?? "Failed to update draft proposal.");
          return;
        }
        toast.success(`Proposal ${editingProposal.proposalCode} updated.`);
      } else {
        if (!selectedQueryId) {
          setFormError("Select an eligible Client Query first.");
          setSubmitting(false);
          return;
        }
        const res = await fetch("/api/proposals", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            queryId: selectedQueryId,
            scopeSummary: scopeSummary || null,
            currency,
            validUntil: validUntil || null,
            notes: notes || null,
            sendImmediately,
            items: formattedItems,
          }),
        });
        const payload = (await res.json()) as {
          success: boolean;
          data?: ProposalSummaryDto;
          error?: { message?: string };
        };
        if (!res.ok || !payload.success || !payload.data) {
          setFormError(payload.error?.message ?? "Failed to create proposal.");
          return;
        }
        toast.success(`Proposal ${payload.data.proposalCode} (v${payload.data.versionNumber}) created.`);
      }

      setEditorOpen(false);
      refresh();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Network error saving proposal.");
    } finally {
      setSubmitting(false);
    }
  }

  async function updateProposalStatus(proposalId: string, status: ProposalStatus) {
    try {
      const res = await fetch(`/api/proposals/${proposalId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      const payload = (await res.json()) as { success: boolean; error?: { message?: string } };
      if (!res.ok || !payload.success) {
        toast.error(payload.error?.message ?? "Unable to update proposal status.");
        return;
      }
      toast.success(`Proposal updated to ${PROPOSAL_STATUS_LABELS[status]}.`);
      refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Network error updating proposal.");
    }
  }

  const lineItemsTotal = lineItems.reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
  const hasFilters = search.trim().length > 0 || statusFilter !== "ALL";

  return (
    <PageContainer>
      <PageHeader
        title="Proposals"
        description="Commercial proposals, versioned pricing, scope breakdowns, validity windows, and client approval tracking."
        badge={
          <Badge variant="outline" className="tabular-nums">
            {pagination.total} Proposals
          </Badge>
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" onClick={refresh} disabled={loading}>
              <RefreshCwIcon className="mr-1.5 size-3.5" />
              Refresh
            </Button>
            <Button size="sm" variant="outline" render={<Link href="/sales/queries" />}>
              Open Queries
            </Button>
            {canMutate ? (
              <Button size="sm" onClick={openCreateDialog}>
                <PlusIcon className="mr-1.5 size-4" />
                Create Proposal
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
          placeholder="Search proposal code, client, or scope..."
          className="w-full sm:w-80"
        />
        <select
          aria-label="Filter by proposal status"
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setPage(1);
          }}
          className={SELECT_CLS}
        >
          <option value="ALL">All Statuses</option>
          {PROPOSAL_STATUSES.map((st) => (
            <option key={st} value={st}>
              {PROPOSAL_STATUS_LABELS[st]}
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
      ) : items.length === 0 ? (
        <EmptyState
          title="No proposals found"
          description={
            hasFilters
              ? "No proposals matched your search or status filter."
              : eligibleQueries.length === 0
                ? "Create a Client Query first, then draft and send commercial proposals here."
                : "Draft and send your first versioned commercial proposal against a Client Query."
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
                <Button size="sm" onClick={openCreateDialog}>
                  <PlusIcon className="mr-1.5 size-4" />
                  Create Proposal
                </Button>
              ) : (
                <Button size="sm" render={<Link href="/sales/queries" />}>
                  Create Client Query First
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
                    <TableHead>Proposal</TableHead>
                    <TableHead>Client</TableHead>
                    <TableHead>Related Query</TableHead>
                    <TableHead>Services</TableHead>
                    <TableHead>Budget</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Sent / Valid Until</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {items.map((row) => (
                    <TableRow key={row.id}>
                      <TableCell>
                        <button
                          type="button"
                          onClick={() => setInspectTarget(row)}
                          className="font-mono text-xs font-semibold text-primary hover:underline"
                        >
                          {row.proposalCode}
                        </button>
                        <div>
                          <Badge variant="outline" className="mt-0.5 text-[10px]">
                            v{row.versionNumber}
                          </Badge>
                        </div>
                      </TableCell>
                      <TableCell>
                        <Link
                          href={`/clients/${row.clientId}`}
                          className="font-medium hover:text-primary"
                        >
                          {row.clientName}
                        </Link>
                      </TableCell>
                      <TableCell>
                        <Link
                          href={`/sales/queries/${row.queryId}`}
                          className="font-mono text-xs text-primary hover:underline"
                        >
                          {row.queryCode}
                        </Link>
                        <div className="line-clamp-1 max-w-[180px] text-xs text-muted-foreground">
                          {row.querySubject}
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-wrap gap-1">
                          {row.items.map((it) => (
                            <Badge key={it.id} variant="secondary" className="text-[10px]">
                              {it.serviceName}
                            </Badge>
                          ))}
                        </div>
                      </TableCell>
                      <TableCell className="font-semibold tabular-nums">
                        {formatCurrency(Number(row.totalAmount), row.currency)}
                      </TableCell>
                      <TableCell>
                        <StatusBadge status={PROPOSAL_STATUS_LABELS[row.status]} />
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        <div>Sent: {row.sentAt ? formatDate(row.sentAt) : "Not sent"}</div>
                        {row.validUntil ? <div>Valid: {formatDate(row.validUntil)}</div> : null}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex flex-wrap justify-end gap-1">
                          <Button
                            size="xs"
                            variant="ghost"
                            onClick={() => setInspectTarget(row)}
                          >
                            <EyeIcon className="mr-1 size-3" />
                            View
                          </Button>
                          {row.deal ? (
                            <Button
                              size="xs"
                              variant="outline"
                              render={<Link href={`/sales/deals/${row.deal.id}`} />}
                            >
                              {row.deal.dealCode}
                            </Button>
                          ) : canMutate ? (
                            <>
                              {row.status === "DRAFT" ? (
                                <>
                                  <Button
                                    size="xs"
                                    variant="outline"
                                    onClick={() => openEditDraftDialog(row)}
                                  >
                                    <Edit3Icon className="mr-1 size-3" />
                                    Edit
                                  </Button>
                                  <Button
                                    size="xs"
                                    onClick={() => void updateProposalStatus(row.id, "SENT")}
                                  >
                                    Send
                                  </Button>
                                </>
                              ) : null}
                              {row.status === "SENT" ? (
                                <Button
                                  size="xs"
                                  variant="outline"
                                  onClick={() => void updateProposalStatus(row.id, "UNDER_REVIEW")}
                                >
                                  Review
                                </Button>
                              ) : null}
                              {row.status === "SENT" || row.status === "UNDER_REVIEW" ? (
                                <>
                                  <Button
                                    size="xs"
                                    onClick={() => void updateProposalStatus(row.id, "ACCEPTED")}
                                  >
                                    Accept
                                  </Button>
                                  <Button
                                    size="xs"
                                    variant="destructive"
                                    onClick={() => void updateProposalStatus(row.id, "DECLINED")}
                                  >
                                    Decline
                                  </Button>
                                </>
                              ) : null}
                              {row.status === "ACCEPTED" ? (
                                <Button
                                  size="xs"
                                  render={
                                    <Link
                                      href={`/sales/deals?convertQueryId=${row.queryId}&proposalId=${row.id}`}
                                    />
                                  }
                                >
                                  Convert to Deal
                                </Button>
                              ) : null}
                            </>
                          ) : null}
                        </div>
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
            Page {pagination.page} of {pagination.totalPages} ({pagination.total} proposals)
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

      {/* Create / Edit Draft Proposal Dialog */}
      <Dialog open={editorOpen} onOpenChange={setEditorOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>
              {editingProposal
                ? `Edit Draft ${editingProposal.proposalCode}`
                : "Create Commercial Proposal"}
            </DialogTitle>
            <DialogDescription>
              {editingProposal
                ? "Modify draft line items, scope summary, or validity window before sending to the client."
                : "Draft or send a versioned commercial proposal tied to an active Client Query."}
            </DialogDescription>
          </DialogHeader>

          {!editingProposal && !metaLoaded ? (
            <div className="py-6 text-center text-xs text-muted-foreground">
              Loading client queries and service catalog...
            </div>
          ) : !editingProposal && eligibleQueries.length === 0 ? (
            <div className="space-y-4 py-2 text-sm">
              <div className="rounded-md border bg-muted/30 p-3 text-xs text-muted-foreground">
                No active Client Queries available for proposals (queries already WON, LOST, or
                UNQUALIFIED are locked). Create a Client Query first.
              </div>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setEditorOpen(false)}>
                  Close
                </Button>
                <Button render={<Link href="/sales/queries" />}>Go to Client Queries</Button>
              </DialogFooter>
            </div>
          ) : (
            <form onSubmit={handleSaveProposal} className="space-y-4">
              {formError ? (
                <div className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                  {formError}
                </div>
              ) : null}

              {!editingProposal ? (
                <div className="space-y-1">
                  <Label htmlFor="prp-query">Client Query *</Label>
                  <select
                    id="prp-query"
                    required
                    value={selectedQueryId}
                    onChange={(e) => handleQuerySelectionChange(e.target.value)}
                    className={`w-full ${SELECT_CLS}`}
                  >
                    {eligibleQueries.map((q) => (
                      <option key={q.id} value={q.id}>
                        {q.queryCode} — {q.client.companyName} ({q.subject})
                      </option>
                    ))}
                  </select>
                </div>
              ) : null}

              <div className="space-y-1">
                <Label htmlFor="prp-scope">Scope Summary</Label>
                <Textarea
                  id="prp-scope"
                  rows={2}
                  value={scopeSummary}
                  onChange={(e) => setScopeSummary(e.target.value)}
                  placeholder="High-level executive overview of deliverables and timeline..."
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label htmlFor="prp-currency">Currency *</Label>
                  <Input
                    id="prp-currency"
                    maxLength={3}
                    required
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value.toUpperCase())}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="prp-valid-until">Valid Until</Label>
                  <Input
                    id="prp-valid-until"
                    type="date"
                    value={validUntil}
                    onChange={(e) => setValidUntil(e.target.value)}
                  />
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label>Service Line Items *</Label>
                  <Button type="button" size="xs" variant="outline" onClick={addLineItem}>
                    <PlusIcon className="mr-1 size-3" />
                    Add Line Item
                  </Button>
                </div>
                <div className="space-y-2 rounded-md border bg-muted/20 p-3">
                  {lineItems.map((item, idx) => (
                    <div
                      key={`${item.serviceId}-${idx}`}
                      className="grid gap-2 rounded border bg-background p-2.5 sm:grid-cols-12"
                    >
                      <div className="sm:col-span-4">
                        <select
                          aria-label={`Service for item ${idx + 1}`}
                          value={item.serviceId}
                          onChange={(e) => {
                            const val = e.target.value;
                            setLineItems((prev) =>
                              prev.map((p, i) => (i === idx ? { ...p, serviceId: val } : p)),
                            );
                          }}
                          className={`w-full ${SELECT_CLS}`}
                        >
                          {(metadata?.services ?? []).map((srv) => (
                            <option key={srv.id} value={srv.id}>
                              {srv.name}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="sm:col-span-5">
                        <Input
                          required
                          placeholder="Deliverable scope"
                          value={item.scopeDescription}
                          onChange={(e) => {
                            const val = e.target.value;
                            setLineItems((prev) =>
                              prev.map((p, i) =>
                                i === idx ? { ...p, scopeDescription: val } : p,
                              ),
                            );
                          }}
                        />
                      </div>
                      <div className="flex items-center gap-1 sm:col-span-3">
                        <Input
                          type="number"
                          min={0}
                          step="0.01"
                          required
                          value={item.amount}
                          onChange={(e) => {
                            const val = e.target.value;
                            setLineItems((prev) =>
                              prev.map((p, i) => (i === idx ? { ...p, amount: val } : p)),
                            );
                          }}
                        />
                        {lineItems.length > 1 ? (
                          <Button
                            type="button"
                            size="icon-xs"
                            variant="ghost"
                            onClick={() => removeLineItem(idx)}
                            aria-label="Remove line item"
                          >
                            <Trash2Icon className="size-3.5 text-destructive" />
                          </Button>
                        ) : null}
                      </div>
                    </div>
                  ))}
                  <div className="flex items-center justify-between pt-1 text-xs font-semibold">
                    <span>Calculated Total</span>
                    <span className="tabular-nums">
                      {formatCurrency(lineItemsTotal, currency || "USD")}
                    </span>
                  </div>
                </div>
              </div>

              <div className="space-y-1">
                <Label htmlFor="prp-notes">Internal / Commercial Notes</Label>
                <Textarea
                  id="prp-notes"
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Milestone terms, payment terms, assumptions..."
                />
              </div>

              {!editingProposal ? (
                <label className="flex cursor-pointer items-center gap-2 text-xs font-medium">
                  <Checkbox
                    checked={sendImmediately}
                    onCheckedChange={(v) => setSendImmediately(Boolean(v))}
                  />
                  <span>Mark as Sent immediately (advances Query to Proposal Sent)</span>
                </label>
              ) : null}

              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setEditorOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={submitting}>
                  {submitting
                    ? "Saving..."
                    : editingProposal
                      ? "Save Draft"
                      : "Create Proposal"}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {/* Inspect Proposal Details Dialog */}
      <Dialog open={Boolean(inspectTarget)} onOpenChange={(o) => !o && setInspectTarget(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          {inspectTarget ? (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  <span className="font-mono">{inspectTarget.proposalCode}</span>
                  <Badge variant="outline">v{inspectTarget.versionNumber}</Badge>
                  <StatusBadge status={PROPOSAL_STATUS_LABELS[inspectTarget.status]} />
                </DialogTitle>
                <DialogDescription>
                  {inspectTarget.clientName} · Query {inspectTarget.queryCode}
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-4 text-sm">
                <div className="grid grid-cols-2 gap-3 rounded-md border bg-muted/20 p-3 text-xs">
                  <div>
                    <div className="text-muted-foreground">Total Value</div>
                    <div className="font-semibold tabular-nums">
                      {formatCurrency(Number(inspectTarget.totalAmount), inspectTarget.currency)}
                    </div>
                  </div>
                  <div>
                    <div className="text-muted-foreground">Prepared By</div>
                    <div className="font-medium">{inspectTarget.createdByName}</div>
                  </div>
                  <div>
                    <div className="text-muted-foreground">Sent At</div>
                    <div>
                      {inspectTarget.sentAt ? formatDateTime(inspectTarget.sentAt) : "Not sent yet"}
                    </div>
                  </div>
                  <div>
                    <div className="text-muted-foreground">Valid Until</div>
                    <div>
                      {inspectTarget.validUntil ? formatDate(inspectTarget.validUntil) : "No expiry"}
                    </div>
                  </div>
                </div>

                {inspectTarget.scopeSummary ? (
                  <div>
                    <div className="text-xs font-medium text-muted-foreground">Scope Summary</div>
                    <p className="mt-1 whitespace-pre-wrap text-xs">{inspectTarget.scopeSummary}</p>
                  </div>
                ) : null}

                <div>
                  <div className="mb-1.5 text-xs font-medium text-muted-foreground">
                    Service Line Items
                  </div>
                  <div className="space-y-1.5">
                    {inspectTarget.items.map((it) => (
                      <div
                        key={it.id}
                        className="flex items-start justify-between gap-2 rounded border p-2 text-xs"
                      >
                        <div>
                          <div className="font-medium">{it.serviceName}</div>
                          <div className="text-muted-foreground">{it.scopeDescription}</div>
                        </div>
                        <div className="shrink-0 font-semibold tabular-nums">
                          {formatCurrency(Number(it.amount), inspectTarget.currency)}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {inspectTarget.notes ? (
                  <div>
                    <div className="text-xs font-medium text-muted-foreground">Commercial Notes</div>
                    <p className="mt-1 whitespace-pre-wrap text-xs">{inspectTarget.notes}</p>
                  </div>
                ) : null}
              </div>
              <DialogFooter>
                <Button
                  variant="outline"
                  render={<Link href={`/sales/queries/${inspectTarget.queryId}`} />}
                >
                  Open Query {inspectTarget.queryCode}
                </Button>
                <Button type="button" onClick={() => setInspectTarget(null)}>
                  Close
                </Button>
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </PageContainer>
  );
}
