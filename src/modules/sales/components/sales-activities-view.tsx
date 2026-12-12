"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { MessageSquareIcon, PlusIcon, RefreshCwIcon } from "lucide-react";
import { toast } from "sonner";
import { PageContainer } from "@/components/layout/page-container";
import { EmptyState } from "@/components/shared/empty-state";
import { FilterToolbar } from "@/components/shared/filter-toolbar";
import { LoadingSkeleton } from "@/components/shared/loading-skeleton";
import { PageHeader } from "@/components/shared/page-header";
import { SearchInput } from "@/components/shared/search-input";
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
import { Textarea } from "@/components/ui/textarea";
import type { CommunicationChannel, CommunicationDirection } from "@/generated/prisma/enums";
import { useEffectiveCapabilities } from "@/hooks/use-effective-capabilities";
import type { QueryMetadataDto, QuerySummaryDto } from "@/modules/clients";
import {
  COMMUNICATION_CHANNELS,
  COMMUNICATION_DIRECTIONS,
  type SalesActivityDto,
} from "@/modules/sales";
import { formatDate, formatDateTime } from "@/lib/utils";

const SELECT_CLS =
  "h-9 rounded-md border border-input bg-background px-3 text-sm text-foreground shadow-xs outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30";

export function SalesActivitiesView() {
  const capabilities = useEffectiveCapabilities();
  const canLog = capabilities.canCreateQuery;

  const [activities, setActivities] = useState<SalesActivityDto[]>([]);
  const [pagination, setPagination] = useState({ page: 1, pageSize: 20, total: 0, totalPages: 1 });
  const [queries, setQueries] = useState<QuerySummaryDto[]>([]);
  const [metadata, setMetadata] = useState<QueryMetadataDto | null>(null);
  const [search, setSearch] = useState("");
  const [channelFilter, setChannelFilter] = useState("ALL");
  const [clientFilter, setClientFilter] = useState("ALL");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [queryId, setQueryId] = useState("");
  const [contactId, setContactId] = useState("");
  const [quickContactName, setQuickContactName] = useState("");
  const [quickContactEmail, setQuickContactEmail] = useState("");
  const [channel, setChannel] = useState<CommunicationChannel>("ZOOM");
  const [direction, setDirection] = useState<CommunicationDirection>("OUTBOUND");
  const [subject, setSubject] = useState("");
  const [summary, setSummary] = useState("");
  const [nextFollowUp, setNextFollowUp] = useState("");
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
      .then(([queriesPayload, metaPayload]) => {
        if (cancelled) return;
        const qRes = queriesPayload as { success: boolean; data?: { items: QuerySummaryDto[] } };
        const mRes = metaPayload as { success: boolean; data?: QueryMetadataDto };
        if (qRes.success && qRes.data) {
          setQueries(qRes.data.items);
          if (qRes.data.items[0]) {
            setQueryId((prev) => prev || qRes.data!.items[0]!.id);
          }
        }
        if (mRes.success && mRes.data) {
          setMetadata(mRes.data);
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
        if (channelFilter !== "ALL") params.set("channel", channelFilter);
        if (clientFilter !== "ALL") params.set("clientId", clientFilter);

        const res = await fetch(`/api/sales/activities?${params.toString()}`, {
          cache: "no-store",
        });
        const payload = (await res.json()) as {
          success: boolean;
          data?: {
            items: SalesActivityDto[];
            pagination: { page: number; pageSize: number; total: number; totalPages: number };
          };
          error?: { message?: string };
        };
        if (!res.ok || !payload.success || !payload.data) {
          throw new Error(payload.error?.message ?? "Failed to load sales activities.");
        }
        if (!cancelled) {
          setActivities(payload.data.items);
          setPagination(payload.data.pagination);
          setErrorMessage(null);
        }
      } catch (err) {
        if (!cancelled) {
          setErrorMessage(
            err instanceof Error ? err.message : "Failed to load sales activities.",
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [page, search, channelFilter, clientFilter, reloadNonce]);

  const effectiveQueryId = queryId || queries[0]?.id || "";
  const selectedQuery = queries.find((q) => q.id === effectiveQueryId);
  const clientRecord = metadata?.clients.find((c) => c.id === selectedQuery?.client.id);
  const availableContacts = clientRecord?.contacts ?? [];
  const effectiveContactId =
    contactId && availableContacts.some((c) => c.id === contactId)
      ? contactId
      : selectedQuery?.clientContact?.id ?? availableContacts[0]?.id ?? "";

  function openLogDialog() {
    setFormError(null);
    setSubject("");
    setSummary("");
    setNextFollowUp("");
    setQuickContactName("");
    setQuickContactEmail("");
    if (queries[0]) {
      setQueryId((prev) => prev || queries[0]!.id);
    }
    setDialogOpen(true);
  }

  async function handleLogSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!effectiveQueryId || !selectedQuery) {
      setFormError("Select a Client Query first.");
      return;
    }
    setSubmitting(true);
    setFormError(null);
    try {
      let targetContactId = effectiveContactId;
      if (!targetContactId) {
        if (!quickContactName.trim() || !quickContactEmail.trim()) {
          setFormError(
            "This client has no contacts yet. Enter Contact Name & Contact Email below to register one.",
          );
          setSubmitting(false);
          return;
        }
        const contactRes = await fetch(`/api/clients/${selectedQuery.client.id}/contacts`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: quickContactName.trim(),
            email: quickContactEmail.trim(),
            isPrimary: true,
          }),
        });
        const contactPayload = (await contactRes.json()) as {
          success: boolean;
          data?: { id: string };
          error?: { message?: string };
        };
        if (!contactRes.ok || !contactPayload.success || !contactPayload.data) {
          setFormError(contactPayload.error?.message ?? "Failed to create client contact.");
          setSubmitting(false);
          return;
        }
        targetContactId = contactPayload.data.id;
      }

      const res = await fetch("/api/sales/activities", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          queryId: effectiveQueryId,
          clientContactId: targetContactId,
          channel,
          direction,
          subject,
          summary,
          nextFollowUpAt: nextFollowUp || null,
        }),
      });
      const payload = (await res.json()) as { success: boolean; error?: { message?: string } };
      if (!res.ok || !payload.success) {
        setFormError(payload.error?.message ?? "Failed to log interaction.");
        return;
      }
      toast.success("Sales interaction recorded in PostgreSQL.");
      setDialogOpen(false);
      setQuickContactName("");
      setQuickContactEmail("");
      setSubject("");
      setSummary("");
      setNextFollowUp("");
      refresh();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Failed to log interaction.");
    } finally {
      setSubmitting(false);
    }
  }

  const hasFilters = search.trim().length > 0 || channelFilter !== "ALL" || clientFilter !== "ALL";

  return (
    <PageContainer>
      <PageHeader
        title="Sales Activities"
        description="Chronological log of client discovery calls, follow-ups, proposal reviews, and channel outreach linked to queries."
        badge={
          <Badge variant="outline" className="tabular-nums">
            {pagination.total} Interactions
          </Badge>
        }
        actions={
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={refresh} disabled={loading}>
              <RefreshCwIcon className="mr-1.5 size-3.5" />
              Refresh
            </Button>
            {canLog ? (
              <Button size="sm" onClick={openLogDialog}>
                <PlusIcon className="mr-1.5 size-4" />
                Log Interaction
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
          placeholder="Search subject, summary, client, or contact..."
          className="w-full sm:w-72"
        />
        <select
          aria-label="Filter by communication channel"
          value={channelFilter}
          onChange={(e) => {
            setChannelFilter(e.target.value);
            setPage(1);
          }}
          className={SELECT_CLS}
        >
          <option value="ALL">All Channels</option>
          {COMMUNICATION_CHANNELS.map((ch) => (
            <option key={ch} value={ch}>
              {ch}
            </option>
          ))}
        </select>
        <select
          aria-label="Filter by client"
          value={clientFilter}
          onChange={(e) => {
            setClientFilter(e.target.value);
            setPage(1);
          }}
          className={SELECT_CLS}
        >
          <option value="ALL">All Clients</option>
          {(metadata?.clients ?? []).map((c) => (
            <option key={c.id} value={c.id}>
              {c.companyName}
            </option>
          ))}
        </select>
        {hasFilters ? (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              setSearch("");
              setChannelFilter("ALL");
              setClientFilter("ALL");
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
        <LoadingSkeleton rows={5} />
      ) : activities.length === 0 ? (
        <EmptyState
          title="No sales activities logged yet"
          description={
            hasFilters
              ? "No client interactions match your current filters."
              : queries.length === 0
                ? "Create a Client Query first, then log discovery calls, WhatsApp chats, emails, and scheduled follow-ups here."
                : "Record a call, meeting, email, or WhatsApp interaction tied to an active Client Query."
          }
          action={
            hasFilters ? (
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setSearch("");
                  setChannelFilter("ALL");
                  setClientFilter("ALL");
                  setPage(1);
                }}
              >
                Clear Filters
              </Button>
            ) : canLog ? (
              queries.length > 0 ? (
                <Button size="sm" onClick={openLogDialog}>
                  <PlusIcon className="mr-1.5 size-4" />
                  Log Interaction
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
        <div className="space-y-3">
          {activities.map((item) => (
            <Card key={item.id}>
              <CardContent className="space-y-2 pt-4 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <MessageSquareIcon className="size-4 text-primary" />
                    <Link
                      href={`/sales/activities/${item.id}`}
                      className="font-semibold hover:text-primary"
                    >
                      {item.subject}
                    </Link>
                  </div>
                  <Badge variant="outline" className="text-[11px]">
                    {item.channel} ({item.direction})
                  </Badge>
                </div>
                <p className="text-xs text-muted-foreground">{item.summary}</p>
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
                  <span>
                    Client:{" "}
                    <Link
                      href={`/clients/${item.clientId}`}
                      className="font-semibold text-foreground hover:text-primary"
                    >
                      {item.clientName}
                    </Link>
                    {item.contactName ? ` (${item.contactName})` : ""}
                    {item.queryCode && item.queryId ? (
                      <>
                        {" "}
                        · Query:{" "}
                        <Link
                          href={`/sales/queries/${item.queryId}`}
                          className="font-mono text-primary hover:underline"
                        >
                          {item.queryCode}
                        </Link>
                      </>
                    ) : null}
                    {" "}· Handled by {item.handledByName}
                  </span>
                  <span>
                    {formatDateTime(item.occurredAt)}
                    {item.nextFollowUpAt
                      ? ` · Next follow-up: ${formatDate(item.nextFollowUpAt)}`
                      : ""}
                  </span>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {pagination.totalPages > 1 ? (
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span>
            Page {pagination.page} of {pagination.totalPages} ({pagination.total} interactions)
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

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Log Sales Interaction</DialogTitle>
            <DialogDescription>
              Record client communication linked to a Client Query and Client Contact.
            </DialogDescription>
          </DialogHeader>
          {!metaLoaded ? (
            <div className="py-6 text-center text-xs text-muted-foreground">
              Loading client queries and contacts...
            </div>
          ) : queries.length === 0 ? (
            <div className="space-y-4 py-2 text-sm">
              <div className="rounded-md border bg-muted/30 p-3 text-xs text-muted-foreground">
                No Client Queries exist yet. Every sales interaction must belong to an active
                Client Query so discovery history and follow-ups remain traceable.
              </div>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>
                  Close
                </Button>
                <Button render={<Link href="/sales/queries" />}>Go to Client Queries</Button>
              </DialogFooter>
            </div>
          ) : (
            <form onSubmit={handleLogSubmit} className="space-y-3">
              {formError ? (
                <div className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                  {formError}
                </div>
              ) : null}
              <div className="space-y-1">
                <Label htmlFor="act-query">Client Query *</Label>
                <select
                  id="act-query"
                  required
                  value={effectiveQueryId}
                  onChange={(e) => {
                    setQueryId(e.target.value);
                    setContactId("");
                  }}
                  className={`w-full ${SELECT_CLS}`}
                >
                  {queries.map((q) => (
                    <option key={q.id} value={q.id}>
                      {q.queryCode} — {q.client.companyName}
                    </option>
                  ))}
                </select>
              </div>

              {availableContacts.length > 0 ? (
                <div className="space-y-1">
                  <Label htmlFor="act-contact">Client Contact *</Label>
                  <select
                    id="act-contact"
                    required
                    value={effectiveContactId}
                    onChange={(e) => setContactId(e.target.value)}
                    className={`w-full ${SELECT_CLS}`}
                  >
                    {availableContacts.map((ct) => (
                      <option key={ct.id} value={ct.id}>
                        {ct.name} ({ct.email})
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div className="space-y-2 rounded-md border border-amber-300 bg-amber-50/60 p-3">
                  <div className="text-xs font-medium text-amber-900">
                    {selectedQuery?.client.companyName} has no contact yet — add primary contact:
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <Input
                      required
                      placeholder="Contact Name *"
                      value={quickContactName}
                      onChange={(e) => setQuickContactName(e.target.value)}
                    />
                    <Input
                      required
                      type="email"
                      placeholder="Contact Email *"
                      value={quickContactEmail}
                      onChange={(e) => setQuickContactEmail(e.target.value)}
                    />
                  </div>
                </div>
              )}

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label htmlFor="act-channel">Channel</Label>
                  <select
                    id="act-channel"
                    value={channel}
                    onChange={(e) => setChannel(e.target.value as CommunicationChannel)}
                    className={`w-full ${SELECT_CLS}`}
                  >
                    {COMMUNICATION_CHANNELS.map((ch) => (
                      <option key={ch} value={ch}>
                        {ch}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="act-direction">Direction</Label>
                  <select
                    id="act-direction"
                    value={direction}
                    onChange={(e) => setDirection(e.target.value as CommunicationDirection)}
                    className={`w-full ${SELECT_CLS}`}
                  >
                    {COMMUNICATION_DIRECTIONS.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="space-y-1">
                <Label htmlFor="act-subject">Subject *</Label>
                <Input
                  id="act-subject"
                  required
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="Proposal walkthrough call"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="act-summary">Summary *</Label>
                <Textarea
                  id="act-summary"
                  required
                  rows={3}
                  value={summary}
                  onChange={(e) => setSummary(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="act-followup">Next Follow-Up Date</Label>
                <Input
                  id="act-followup"
                  type="date"
                  value={nextFollowUp}
                  onChange={(e) => setNextFollowUp(e.target.value)}
                />
              </div>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={submitting}>
                  {submitting ? "Saving..." : "Log Interaction"}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </PageContainer>
  );
}
