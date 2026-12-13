"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2Icon,
  ClockIcon,
  MessageSquareIcon,
  PlusIcon,
  RefreshCwIcon,
} from "lucide-react";
import { toast } from "sonner";
import { PageContainer } from "@/components/layout/page-container";
import { useAuthorization } from "@/components/providers/auth-session-provider";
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
import { Textarea } from "@/components/ui/textarea";
import type { CommunicationChannel, CommunicationDirection } from "@/generated/prisma/enums";
import { PERMISSION_CODES } from "@/modules/auth";
import {
  ALL_COMMUNICATION_CHANNELS,
  COMMUNICATION_CHANNEL_LABELS,
  type ClientCommunicationDto,
  type CommunicationMetadataDto,
} from "@/modules/communications";
import { formatDate, formatDateTime } from "@/lib/utils";

const SELECT_CLS =
  "h-9 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground shadow-xs outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30";

export function CommunicationsHubView() {
  const { hasAnyPermission } = useAuthorization();
  const canRecord = hasAnyPermission([
    PERMISSION_CODES.QUERIES_CREATE,
    PERMISSION_CODES.HANDOVERS_SUBMIT,
    PERMISSION_CODES.PROJECTS_ASSIGN_SALES_MEMBER,
    PERMISSION_CODES.SYSTEM_MANAGE,
  ]);

  const [items, setItems] = useState<ClientCommunicationDto[]>([]);
  const [loadedAtMs, setLoadedAtMs] = useState<number | null>(null);
  const [metadata, setMetadata] = useState<CommunicationMetadataDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  const [search, setSearch] = useState("");
  const [channelFilter, setChannelFilter] = useState<"ALL" | CommunicationChannel>("ALL");
  const [followUpState, setFollowUpState] = useState<"all" | "pending" | "overdue" | "completed">(
    "all",
  );

  // Record Manual Client Interaction modal
  const [createOpen, setCreateOpen] = useState(false);
  const [projectId, setProjectId] = useState("");
  const [clientContactId, setClientContactId] = useState("");
  const [channel, setChannel] = useState<CommunicationChannel>("EMAIL");
  const [direction, setDirection] = useState<CommunicationDirection>("OUTBOUND");
  const [subject, setSubject] = useState("");
  const [summary, setSummary] = useState("");
  const [outcome, setOutcome] = useState("");
  const [referenceUrl, setReferenceUrl] = useState("");
  const [nextFollowUpAt, setNextFollowUpAt] = useState("");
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
        const params = new URLSearchParams({
          page: "1",
          pageSize: "50",
          followUpState,
        });
        if (channelFilter !== "ALL") params.set("channel", channelFilter);
        if (search.trim()) params.set("search", search.trim());

        const [listRes, metaRes] = await Promise.all([
          fetch(`/api/communications/interactions?${params.toString()}`, { cache: "no-store" }),
          fetch("/api/communications/metadata", { cache: "no-store" }),
        ]);

        const listJson = (await listRes.json()) as {
          success: boolean;
          data?: { items: ClientCommunicationDto[] };
          error?: { message?: string };
        };
        const metaJson = (await metaRes.json()) as {
          success: boolean;
          data?: CommunicationMetadataDto;
        };

        if (cancelled) return;
        if (!listRes.ok || !listJson.success || !listJson.data) {
          setErrorMessage(listJson.error?.message ?? "Unable to load client communications.");
          return;
        }
        setItems(listJson.data.items);
        setLoadedAtMs(Date.now());
        setErrorMessage(null);

        if (metaJson.success && metaJson.data) {
          setMetadata(metaJson.data);
          const firstProj = metaJson.data.projects[0];
          setProjectId((prev) => prev || firstProj?.id || "");
          setClientContactId((prev) => prev || firstProj?.contacts[0]?.id || "");
        }
      } catch {
        if (!cancelled) {
          setErrorMessage("Network error while loading client communication history.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [search, channelFilter, followUpState, reloadNonce]);

  const selectedProject = metadata?.projects.find((p) => p.id === projectId) ?? null;

  function openCreateDialog() {
    setFormError(null);
    const firstProj = metadata?.projects[0];
    setProjectId(firstProj?.id ?? "");
    setClientContactId(firstProj?.contacts[0]?.id ?? "");
    setChannel("EMAIL");
    setDirection("OUTBOUND");
    setSubject("");
    setSummary("");
    setOutcome("");
    setReferenceUrl("");
    setNextFollowUpAt("");
    setCreateOpen(true);
  }

  async function handleCreateInteraction(e: React.FormEvent) {
    e.preventDefault();
    if (!projectId) {
      setFormError("Please select a project.");
      return;
    }
    setSubmitting(true);
    setFormError(null);
    try {
      const res = await fetch("/api/communications/interactions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId,
          clientContactId: clientContactId || null,
          channel,
          direction,
          subject: subject.trim(),
          summary: summary.trim(),
          outcome: outcome.trim() || null,
          referenceUrl: referenceUrl.trim() || null,
          nextFollowUpAt: nextFollowUpAt || null,
        }),
      });
      const json = (await res.json()) as {
        success: boolean;
        data?: ClientCommunicationDto;
        error?: { message?: string };
      };
      if (!res.ok || !json.success || !json.data) {
        setFormError(json.error?.message ?? "Failed to record client interaction.");
        return;
      }
      toast.success("Manual client interaction logged.");
      setCreateOpen(false);
      refresh();
    } catch {
      setFormError("Network error recording client interaction.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCompleteFollowUp(id: string) {
    try {
      const res = await fetch(`/api/communications/interactions/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ markFollowUpCompleted: true }),
      });
      if (!res.ok) {
        toast.error("Failed to update follow-up status.");
        return;
      }
      toast.success("Follow-up marked completed.");
      refresh();
    } catch {
      toast.error("Unable to update follow-up status.");
    }
  }

  function getFollowUpLabel(item: ClientCommunicationDto): string {
    if (item.followUpCompletedAt) return "Completed";
    if (!item.nextFollowUpAt) return "Logged";
    if (loadedAtMs === null) return "Pending";
    return Date.parse(item.nextFollowUpAt) < loadedAtMs ? "Overdue" : "Pending";
  }

  return (
    <PageContainer>
      <PageHeader
        title="Client Interactions & Communication"
        description="Manually recorded client conversations across channels, distinct from internal sales & engineering notes."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" onClick={refresh} disabled={loading}>
              <RefreshCwIcon className="mr-1.5 size-4" />
              Refresh
            </Button>
            <Button variant="outline" size="sm" render={<Link href="/communications/sales-updates" />}>
              Sales Updates
            </Button>
            <Button
              variant="outline"
              size="sm"
              render={<Link href="/communications/developer-updates" />}
            >
              Developer Updates
            </Button>
            <Button variant="outline" size="sm" render={<Link href="/handovers" />}>
              Shift Handovers
            </Button>
            {canRecord ? (
              <Button
                size="sm"
                onClick={openCreateDialog}
                disabled={!metadata || metadata.projects.length === 0}
              >
                <PlusIcon className="mr-1.5 size-4" />
                Record Client Interaction
              </Button>
            ) : null}
          </div>
        }
      />

      <FilterToolbar>
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder="Search subject, summary, client, contact..."
          className="sm:max-w-xs"
        />
        <select
          aria-label="Filter by channel"
          value={channelFilter}
          onChange={(e) => setChannelFilter(e.target.value as "ALL" | CommunicationChannel)}
          className="h-9 rounded-md border border-input bg-background px-3 text-xs text-foreground shadow-xs"
        >
          <option value="ALL">All Channels</option>
          {ALL_COMMUNICATION_CHANNELS.map((ch) => (
            <option key={ch} value={ch}>
              {COMMUNICATION_CHANNEL_LABELS[ch]}
            </option>
          ))}
        </select>
        <select
          aria-label="Filter by follow-up state"
          value={followUpState}
          onChange={(e) =>
            setFollowUpState(e.target.value as "all" | "pending" | "overdue" | "completed")
          }
          className="h-9 rounded-md border border-input bg-background px-3 text-xs text-foreground shadow-xs"
        >
          <option value="all">All Follow-up States</option>
          <option value="pending">Pending Follow-up</option>
          <option value="overdue">Overdue Follow-up</option>
          <option value="completed">Completed Follow-up</option>
        </select>
      </FilterToolbar>

      {loading ? (
        <LoadingSkeleton rows={4} />
      ) : errorMessage ? (
        <EmptyState title="Unable to load communications" description={errorMessage} />
      ) : items.length === 0 ? (
        <EmptyState
          title="No client interactions recorded"
          description="Manually logged emails, phone calls, meetings, and client follow-ups appear here."
        />
      ) : (
        <div className="space-y-3">
          {items.map((item) => {
            const followUpBadge = getFollowUpLabel(item);
            return (
              <Card key={item.id}>
                <CardContent className="space-y-2 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="outline" className="gap-1">
                        <MessageSquareIcon className="size-3" />
                        {COMMUNICATION_CHANNEL_LABELS[item.channel]}
                      </Badge>
                      <Badge variant="secondary" className="text-[10px]">
                        {item.direction === "INBOUND" ? "Inbound" : "Outbound"}
                      </Badge>
                      {item.isManuallyRecorded ? (
                        <Badge variant="outline" className="text-[10px]">
                          Manually Recorded
                        </Badge>
                      ) : null}
                      <StatusBadge status={followUpBadge} />
                      {item.projectId ? (
                        <Link
                          href={`/projects/${item.projectId}`}
                          className="font-mono text-xs font-semibold text-primary hover:underline"
                        >
                          {item.projectCode}
                        </Link>
                      ) : item.queryId ? (
                        <Link
                          href={`/sales/queries/${item.queryId}`}
                          className="font-mono text-xs font-semibold text-primary hover:underline"
                        >
                          {item.queryCode}
                        </Link>
                      ) : null}
                    </div>
                    <span className="text-xs text-muted-foreground">
                      {formatDateTime(item.occurredAt)}
                    </span>
                  </div>
                  <div className="text-sm font-semibold text-foreground">{item.subject}</div>
                  <p className="whitespace-pre-wrap text-xs text-muted-foreground">
                    {item.summary}
                  </p>
                  {item.outcome ? (
                    <div className="text-xs text-foreground">
                      <span className="font-medium">Outcome:</span> {item.outcome}
                    </div>
                  ) : null}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-muted-foreground">
                    <div className="flex flex-wrap gap-4">
                      <span>
                        Client: {item.clientName} ({item.contactName})
                      </span>
                      <span>Logged by: {item.handledByName}</span>
                      {item.nextFollowUpAt ? (
                        <span className="inline-flex items-center gap-1">
                          <ClockIcon className="size-3" />
                          Next follow-up: {formatDate(item.nextFollowUpAt)}
                        </span>
                      ) : null}
                    </div>
                    {canRecord && item.nextFollowUpAt && !item.followUpCompletedAt ? (
                      <Button
                        size="xs"
                        variant="outline"
                        onClick={() => void handleCompleteFollowUp(item.id)}
                      >
                        <CheckCircle2Icon className="mr-1 size-3" />
                        Complete Follow-up
                      </Button>
                    ) : null}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* RECORD MANUAL CLIENT INTERACTION MODAL */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Record Client Interaction (Manual Log)</DialogTitle>
            <DialogDescription>
              Records an external email, call, meeting, or chat conversation into PostgreSQL audit
              history. Does not send an outbound message automatically.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateInteraction} className="space-y-3">
            {formError ? (
              <div className="rounded border border-destructive/30 bg-destructive/10 p-2 text-xs text-destructive">
                {formError}
              </div>
            ) : null}
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="ci-project">Project *</Label>
                <select
                  id="ci-project"
                  required
                  value={projectId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setProjectId(nextId);
                    const nextProj = metadata?.projects.find((p) => p.id === nextId);
                    setClientContactId(nextProj?.contacts[0]?.id ?? "");
                  }}
                  className={SELECT_CLS}
                >
                  {(metadata?.projects ?? []).map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.projectCode} — {p.title}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="ci-contact">Client Contact</Label>
                <select
                  id="ci-contact"
                  value={clientContactId}
                  onChange={(e) => setClientContactId(e.target.value)}
                  className={SELECT_CLS}
                >
                  {(selectedProject?.contacts ?? []).length === 0 ? (
                    <option value="">No registered contacts</option>
                  ) : (
                    (selectedProject?.contacts ?? []).map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.email})
                      </option>
                    ))
                  )}
                </select>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="ci-channel">Channel *</Label>
                <select
                  id="ci-channel"
                  value={channel}
                  onChange={(e) => setChannel(e.target.value as CommunicationChannel)}
                  className={SELECT_CLS}
                >
                  {ALL_COMMUNICATION_CHANNELS.map((ch) => (
                    <option key={ch} value={ch}>
                      {COMMUNICATION_CHANNEL_LABELS[ch]}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="ci-direction">Direction *</Label>
                <select
                  id="ci-direction"
                  value={direction}
                  onChange={(e) => setDirection(e.target.value as CommunicationDirection)}
                  className={SELECT_CLS}
                >
                  <option value="OUTBOUND">Outbound (Agency → Client)</option>
                  <option value="INBOUND">Inbound (Client → Agency)</option>
                </select>
              </div>
            </div>

            <div className="space-y-1">
              <Label htmlFor="ci-subject">Subject *</Label>
              <Input
                id="ci-subject"
                required
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="e.g., Weekly staging progress call"
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="ci-summary">Communication Summary *</Label>
              <Textarea
                id="ci-summary"
                required
                rows={3}
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
                placeholder="Summarize client decisions, feedback, and promised next steps..."
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="ci-outcome">Outcome</Label>
                <Input
                  id="ci-outcome"
                  value={outcome}
                  onChange={(e) => setOutcome(e.target.value)}
                  placeholder="e.g., Client approved sprint review date"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="ci-followup">Next Follow-Up Date</Label>
                <Input
                  id="ci-followup"
                  type="date"
                  value={nextFollowUpAt}
                  onChange={(e) => setNextFollowUpAt(e.target.value)}
                />
              </div>
            </div>

            <div className="space-y-1">
              <Label htmlFor="ci-ref">Reference Link (Optional)</Label>
              <Input
                id="ci-ref"
                type="url"
                value={referenceUrl}
                onChange={(e) => setReferenceUrl(e.target.value)}
                placeholder="https://..."
              />
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? "Saving..." : "Log Interaction"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </PageContainer>
  );
}
