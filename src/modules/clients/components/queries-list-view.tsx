"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { PlusIcon, RefreshCwIcon, UserCheckIcon } from "lucide-react";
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
import type { ClientType } from "@/generated/prisma/enums";
import { useEffectiveCapabilities } from "@/hooks/use-effective-capabilities";
import {
  ALL_QUERY_STATUSES,
  isProfileTrackedLeadSource,
  QUERY_STATUS_LABELS,
  type QueryMetadataDto,
  type QuerySummaryDto,
} from "@/modules/clients";
import { formatCurrency, formatDate } from "@/lib/utils";

interface QueriesApiResponse {
  success: boolean;
  data?: {
    items: QuerySummaryDto[];
    pagination: { page: number; pageSize: number; total: number; totalPages: number };
  };
  error?: { message?: string };
}

const SELECT_CLS =
  "h-9 rounded-md border border-input bg-background px-3 text-sm text-foreground shadow-xs outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30";

export function QueriesListView() {
  const router = useRouter();
  const capabilities = useEffectiveCapabilities();
  const canCreateQuery = capabilities.canCreateQuery;
  const canAssignQuery = capabilities.canAssignSalesMember || capabilities.canManageSystem;

  const [metadata, setMetadata] = useState<QueryMetadataDto | null>(null);
  const [queries, setQueries] = useState<QuerySummaryDto[]>([]);
  const [pagination, setPagination] = useState({ page: 1, pageSize: 20, total: 0, totalPages: 1 });
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [sourceFilter, setSourceFilter] = useState<string>("ALL");
  const [profileFilter, setProfileFilter] = useState<string>("");
  const [page, setPage] = useState(1);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Create Query dialog state
  const [createOpen, setCreateOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [clientMode, setClientMode] = useState<"existing" | "new">("existing");
  const [clientId, setClientId] = useState("");
  const [clientContactId, setClientContactId] = useState("");
  const [newCompanyName, setNewCompanyName] = useState("");
  const [newClientCountry, setNewClientCountry] = useState("United States");
  const [newClientType, setNewClientType] = useState<ClientType>("SMB");
  const [newContactName, setNewContactName] = useState("");
  const [newContactEmail, setNewContactEmail] = useState("");
  const [newContactPhone, setNewContactPhone] = useState("");

  const [leadSourceId, setLeadSourceId] = useState("");
  const [sourceProfileName, setSourceProfileName] = useState("");
  const [subject, setSubject] = useState("");
  const [requirements, setRequirements] = useState("");
  const [estimatedBudget, setEstimatedBudget] = useState("20000");
  const [currency, setCurrency] = useState("USD");
  const [selectedServiceIds, setSelectedServiceIds] = useState<string[]>([]);
  const [nextFollowUpAt, setNextFollowUpAt] = useState("");

  // Quick Assign dialog state
  const [assignTarget, setAssignTarget] = useState<QuerySummaryDto | null>(null);
  const [assignEmployeeId, setAssignEmployeeId] = useState("");
  const [assignNotes, setAssignNotes] = useState("");
  const [assignError, setAssignError] = useState<string | null>(null);
  const [assigning, setAssigning] = useState(false);

  const prefillHandledRef = useRef(false);

  const refresh = useCallback(() => {
    setLoading(true);
    setErrorMessage(null);
    setReloadNonce((n) => n + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/queries/metadata", { cache: "no-store" })
      .then((res) => res.json())
      .then((payload: { success: boolean; data?: QueryMetadataDto }) => {
        if (cancelled || !payload.success || !payload.data) return;
        const meta = payload.data;
        setMetadata(meta);
        if (meta.clients.length > 0) {
          setClientId((prev) => prev || meta.clients[0]!.id);
          setClientContactId((prev) => prev || meta.clients[0]!.contacts[0]?.id || "");
          setClientMode("existing");
        } else {
          setClientMode("new");
        }
        if (meta.leadSources.length > 0) {
          setLeadSourceId((prev) => prev || meta.leadSources[0]!.id);
        }
        if (meta.services.length > 0) {
          setSelectedServiceIds((prev) =>
            prev.length > 0 ? prev : [meta.services[0]!.id],
          );
        }

        if (!prefillHandledRef.current && typeof window !== "undefined") {
          const qs = new URLSearchParams(window.location.search);
          const newForClient = qs.get("newForClient");
          if (newForClient && canCreateQuery) {
            prefillHandledRef.current = true;
            const match = meta.clients.find((c) => c.id === newForClient);
            if (match) {
              setClientMode("existing");
              setClientId(match.id);
              setClientContactId(match.contacts[0]?.id ?? "");
            }
            setCreateOpen(true);
          }
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [reloadNonce, canCreateQuery]);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const params = new URLSearchParams({ page: String(page), pageSize: "20" });
        if (search.trim()) params.set("search", search.trim());
        if (statusFilter !== "ALL") params.set("status", statusFilter);
        if (sourceFilter !== "ALL") params.set("leadSourceId", sourceFilter);
        if (profileFilter) params.set("sourceProfileName", profileFilter);

        const res = await fetch(`/api/queries?${params.toString()}`, { cache: "no-store" });
        const payload = (await res.json()) as QueriesApiResponse;
        if (!res.ok || !payload.success || !payload.data) {
          throw new Error(payload.error?.message ?? "Failed to load client queries.");
        }
        if (!cancelled) {
          setQueries(payload.data.items);
          setPagination(payload.data.pagination);
          setErrorMessage(null);
        }
      } catch (err) {
        if (!cancelled) {
          setErrorMessage(err instanceof Error ? err.message : "Failed to load client queries.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [page, search, statusFilter, sourceFilter, profileFilter, reloadNonce]);

  const effectiveClientId = clientId || metadata?.clients[0]?.id || "";
  const effectiveLeadSourceId = leadSourceId || metadata?.leadSources[0]?.id || "";
  const selectedLeadSource = metadata?.leadSources.find((s) => s.id === effectiveLeadSourceId);
  const requiresProfileName = isProfileTrackedLeadSource(selectedLeadSource?.name);
  const profileSuggestions = (metadata?.sourceProfiles ?? []).filter(
    (p) => p.leadSourceId === effectiveLeadSourceId,
  );
  const effectiveServiceIds =
    selectedServiceIds.length > 0
      ? selectedServiceIds
      : metadata?.services[0]
        ? [metadata.services[0].id]
        : [];
  const selectedClient = metadata?.clients.find((c) => c.id === effectiveClientId);

  function openCreateDialog(preferredClientId?: string) {
    setFormError(null);
    setSubject("");
    setSourceProfileName("");
    setRequirements("");
    setEstimatedBudget("20000");
    setCurrency("USD");
    setNextFollowUpAt("");
    setNewCompanyName("");
    setNewContactName("");
    setNewContactEmail("");
    setNewContactPhone("");
    if (metadata?.clients.length) {
      const target = preferredClientId
        ? metadata.clients.find((c) => c.id === preferredClientId) ?? metadata.clients[0]!
        : metadata.clients[0]!;
      setClientMode("existing");
      setClientId(target.id);
      setClientContactId(target.contacts[0]?.id ?? "");
    } else {
      setClientMode("new");
    }
    if (metadata?.leadSources.length) {
      setLeadSourceId(metadata.leadSources[0]!.id);
    }
    if (metadata?.services.length) {
      setSelectedServiceIds([metadata.services[0]!.id]);
    }
    setCreateOpen(true);
  }

  function toggleService(serviceId: string) {
    setSelectedServiceIds((prev) =>
      prev.includes(serviceId)
        ? prev.length > 1
          ? prev.filter((id) => id !== serviceId)
          : prev
        : [...prev, serviceId],
    );
  }

  async function handleCreateQuery(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);

    if (clientMode === "new") {
      if (!newCompanyName.trim()) {
        setFormError("Company name is required to create a new client.");
        return;
      }
      const anyContactField =
        newContactName.trim().length > 0 ||
        newContactEmail.trim().length > 0 ||
        newContactPhone.trim().length > 0;
      if (anyContactField && (!newContactName.trim() || !newContactEmail.trim())) {
        setFormError(
          "Provide both Contact Name and Contact Email when adding a primary contact for the new client.",
        );
        return;
      }
    }

    if (requiresProfileName && sourceProfileName.trim().length < 2) {
      setFormError(
        `Profile Name is required when Lead Source is ${selectedLeadSource?.name ?? "Fiverr / Upwork"}.`,
      );
      return;
    }

    setSubmitting(true);
    try {
      let targetClientId = effectiveClientId;
      let targetContactId: string | null = clientContactId || null;

      if (clientMode === "new") {
        const clientRes = await fetch("/api/clients", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            companyName: newCompanyName.trim(),
            country: newClientCountry.trim() || "United States",
            clientType: newClientType,
            status: "PROSPECT",
            ...(newContactName.trim() && newContactEmail.trim()
              ? {
                  primaryContact: {
                    name: newContactName.trim(),
                    email: newContactEmail.trim(),
                    phone: newContactPhone.trim() || null,
                    isPrimary: true,
                  },
                }
              : {}),
          }),
        });
        const clientPayload = (await clientRes.json()) as {
          success: boolean;
          data?: { id: string; contacts: Array<{ id: string }> };
          error?: { message?: string };
        };
        if (!clientRes.ok || !clientPayload.success || !clientPayload.data) {
          setFormError(clientPayload.error?.message ?? "Failed to register new client.");
          setSubmitting(false);
          return;
        }
        targetClientId = clientPayload.data.id;
        targetContactId = clientPayload.data.contacts[0]?.id ?? null;
      }

      const res = await fetch("/api/queries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clientId: targetClientId,
          clientContactId: targetContactId,
          leadSourceId: effectiveLeadSourceId,
          sourceProfileName: requiresProfileName ? sourceProfileName.trim() : null,
          subject,
          requirements,
          estimatedBudget: Number(estimatedBudget) || 0,
          currency,
          serviceIds: effectiveServiceIds,
          nextFollowUpAt: nextFollowUpAt || null,
        }),
      });
      const payload = (await res.json()) as {
        success: boolean;
        data?: QuerySummaryDto;
        error?: { message?: string };
      };
      if (!res.ok || !payload.success || !payload.data) {
        setFormError(payload.error?.message ?? "Failed to create client query.");
        return;
      }

      toast.success(`Query ${payload.data.queryCode} created.`);
      setCreateOpen(false);
      refresh();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Network error while creating query.");
    } finally {
      setSubmitting(false);
    }
  }

  function openQuickAssign(query: QuerySummaryDto) {
    setAssignError(null);
    setAssignTarget(query);
    setAssignNotes("");
    const candidate =
      metadata?.salesEmployees.find((s) => s.employeeId !== query.activeAssignment?.employeeId) ??
      metadata?.salesEmployees[0];
    setAssignEmployeeId(candidate?.employeeId ?? "");
  }

  async function handleQuickAssign(e: React.FormEvent) {
    e.preventDefault();
    if (!assignTarget || !assignEmployeeId) return;
    setAssigning(true);
    setAssignError(null);
    try {
      const res = await fetch(`/api/queries/${assignTarget.id}/assign`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          employeeId: assignEmployeeId,
          notes: assignNotes || null,
        }),
      });
      const payload = (await res.json()) as { success: boolean; error?: { message?: string } };
      if (!res.ok || !payload.success) {
        setAssignError(payload.error?.message ?? "Failed to assign sales member.");
        return;
      }
      toast.success(`Assigned sales owner to ${assignTarget.queryCode}.`);
      setAssignTarget(null);
      refresh();
    } catch (err) {
      setAssignError(err instanceof Error ? err.message : "Failed to assign sales member.");
    } finally {
      setAssigning(false);
    }
  }

  const hasFilters =
    search.trim().length > 0 ||
    statusFilter !== "ALL" ||
    sourceFilter !== "ALL" ||
    profileFilter !== "";

  return (
    <PageContainer>
      <PageHeader
        title="Client Queries"
        description="Track inbound & outbound sales opportunities, lead sources, requested services, assignments, and qualification status."
        badge={
          <Badge variant="outline" className="tabular-nums">
            {pagination.total} Queries
          </Badge>
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" onClick={refresh} disabled={loading}>
              <RefreshCwIcon className="mr-1.5 size-3.5" />
              Refresh
            </Button>
            {canCreateQuery ? (
              <Button size="sm" onClick={() => openCreateDialog()}>
                <PlusIcon className="mr-1.5 size-4" />
                Create Query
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
          placeholder="Search query code, client, contact, or subject..."
          className="w-full sm:w-72"
        />
        <select
          aria-label="Filter by query status"
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setPage(1);
          }}
          className={SELECT_CLS}
        >
          <option value="ALL">All Statuses</option>
          {ALL_QUERY_STATUSES.map((st) => (
            <option key={st} value={st}>
              {QUERY_STATUS_LABELS[st]}
            </option>
          ))}
        </select>
        <select
          aria-label="Filter by lead source"
          value={sourceFilter}
          onChange={(e) => {
            setSourceFilter(e.target.value);
            setProfileFilter("");
            setPage(1);
          }}
          className={SELECT_CLS}
        >
          <option value="ALL">All Lead Sources</option>
          {(metadata?.leadSources ?? []).map((src) => (
            <option key={src.id} value={src.id}>
              {src.name}
            </option>
          ))}
        </select>
        {(metadata?.sourceProfiles ?? []).length > 0 ? (
          <select
            aria-label="Filter by source profile"
            value={profileFilter}
            onChange={(e) => {
              setProfileFilter(e.target.value);
              setPage(1);
            }}
            className={SELECT_CLS}
          >
            <option value="">All Fiverr / Upwork Profiles</option>
            {(metadata?.sourceProfiles ?? []).map((sp) => (
              <option key={`${sp.leadSourceId}:${sp.profileName}`} value={sp.profileName}>
                {sp.leadSourceName}: {sp.profileName} ({sp.queriesCount})
              </option>
            ))}
          </select>
        ) : null}
        {hasFilters ? (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              setSearch("");
              setStatusFilter("ALL");
              setSourceFilter("ALL");
              setProfileFilter("");
              setPage(1);
            }}
          >
            Clear Filters
          </Button>
        ) : null}
      </FilterToolbar>

      {(metadata?.sourceProfiles ?? []).length > 0 ? (
        <div className="mb-4 flex flex-wrap items-center gap-2 rounded-lg border bg-muted/20 px-3 py-2.5 text-xs">
          <span className="font-semibold text-muted-foreground">
            Fiverr / Upwork Profiles:
          </span>
          {metadata!.sourceProfiles.map((sp) => {
            const active =
              profileFilter.toLowerCase() === sp.profileName.toLowerCase() &&
              (sourceFilter === "ALL" || sourceFilter === sp.leadSourceId);
            return (
              <button
                key={`${sp.leadSourceId}:${sp.profileName}`}
                type="button"
                onClick={() => {
                  if (active) {
                    setProfileFilter("");
                    setSourceFilter("ALL");
                  } else {
                    setSourceFilter(sp.leadSourceId);
                    setProfileFilter(sp.profileName);
                  }
                  setPage(1);
                }}
                className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-left transition ${
                  active
                    ? "border-primary bg-primary/10 font-semibold text-primary"
                    : "bg-background hover:bg-muted/60"
                }`}
              >
                <span className="font-medium">
                  {sp.leadSourceName} · {sp.profileName}
                </span>
                <Badge variant="secondary" className="text-[10px] tabular-nums">
                  {sp.queriesCount} queries
                </Badge>
                <Badge variant="outline" className="text-[10px] tabular-nums">
                  {sp.confirmedDealsCount} deals · {sp.projectsCount} proj
                </Badge>
              </button>
            );
          })}
        </div>
      ) : null}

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
      ) : queries.length === 0 ? (
        <EmptyState
          title="No client queries found"
          description={
            hasFilters
              ? "No client queries match your active search or filters."
              : "Create your first Client Query to capture a sales opportunity and link requested services."
          }
          action={
            hasFilters ? (
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setSearch("");
                  setStatusFilter("ALL");
                  setSourceFilter("ALL");
                  setProfileFilter("");
                  setPage(1);
                }}
              >
                Clear Filters
              </Button>
            ) : canCreateQuery ? (
              <Button size="sm" onClick={() => openCreateDialog()}>
                <PlusIcon className="mr-1.5 size-4" />
                Create First Query
              </Button>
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
                    <TableHead>Query ID</TableHead>
                    <TableHead>Client & Subject</TableHead>
                    <TableHead>Services</TableHead>
                    <TableHead>Lead Source</TableHead>
                    <TableHead>Budget</TableHead>
                    <TableHead>Assigned To</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Received</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {queries.map((row) => {
                    const isClosed =
                      row.status === "WON" ||
                      row.status === "LOST" ||
                      row.status === "UNQUALIFIED";
                    return (
                      <TableRow
                        key={row.id}
                        className="cursor-pointer hover:bg-muted/40"
                        onClick={() => router.push(`/sales/queries/${row.id}`)}
                      >
                        <TableCell>
                          <Link
                            href={`/sales/queries/${row.id}`}
                            onClick={(e) => e.stopPropagation()}
                            className="font-mono text-xs font-semibold text-primary hover:underline"
                          >
                            {row.queryCode}
                          </Link>
                        </TableCell>
                        <TableCell>
                          <div className="min-w-[180px]">
                            <div className="font-medium text-foreground">
                              {row.client.companyName}
                            </div>
                            <div className="line-clamp-1 text-xs text-muted-foreground">
                              {row.subject}
                            </div>
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-wrap gap-1">
                            {row.services.slice(0, 2).map((s) => (
                              <Badge key={s.id} variant="secondary" className="text-[10px]">
                                {s.name}
                              </Badge>
                            ))}
                            {row.services.length > 2 ? (
                              <Badge variant="outline" className="text-[10px]">
                                +{row.services.length - 2}
                              </Badge>
                            ) : null}
                          </div>
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          <div>{row.leadSource.name}</div>
                          {row.sourceProfileName ? (
                            <div className="mt-0.5 font-medium text-primary">
                              Profile: {row.sourceProfileName}
                            </div>
                          ) : null}
                        </TableCell>
                        <TableCell className="font-semibold tabular-nums">
                          {formatCurrency(Number(row.estimatedBudget), row.currency)}
                        </TableCell>
                        <TableCell className="text-xs">
                          {row.activeAssignment ? (
                            row.activeAssignment.name
                          ) : (
                            <span className="text-muted-foreground">Unassigned</span>
                          )}
                        </TableCell>
                        <TableCell>
                          <StatusBadge status={QUERY_STATUS_LABELS[row.status]} />
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          {formatDate(row.receivedAt)}
                        </TableCell>
                        <TableCell className="text-right" onClick={(e) => e.stopPropagation()}>
                          <div className="flex justify-end gap-1">
                            {canAssignQuery && !isClosed ? (
                              <Button
                                size="xs"
                                variant="outline"
                                onClick={() => openQuickAssign(row)}
                              >
                                <UserCheckIcon className="mr-1 size-3" />
                                Assign
                              </Button>
                            ) : null}
                            <Button
                              size="xs"
                              variant="outline"
                              render={<Link href={`/sales/queries/${row.id}`} />}
                            >
                              View
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>
      )}

      {pagination.totalPages > 1 ? (
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span>
            Page {pagination.page} of {pagination.totalPages} ({pagination.total} queries)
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

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Create Client Query</DialogTitle>
            <DialogDescription>
              Log a new business opportunity backed by PostgreSQL lead sources and service catalog.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateQuery} className="space-y-4">
            {formError ? (
              <div className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                {formError}
              </div>
            ) : null}

            <div className="space-y-2 rounded-md border bg-muted/20 p-3">
              <div className="flex items-center justify-between">
                <Label>Client Account *</Label>
                {metadata?.clients.length ? (
                  <button
                    type="button"
                    className="text-xs font-medium text-primary hover:underline"
                    onClick={() =>
                      setClientMode((m) => (m === "existing" ? "new" : "existing"))
                    }
                  >
                    {clientMode === "existing" ? "+ New Client Instead" : "Select Existing Client"}
                  </button>
                ) : null}
              </div>

              {clientMode === "existing" && metadata?.clients.length ? (
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <Label htmlFor="q-client" className="text-xs">
                      Existing Client
                    </Label>
                    <select
                      id="q-client"
                      value={effectiveClientId}
                      onChange={(e) => {
                        const nextClientId = e.target.value;
                        setClientId(nextClientId);
                        const match = metadata.clients.find((c) => c.id === nextClientId);
                        setClientContactId(match?.contacts[0]?.id ?? "");
                      }}
                      className={`w-full ${SELECT_CLS}`}
                    >
                      {metadata.clients.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.companyName} ({c.country})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="q-contact" className="text-xs">
                      Contact Person
                    </Label>
                    <select
                      id="q-contact"
                      value={clientContactId}
                      onChange={(e) => setClientContactId(e.target.value)}
                      className={`w-full ${SELECT_CLS}`}
                    >
                      <option value="">None / Select later</option>
                      {(selectedClient?.contacts ?? []).map((ct) => (
                        <option key={ct.id} value={ct.id}>
                          {ct.name} ({ct.email})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <Label htmlFor="q-new-company" className="text-xs">
                      New Company Name *
                    </Label>
                    <Input
                      id="q-new-company"
                      required={clientMode === "new"}
                      value={newCompanyName}
                      onChange={(e) => setNewCompanyName(e.target.value)}
                      placeholder="e.g., Horizon Retail Group"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="q-new-country" className="text-xs">
                      Country *
                    </Label>
                    <Input
                      id="q-new-country"
                      required={clientMode === "new"}
                      value={newClientCountry}
                      onChange={(e) => setNewClientCountry(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="q-new-contact-name" className="text-xs">
                      Contact Name (Recommended)
                    </Label>
                    <Input
                      id="q-new-contact-name"
                      value={newContactName}
                      onChange={(e) => setNewContactName(e.target.value)}
                      placeholder="Primary contact name"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="q-new-contact-email" className="text-xs">
                      Contact Email (Recommended)
                    </Label>
                    <Input
                      id="q-new-contact-email"
                      type="email"
                      value={newContactEmail}
                      onChange={(e) => setNewContactEmail(e.target.value)}
                      placeholder="contact@company.com"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="q-new-contact-phone" className="text-xs">
                      Contact Phone (Optional)
                    </Label>
                    <Input
                      id="q-new-contact-phone"
                      value={newContactPhone}
                      onChange={(e) => setNewContactPhone(e.target.value)}
                      placeholder="+1 555-0142"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="q-new-type" className="text-xs">
                      Client Type
                    </Label>
                    <select
                      id="q-new-type"
                      value={newClientType}
                      onChange={(e) => setNewClientType(e.target.value as ClientType)}
                      className={`w-full ${SELECT_CLS}`}
                    >
                      <option value="SMB">SMB</option>
                      <option value="STARTUP">Startup</option>
                      <option value="ENTERPRISE">Enterprise</option>
                      <option value="AGENCY_PARTNER">Agency Partner</option>
                    </select>
                  </div>
                </div>
              )}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="q-subject">Subject *</Label>
                <Input
                  id="q-subject"
                  required
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="e.g., Custom B2B Logistics Portal"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="q-source">Lead Source *</Label>
                <select
                  id="q-source"
                  required
                  value={effectiveLeadSourceId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setLeadSourceId(nextId);
                    const nextSource = metadata?.leadSources.find((s) => s.id === nextId);
                    if (!isProfileTrackedLeadSource(nextSource?.name)) {
                      setSourceProfileName("");
                    }
                  }}
                  className={`w-full ${SELECT_CLS}`}
                >
                  {(metadata?.leadSources ?? []).map((src) => (
                    <option key={src.id} value={src.id}>
                      {src.name}
                    </option>
                  ))}
                </select>
              </div>
              {requiresProfileName ? (
                <div className="space-y-1.5">
                  <Label htmlFor="q-profile-name">
                    {selectedLeadSource?.name} Profile Name *
                  </Label>
                  <Input
                    id="q-profile-name"
                    required
                    list="create-query-profile-suggestions"
                    value={sourceProfileName}
                    onChange={(e) => setSourceProfileName(e.target.value)}
                    placeholder={`e.g., DoptorTech ${selectedLeadSource?.name ?? "Agency"} Profile`}
                  />
                  {profileSuggestions.length > 0 ? (
                    <datalist id="create-query-profile-suggestions">
                      {profileSuggestions.map((sp) => (
                        <option key={sp.profileName} value={sp.profileName} />
                      ))}
                    </datalist>
                  ) : null}
                </div>
              ) : null}
              <div className="grid grid-cols-3 gap-2">
                <div className="col-span-2 space-y-1.5">
                  <Label htmlFor="q-budget">Est. Budget</Label>
                  <Input
                    id="q-budget"
                    type="number"
                    min={0}
                    step="0.01"
                    value={estimatedBudget}
                    onChange={(e) => setEstimatedBudget(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="q-currency">Currency</Label>
                  <Input
                    id="q-currency"
                    maxLength={3}
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value.toUpperCase())}
                  />
                </div>
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="q-followup">Next Follow-Up Date (Optional)</Label>
                <Input
                  id="q-followup"
                  type="date"
                  value={nextFollowUpAt}
                  onChange={(e) => setNextFollowUpAt(e.target.value)}
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label>Requested Services * (Select at least one)</Label>
              <div className="grid gap-2 rounded-md border p-3 sm:grid-cols-2">
                {(metadata?.services ?? []).map((srv) => (
                  <label
                    key={srv.id}
                    className="flex cursor-pointer items-center gap-2 text-xs font-medium"
                  >
                    <Checkbox
                      checked={effectiveServiceIds.includes(srv.id)}
                      onCheckedChange={() => toggleService(srv.id)}
                    />
                    <span>{srv.name}</span>
                  </label>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="q-requirements">Requirements *</Label>
              <Textarea
                id="q-requirements"
                required
                rows={3}
                value={requirements}
                onChange={(e) => setRequirements(e.target.value)}
                placeholder="Summarize technical and business scope..."
              />
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? "Creating..." : "Create Query"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(assignTarget)} onOpenChange={(o) => !o && setAssignTarget(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              Assign Sales Member — {assignTarget?.queryCode}
            </DialogTitle>
            <DialogDescription>
              Reassigning preserves full historical assignment records in PostgreSQL.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleQuickAssign} className="space-y-3">
            {assignError ? (
              <div className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                {assignError}
              </div>
            ) : null}
            <div className="space-y-1">
              <Label htmlFor="quick-assign-employee">Sales Employee *</Label>
              <select
                id="quick-assign-employee"
                required
                value={assignEmployeeId}
                onChange={(e) => setAssignEmployeeId(e.target.value)}
                className={`w-full ${SELECT_CLS}`}
              >
                {(metadata?.salesEmployees ?? []).map((emp) => (
                  <option key={emp.employeeId} value={emp.employeeId}>
                    {emp.name} ({emp.designation})
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="quick-assign-notes">Handover / Assignment Notes</Label>
              <Textarea
                id="quick-assign-notes"
                rows={2}
                value={assignNotes}
                onChange={(e) => setAssignNotes(e.target.value)}
                placeholder="Context for sales owner..."
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setAssignTarget(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={assigning || !assignEmployeeId}>
                {assigning ? "Assigning..." : "Assign Sales Member"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </PageContainer>
  );
}
