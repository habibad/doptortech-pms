"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import {
  ArrowLeftRightIcon,
  CheckCircle2Icon,
  InboxIcon,
  PlusIcon,
  RefreshCwIcon,
} from "lucide-react";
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
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import type { HandoverStatus } from "@/generated/prisma/enums";
import { useEffectiveCapabilities } from "@/hooks/use-effective-capabilities";
import {
  HANDOVER_STATUSES,
  HANDOVER_STATUS_LABELS,
  type HandoverDto,
  type HandoverMetadataDto,
} from "@/modules/handovers";
import { formatDate, formatDateTime } from "@/lib/utils";

const SELECT_CLS =
  "h-9 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground shadow-xs outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30";

type HandoverViewTab = "all" | "incoming" | "outgoing" | "history";

export function HandoversListView() {
  const router = useRouter();
  const capabilities = useEffectiveCapabilities();
  const canSubmit = capabilities.canSubmitHandover;

  const [viewTab, setViewTab] = useState<HandoverViewTab>("all");
  const [statusFilter, setStatusFilter] = useState<"ALL" | HandoverStatus>("ALL");
  const [search, setSearch] = useState("");
  const [items, setItems] = useState<HandoverDto[]>([]);
  const [metadata, setMetadata] = useState<HandoverMetadataDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  // Create Handover modal
  const [createOpen, setCreateOpen] = useState(false);
  const [projectId, setProjectId] = useState("");
  const [incomingEmployeeId, setIncomingEmployeeId] = useState("");
  const [relatedInteractionId, setRelatedInteractionId] = useState("");
  const [handoverTitle, setHandoverTitle] = useState("");
  const [lastCommunication, setLastCommunication] = useState("");
  const [conversationStatus, setConversationStatus] = useState("");
  const [latestRequirements, setLatestRequirements] = useState("");
  const [pendingActions, setPendingActions] = useState("");
  const [unresolvedIssues, setUnresolvedIssues] = useState("");
  const [importantNotes, setImportantNotes] = useState("");
  const [referenceLinks, setReferenceLinks] = useState("");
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
          view: viewTab,
          page: "1",
          pageSize: "50",
        });
        if (statusFilter !== "ALL") params.set("status", statusFilter);
        if (search.trim()) params.set("search", search.trim());

        const [listRes, metaRes] = await Promise.all([
          fetch(`/api/handovers?${params.toString()}`, { cache: "no-store" }),
          fetch("/api/handovers/metadata", { cache: "no-store" }),
        ]);

        const listJson = (await listRes.json()) as {
          success: boolean;
          data?: { items: HandoverDto[] };
          error?: { message?: string };
        };
        const metaJson = (await metaRes.json()) as {
          success: boolean;
          data?: HandoverMetadataDto;
        };

        if (cancelled) return;
        if (!listRes.ok || !listJson.success || !listJson.data) {
          setErrorMessage(listJson.error?.message ?? "Unable to load shift handovers.");
          return;
        }
        setItems(listJson.data.items);
        setErrorMessage(null);

        if (metaJson.success && metaJson.data) {
          setMetadata(metaJson.data);
          setProjectId((prev) => prev || metaJson.data!.projects[0]?.id || "");
          setIncomingEmployeeId(
            (prev) => prev || metaJson.data!.salesCandidates[0]?.employeeId || "",
          );
        }
      } catch {
        if (!cancelled) {
          setErrorMessage("Network error while loading shift handovers.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [viewTab, statusFilter, search, reloadNonce]);

  const selectedProject = metadata?.projects.find((p) => p.id === projectId) ?? null;

  function openCreateDialog() {
    setFormError(null);
    setProjectId(metadata?.projects[0]?.id ?? "");
    setIncomingEmployeeId(metadata?.salesCandidates[0]?.employeeId ?? "");
    setRelatedInteractionId("");
    setHandoverTitle("");
    setLastCommunication("");
    setConversationStatus("");
    setLatestRequirements("");
    setPendingActions("");
    setUnresolvedIssues("");
    setImportantNotes("");
    setReferenceLinks("");
    const tomorrow = new Date();
    tomorrow.setUTCDate(tomorrow.getUTCDate() + 2);
    setNextFollowUpAt(tomorrow.toISOString().slice(0, 10));
    setCreateOpen(true);
  }

  async function submitForm(submitImmediately: boolean) {
    if (!projectId || !incomingEmployeeId) {
      setFormError("Select both a project and a designated incoming Sales Member.");
      return;
    }

    setSubmitting(true);
    setFormError(null);
    try {
      const response = await fetch("/api/handovers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId,
          incomingEmployeeId,
          relatedInteractionId: relatedInteractionId || null,
          handoverTitle: handoverTitle.trim() || null,
          lastCommunication: lastCommunication.trim(),
          conversationStatus: conversationStatus.trim(),
          latestRequirements: latestRequirements.trim(),
          pendingActions: pendingActions.trim(),
          unresolvedIssues: unresolvedIssues.trim() || null,
          importantNotes: importantNotes.trim() || null,
          referenceLinks: referenceLinks.trim() || null,
          nextFollowUpAt: nextFollowUpAt || null,
          submitImmediately,
        }),
      });

      const json = (await response.json()) as {
        success: boolean;
        data?: HandoverDto;
        error?: { message?: string };
      };
      if (!response.ok || !json.success || !json.data) {
        setFormError(json.error?.message ?? "Failed to create shift handover.");
        return;
      }

      toast.success(
        submitImmediately
          ? `Handover ${json.data.handoverCode} submitted to ${json.data.incomingEmployee.name}.`
          : `Draft handover ${json.data.handoverCode} saved.`,
      );
      setCreateOpen(false);
      refresh();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Network error saving shift handover.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <PageContainer>
      <PageHeader
        title="Sales Shift Handovers"
        description="Structured sales handover continuity requiring mandatory context notes and explicit incoming Sales Member acknowledgement."
        badge={<Badge variant="secondary">{items.length} handovers</Badge>}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" onClick={refresh} disabled={loading}>
              <RefreshCwIcon className="mr-1.5 size-4" />
              Refresh
            </Button>
            {canSubmit ? (
              <Button
                size="sm"
                onClick={openCreateDialog}
                disabled={!metadata || metadata.projects.length === 0}
              >
                <PlusIcon className="mr-1.5 size-4" />
                Create Shift Handover
              </Button>
            ) : null}
          </div>
        }
      />

      <Tabs
        value={viewTab}
        onValueChange={(v) => setViewTab(v as HandoverViewTab)}
        className="space-y-4"
      >
        <TabsList className="flex h-auto flex-wrap justify-start">
          <TabsTrigger value="all">
            <ArrowLeftRightIcon className="mr-1.5 size-3.5" />
            All Accessible
          </TabsTrigger>
          <TabsTrigger value="incoming">
            <InboxIcon className="mr-1.5 size-3.5" />
            Incoming Inbox
          </TabsTrigger>
          <TabsTrigger value="outgoing">Outgoing</TabsTrigger>
          <TabsTrigger value="history">
            <CheckCircle2Icon className="mr-1.5 size-3.5" />
            Completed / History
          </TabsTrigger>
        </TabsList>
      </Tabs>

      <FilterToolbar>
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder="Search code, project, outgoing/incoming member..."
          className="sm:max-w-xs"
        />
        <select
          aria-label="Filter by handover status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as "ALL" | HandoverStatus)}
          className="h-9 rounded-md border border-input bg-background px-3 text-xs text-foreground shadow-xs"
        >
          <option value="ALL">All Statuses</option>
          {HANDOVER_STATUSES.map((s) => (
            <option key={s} value={s}>
              {HANDOVER_STATUS_LABELS[s]}
            </option>
          ))}
        </select>
      </FilterToolbar>

      {loading ? (
        <LoadingSkeleton rows={5} />
      ) : errorMessage ? (
        <EmptyState title="Unable to load handovers" description={errorMessage} />
      ) : items.length === 0 ? (
        <EmptyState
          title="No shift handovers found"
          description={
            viewTab === "incoming"
              ? "No shift handovers are assigned to your incoming inbox yet."
              : "Create a mandatory shift handover when transferring project sales responsibilities."
          }
        />
      ) : (
        <Card>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Handover</TableHead>
                    <TableHead>Project &amp; Client</TableHead>
                    <TableHead>Outgoing → Incoming</TableHead>
                    <TableHead>Pending Actions</TableHead>
                    <TableHead>Follow-Up</TableHead>
                    <TableHead>Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {items.map((h) => (
                    <TableRow
                      key={h.id}
                      className="cursor-pointer hover:bg-muted/40"
                      onClick={() => router.push(`/handovers/${h.id}`)}
                    >
                      <TableCell>
                        <Link
                          href={`/handovers/${h.id}`}
                          onClick={(e) => e.stopPropagation()}
                          className="font-mono text-xs font-semibold text-primary hover:underline"
                        >
                          {h.handoverCode}
                        </Link>
                        {h.handoverTitle ? (
                          <div className="line-clamp-1 text-xs font-medium text-foreground">
                            {h.handoverTitle}
                          </div>
                        ) : null}
                        <div className="text-[11px] text-muted-foreground">
                          {formatDateTime(h.handoverAt)}
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="font-mono text-xs font-medium">{h.projectCode}</div>
                        <div className="line-clamp-1 text-xs font-medium text-foreground">
                          {h.projectTitle}
                        </div>
                        <div className="text-[11px] text-muted-foreground">{h.clientName}</div>
                      </TableCell>
                      <TableCell className="text-xs">
                        <div>
                          <span className="text-muted-foreground">From:</span>{" "}
                          <span className="font-medium">{h.outgoingEmployee.name}</span>
                        </div>
                        <div>
                          <span className="text-muted-foreground">To:</span>{" "}
                          <span className="font-medium">{h.incomingEmployee.name}</span>
                        </div>
                      </TableCell>
                      <TableCell className="max-w-[260px]">
                        <p className="line-clamp-2 text-xs text-muted-foreground">
                          {h.pendingActions}
                        </p>
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {h.nextFollowUpAt ? formatDate(h.nextFollowUpAt) : "—"}
                      </TableCell>
                      <TableCell>
                        <StatusBadge status={HANDOVER_STATUS_LABELS[h.status]} />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>
      )}

      {/* CREATE HANDOVER MODAL */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Create Sales Shift Handover</DialogTitle>
            <DialogDescription>
              Mandatory handover summary fields must be completed before submitting for incoming
              Sales Member acknowledgement.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void submitForm(true);
            }}
            className="space-y-3"
          >
            {formError ? (
              <div className="rounded border border-destructive/30 bg-destructive/10 p-2 text-xs text-destructive">
                {formError}
              </div>
            ) : null}

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="hnd-project">Project *</Label>
                <select
                  id="hnd-project"
                  required
                  value={projectId}
                  onChange={(e) => {
                    setProjectId(e.target.value);
                    setRelatedInteractionId("");
                  }}
                  className={SELECT_CLS}
                >
                  {(metadata?.projects ?? []).map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.projectCode} — {p.title} ({p.clientName})
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="hnd-incoming">Incoming Sales Member *</Label>
                <select
                  id="hnd-incoming"
                  required
                  value={incomingEmployeeId}
                  onChange={(e) => setIncomingEmployeeId(e.target.value)}
                  className={SELECT_CLS}
                >
                  {(metadata?.salesCandidates ?? []).map((c) => (
                    <option key={c.employeeId} value={c.employeeId}>
                      {c.name} ({c.designation})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="hnd-title">Handover Summary Title</Label>
                <Input
                  id="hnd-title"
                  value={handoverTitle}
                  onChange={(e) => setHandoverTitle(e.target.value)}
                  placeholder="e.g., Weekend shift transition — UAT follow-up"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="hnd-followup">Promised Follow-Up Deadline *</Label>
                <Input
                  id="hnd-followup"
                  type="date"
                  value={nextFollowUpAt}
                  onChange={(e) => setNextFollowUpAt(e.target.value)}
                />
              </div>
            </div>

            {selectedProject && selectedProject.recentInteractions.length > 0 ? (
              <div className="space-y-1">
                <Label htmlFor="hnd-interaction">Reference Client Interaction (Optional)</Label>
                <select
                  id="hnd-interaction"
                  value={relatedInteractionId}
                  onChange={(e) => setRelatedInteractionId(e.target.value)}
                  className={SELECT_CLS}
                >
                  <option value="">None linked</option>
                  {selectedProject.recentInteractions.map((ci) => (
                    <option key={ci.id} value={ci.id}>
                      [{ci.channel}] {ci.subject} ({formatDate(ci.occurredAt)})
                    </option>
                  ))}
                </select>
              </div>
            ) : null}

            <div className="space-y-1">
              <Label htmlFor="hnd-last-comm">Mandatory Handover Note / Last Client Communication *</Label>
              <Textarea
                id="hnd-last-comm"
                rows={2}
                value={lastCommunication}
                onChange={(e) => setLastCommunication(e.target.value)}
                placeholder="Summarize the latest call/email/message and client tone..."
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="hnd-conv-status">Current Project &amp; Conversation Status *</Label>
              <Textarea
                id="hnd-conv-status"
                rows={2}
                value={conversationStatus}
                onChange={(e) => setConversationStatus(e.target.value)}
                placeholder="e.g., Client awaiting staging walkthrough on Monday..."
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="hnd-req">Latest Requirements &amp; Client Commitments *</Label>
              <Textarea
                id="hnd-req"
                rows={2}
                value={latestRequirements}
                onChange={(e) => setLatestRequirements(e.target.value)}
                placeholder="Document any updated client priorities or promised items..."
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="hnd-pending">Pending Client Responses &amp; Actions *</Label>
              <Textarea
                id="hnd-pending"
                rows={2}
                value={pendingActions}
                onChange={(e) => setPendingActions(e.target.value)}
                placeholder="Explicit checklist of immediate follow-ups for incoming Sales Member..."
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="hnd-issues">Unresolved Issues &amp; Risks (Optional)</Label>
              <Textarea
                id="hnd-issues"
                rows={2}
                value={unresolvedIssues}
                onChange={(e) => setUnresolvedIssues(e.target.value)}
                placeholder="Blockers, escalated feedback, or scope sensitivities..."
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="hnd-notes">Important Instructions (Optional)</Label>
                <Input
                  id="hnd-notes"
                  value={importantNotes}
                  onChange={(e) => setImportantNotes(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="hnd-refs">Communication Reference Links</Label>
                <Input
                  id="hnd-refs"
                  value={referenceLinks}
                  onChange={(e) => setReferenceLinks(e.target.value)}
                  placeholder="Slack thread / CRM link..."
                />
              </div>
            </div>

            <DialogFooter className="gap-2">
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
                Cancel
              </Button>
              <Button
                type="button"
                variant="secondary"
                disabled={submitting}
                onClick={() => void submitForm(false)}
              >
                Save as Draft
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? "Submitting..." : "Submit Handover"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </PageContainer>
  );
}
