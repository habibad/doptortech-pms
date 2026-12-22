"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import {
  ArrowLeftIcon,
  CheckCircle2Icon,
  Edit3Icon,
  FileTextIcon,
  HandshakeIcon,
  MessageSquarePlusIcon,
  UserCheckIcon,
} from "lucide-react";
import { toast } from "sonner";
import { PageContainer } from "@/components/layout/page-container";
import { EmptyState } from "@/components/shared/empty-state";
import { LoadingSkeleton } from "@/components/shared/loading-skeleton";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import type { CommunicationChannel, CommunicationDirection, ProposalStatus, QueryStatus } from "@/generated/prisma/enums";
import { useEffectiveCapabilities } from "@/hooks/use-effective-capabilities";
import {
  CLIENT_TYPE_LABELS,
  getAllowedNextQueryStatuses,
  isProfileTrackedLeadSource,
  PROPOSAL_STATUS_LABELS,
  QUERY_STATUS_LABELS,
  type QueryDetailDto,
  type QueryMetadataDto,
} from "@/modules/clients";
import { COMMUNICATION_CHANNELS, COMMUNICATION_DIRECTIONS } from "@/modules/sales";
import { formatCurrency, formatDate, formatDateTime } from "@/lib/utils";

const SELECT_CLS =
  "h-9 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground shadow-xs outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30";

const VALID_TABS = new Set([
  "overview",
  "client",
  "proposals",
  "negotiations",
  "activities",
  "assignments",
]);

export function QueryDetailView({
  queryId,
  initialTab,
}: {
  queryId: string;
  initialTab?: string;
}) {
  const router = useRouter();
  const capabilities = useEffectiveCapabilities();
  const canMutateSales = capabilities.canCreateQuery;
  const canAssignQuery = capabilities.canAssignSalesMember || capabilities.canManageSystem;

  const [query, setQuery] = useState<QueryDetailDto | null>(null);
  const [metadata, setMetadata] = useState<QueryMetadataDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [activeTab, setActiveTab] = useState(() =>
    initialTab && VALID_TABS.has(initialTab) ? initialTab : "overview",
  );

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Edit Query dialog
  const [editOpen, setEditOpen] = useState(false);
  const [editSubject, setEditSubject] = useState("");
  const [editRequirements, setEditRequirements] = useState("");
  const [editBudget, setEditBudget] = useState("0");
  const [editCurrency, setEditCurrency] = useState("USD");
  const [editSourceId, setEditSourceId] = useState("");
  const [editProfileName, setEditProfileName] = useState("");
  const [editContactId, setEditContactId] = useState("");
  const [editServiceIds, setEditServiceIds] = useState<string[]>([]);
  const [editFollowUp, setEditFollowUp] = useState("");

  // Tag Profile dialog (supports WON Fiverr/Upwork queries too)
  const [profileOpen, setProfileOpen] = useState(false);
  const [profileInput, setProfileInput] = useState("");

  // Status transition dialog
  const [statusOpen, setStatusOpen] = useState(false);
  const [nextStatus, setNextStatus] = useState<QueryStatus | "">("");
  const [statusReason, setStatusReason] = useState("");

  // Assign Sales Member dialog
  const [assignOpen, setAssignOpen] = useState(false);
  const [assigneeEmployeeId, setAssigneeEmployeeId] = useState("");
  const [assignNotes, setAssignNotes] = useState("");

  // Create Proposal dialog
  const [proposalOpen, setProposalOpen] = useState(false);
  const [prpScopeSummary, setPrpScopeSummary] = useState("");
  const [prpValidUntil, setPrpValidUntil] = useState("");
  const [prpNotes, setPrpNotes] = useState("");
  const [prpSendNow, setPrpSendNow] = useState(true);
  const [prpItems, setPrpItems] = useState<
    Array<{ serviceId: string; scopeDescription: string; amount: string }>
  >([]);

  // Record Negotiation dialog
  const [negOpen, setNegOpen] = useState(false);
  const [negProposalId, setNegProposalId] = useState("");
  const [negPreviousAmount, setNegPreviousAmount] = useState("");
  const [negRevisedAmount, setNegRevisedAmount] = useState("");
  const [negScopeNotes, setNegScopeNotes] = useState("");
  const [negSummary, setNegSummary] = useState("");
  const [negTerms, setNegTerms] = useState("");

  // Convert to Deal dialog
  const [dealOpen, setDealOpen] = useState(false);
  const [dealOutcome, setDealOutcome] = useState<"CONFIRMED" | "LOST">("CONFIRMED");
  const [dealProposalId, setDealProposalId] = useState("");
  const [dealBudget, setDealBudget] = useState("");
  const [dealNotes, setDealNotes] = useState("");
  const [dealLossReason, setDealLossReason] = useState("");

  // Log Interaction dialog
  const [actOpen, setActOpen] = useState(false);
  const [actChannel, setActChannel] = useState<CommunicationChannel>("ZOOM");
  const [actDirection, setActDirection] = useState<CommunicationDirection>("OUTBOUND");
  const [actContactId, setActContactId] = useState("");
  const [actSubject, setActSubject] = useState("");
  const [actSummary, setActSummary] = useState("");
  const [actNextFollowUp, setActNextFollowUp] = useState("");

  const refresh = useCallback(() => {
    setErrorMessage(null);
    setReloadNonce((n) => n + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/queries/metadata", { cache: "no-store" })
      .then((res) => res.json())
      .then((payload: { success: boolean; data?: QueryMetadataDto }) => {
        if (!cancelled && payload.success && payload.data) {
          setMetadata(payload.data);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [reloadNonce]);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const res = await fetch(`/api/queries/${queryId}`, { cache: "no-store" });
        const payload = (await res.json()) as {
          success: boolean;
          data?: QueryDetailDto;
          error?: { message?: string };
        };
        if (!res.ok || !payload.success || !payload.data) {
          throw new Error(payload.error?.message ?? "Client query not found.");
        }
        if (!cancelled) {
          setQuery(payload.data);
          setErrorMessage(null);
        }
      } catch (err) {
        if (!cancelled) {
          setErrorMessage(err instanceof Error ? err.message : "Failed to load query details.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [queryId, reloadNonce]);

  function openEditDialog() {
    if (!query) return;
    setFormError(null);
    setEditSubject(query.subject);
    setEditRequirements(query.requirements);
    setEditBudget(query.estimatedBudget);
    setEditCurrency(query.currency);
    setEditSourceId(query.leadSource.id);
    setEditProfileName(query.sourceProfileName ?? "");
    setEditContactId(query.clientContact?.id ?? "");
    setEditServiceIds(query.services.map((s) => s.id));
    setEditFollowUp(query.nextFollowUpAt ? query.nextFollowUpAt.slice(0, 10) : "");
    setEditOpen(true);
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    const selectedEditSource = metadata?.leadSources.find((s) => s.id === editSourceId);
    const editRequiresProfile = isProfileTrackedLeadSource(selectedEditSource?.name);
    if (editRequiresProfile && editProfileName.trim().length < 2) {
      setFormError(
        `Profile Name is required when Lead Source is ${selectedEditSource?.name ?? "Fiverr / Upwork"}.`,
      );
      return;
    }
    setSubmitting(true);
    setFormError(null);
    try {
      const res = await fetch(`/api/queries/${queryId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clientContactId: editContactId || null,
          leadSourceId: editSourceId,
          sourceProfileName: editRequiresProfile ? editProfileName.trim() : null,
          subject: editSubject,
          requirements: editRequirements,
          estimatedBudget: Number(editBudget) || 0,
          currency: editCurrency,
          serviceIds: editServiceIds,
          nextFollowUpAt: editFollowUp || null,
        }),
      });
      const payload = (await res.json()) as { success: boolean; error?: { message?: string } };
      if (!res.ok || !payload.success) {
        setFormError(payload.error?.message ?? "Failed to update query.");
        return;
      }
      toast.success("Query details updated.");
      setEditOpen(false);
      refresh();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Failed to update query.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSaveSourceProfile(e: React.FormEvent) {
    e.preventDefault();
    if (!query) return;
    setSubmitting(true);
    setFormError(null);
    try {
      const res = await fetch(`/api/queries/${queryId}/source-profile`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sourceProfileName: profileInput.trim() }),
      });
      const payload = (await res.json()) as { success: boolean; error?: { message?: string } };
      if (!res.ok || !payload.success) {
        setFormError(payload.error?.message ?? "Failed to update profile attribution.");
        return;
      }
      toast.success(`${query.leadSource.name} profile updated.`);
      setProfileOpen(false);
      refresh();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Failed to update profile attribution.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleTransitionStatus(e: React.FormEvent) {
    e.preventDefault();
    if (!nextStatus) return;
    setSubmitting(true);
    setFormError(null);
    try {
      const res = await fetch(`/api/queries/${queryId}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: nextStatus,
          reason: statusReason || null,
        }),
      });
      const payload = (await res.json()) as { success: boolean; error?: { message?: string } };
      if (!res.ok || !payload.success) {
        setFormError(payload.error?.message ?? "Invalid status transition.");
        return;
      }
      toast.success(`Query transitioned to ${QUERY_STATUS_LABELS[nextStatus]}.`);
      setStatusOpen(false);
      refresh();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Failed to transition status.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleAssignSales(e: React.FormEvent) {
    e.preventDefault();
    if (!assigneeEmployeeId) return;
    setSubmitting(true);
    setFormError(null);
    try {
      const res = await fetch(`/api/queries/${queryId}/assign`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          employeeId: assigneeEmployeeId,
          notes: assignNotes || null,
        }),
      });
      const payload = (await res.json()) as { success: boolean; error?: { message?: string } };
      if (!res.ok || !payload.success) {
        setFormError(payload.error?.message ?? "Failed to assign sales member.");
        return;
      }
      toast.success("Sales Member assigned and notified.");
      setAssignOpen(false);
      refresh();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Failed to assign sales member.");
    } finally {
      setSubmitting(false);
    }
  }

  function openCreateProposal() {
    if (!query) return;
    setFormError(null);
    setPrpScopeSummary(query.requirements.slice(0, 300));
    setPrpValidUntil("");
    setPrpNotes("");
    setPrpSendNow(true);
    const initialItems =
      query.services.length > 0
        ? query.services.map((s, idx) => ({
            serviceId: s.id,
            scopeDescription: `Delivery scope for ${s.name}`,
            amount: idx === 0 ? query.estimatedBudget : "0",
          }))
        : (metadata?.services ?? []).slice(0, 1).map((s) => ({
            serviceId: s.id,
            scopeDescription: "Project delivery scope",
            amount: query.estimatedBudget,
          }));
    setPrpItems(initialItems);
    setProposalOpen(true);
  }

  async function handleCreateProposal(e: React.FormEvent) {
    e.preventDefault();
    if (!query) return;
    setSubmitting(true);
    setFormError(null);
    try {
      const res = await fetch("/api/proposals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          queryId: query.id,
          scopeSummary: prpScopeSummary || null,
          currency: query.currency,
          validUntil: prpValidUntil || null,
          notes: prpNotes || null,
          sendImmediately: prpSendNow,
          items: prpItems.map((it) => ({
            serviceId: it.serviceId,
            scopeDescription: it.scopeDescription,
            amount: Number(it.amount) || 0,
          })),
        }),
      });
      const payload = (await res.json()) as { success: boolean; error?: { message?: string } };
      if (!res.ok || !payload.success) {
        setFormError(payload.error?.message ?? "Failed to create proposal.");
        return;
      }
      toast.success("Proposal version created.");
      setProposalOpen(false);
      refresh();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Failed to create proposal.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleProposalStatusUpdate(proposalId: string, next: ProposalStatus) {
    try {
      const res = await fetch(`/api/proposals/${proposalId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: next }),
      });
      const payload = (await res.json()) as { success: boolean; error?: { message?: string } };
      if (!res.ok || !payload.success) {
        toast.error(payload.error?.message ?? "Unable to update proposal status.");
        return;
      }
      toast.success(`Proposal marked ${PROPOSAL_STATUS_LABELS[next]}.`);
      refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update proposal.");
    }
  }

  async function handleRecordNegotiation(e: React.FormEvent) {
    e.preventDefault();
    if (!query) return;
    setSubmitting(true);
    setFormError(null);
    try {
      const res = await fetch(`/api/queries/${query.id}/negotiations`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          proposalId: negProposalId || null,
          previousAmount: negPreviousAmount ? Number(negPreviousAmount) : null,
          revisedAmount: negRevisedAmount ? Number(negRevisedAmount) : null,
          currency: query.currency,
          scopeNotes: negScopeNotes || null,
          discussionSummary: negSummary,
          agreedTerms: negTerms || null,
          advanceQueryToNegotiation: true,
        }),
      });
      const payload = (await res.json()) as { success: boolean; error?: { message?: string } };
      if (!res.ok || !payload.success) {
        setFormError(payload.error?.message ?? "Failed to record negotiation.");
        return;
      }
      toast.success("Negotiation record preserved.");
      setNegOpen(false);
      refresh();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Failed to record negotiation.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleConvertDeal(e: React.FormEvent) {
    e.preventDefault();
    if (!query) return;
    setSubmitting(true);
    setFormError(null);
    try {
      const res = await fetch("/api/deals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          queryId: query.id,
          outcome: dealOutcome,
          acceptedProposalId: dealProposalId || null,
          confirmedBudget:
            dealOutcome === "CONFIRMED" && dealBudget ? Number(dealBudget) : undefined,
          currency: query.currency,
          notes: dealNotes || null,
          lossReason: dealOutcome === "LOST" ? dealLossReason : null,
        }),
      });
      const payload = (await res.json()) as {
        success: boolean;
        data?: { id: string; dealCode: string };
        error?: { message?: string };
      };
      if (!res.ok || !payload.success || !payload.data) {
        setFormError(payload.error?.message ?? "Failed to convert query to deal.");
        return;
      }
      toast.success(`Deal ${payload.data.dealCode} recorded (${dealOutcome}).`);
      setDealOpen(false);
      router.push(`/sales/deals/${payload.data.id}`);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Failed to create deal.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleLogActivity(e: React.FormEvent) {
    e.preventDefault();
    if (!query) return;
    setSubmitting(true);
    setFormError(null);
    try {
      const res = await fetch("/api/sales/activities", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          queryId: query.id,
          clientContactId: actContactId || null,
          channel: actChannel,
          direction: actDirection,
          subject: actSubject,
          summary: actSummary,
          nextFollowUpAt: actNextFollowUp || null,
        }),
      });
      const payload = (await res.json()) as { success: boolean; error?: { message?: string } };
      if (!res.ok || !payload.success) {
        setFormError(payload.error?.message ?? "Failed to log interaction.");
        return;
      }
      toast.success("Sales interaction logged.");
      setActOpen(false);
      refresh();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Failed to log interaction.");
    } finally {
      setSubmitting(false);
    }
  }

  if (loading && !query) {
    return (
      <PageContainer>
        <LoadingSkeleton rows={6} />
      </PageContainer>
    );
  }

  if (errorMessage || !query) {
    return (
      <PageContainer>
        <EmptyState
          title="Client query not found"
          description={errorMessage ?? "The requested query record does not exist."}
          action={
            <Button variant="outline" render={<Link href="/sales/queries" />}>
              Back to Client Queries
            </Button>
          }
        />
      </PageContainer>
    );
  }

  const allowedTransitions = getAllowedNextQueryStatuses(query.status, {
    allowReopenFromLost: canAssignQuery,
  });
  const eligibleProposalsForDeal = query.proposals.filter((p) => p.status !== "DECLINED");
  const isTerminal = query.status === "WON" || query.status === "LOST";
  const canDraftCommercials =
    canMutateSales && !query.deal && query.status !== "LOST" && query.status !== "UNQUALIFIED";

  return (
    <PageContainer>
      <div className="mb-2">
        <Link
          href="/sales/queries"
          className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeftIcon className="size-3.5" />
          Back to Client Queries
        </Link>
      </div>

      <PageHeader
        title={`${query.queryCode} — ${query.subject}`}
        description={`Client: ${query.client.companyName} · Lead Source: ${query.leadSource.name}${query.sourceProfileName ? ` (${query.sourceProfileName})` : ""}`}
        badge={<StatusBadge status={QUERY_STATUS_LABELS[query.status]} />}
        actions={
          <div className="flex flex-wrap gap-2">
            {canMutateSales && !isTerminal ? (
              <Button variant="outline" size="sm" onClick={openEditDialog}>
                <Edit3Icon className="mr-1.5 size-3.5" />
                Edit Query
              </Button>
            ) : null}
            {canAssignQuery && !isTerminal ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setFormError(null);
                  setAssignNotes("");
                  setAssigneeEmployeeId(
                    metadata?.salesEmployees.find(
                      (s) => s.employeeId !== query.activeAssignment?.employeeId,
                    )?.employeeId ??
                      metadata?.salesEmployees[0]?.employeeId ??
                      "",
                  );
                  setAssignOpen(true);
                }}
              >
                <UserCheckIcon className="mr-1.5 size-3.5" />
                Assign Sales Member
              </Button>
            ) : null}
            {canMutateSales && allowedTransitions.length > 0 ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setFormError(null);
                  setNextStatus(allowedTransitions[0]!);
                  setStatusReason("");
                  setStatusOpen(true);
                }}
              >
                Update Status
              </Button>
            ) : null}
            {query.deal ? (
              <Button size="sm" render={<Link href={`/sales/deals/${query.deal.id}`} />}>
                View Deal ({query.deal.dealCode})
              </Button>
            ) : canMutateSales &&
              query.status !== "LOST" &&
              query.status !== "UNQUALIFIED" ? (
              <Button
                size="sm"
                onClick={() => {
                  setFormError(null);
                  setDealOutcome("CONFIRMED");
                  const defaultProp = eligibleProposalsForDeal[0];
                  setDealProposalId(defaultProp?.id ?? "");
                  setDealBudget(defaultProp?.totalAmount ?? query.estimatedBudget);
                  setDealNotes("");
                  setDealLossReason("");
                  setDealOpen(true);
                }}
              >
                <CheckCircle2Icon className="mr-1.5 size-3.5" />
                Convert to Deal
              </Button>
            ) : null}
          </div>
        }
      />

      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
        <TabsList className="flex h-auto flex-wrap justify-start">
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="client">Client & Contacts</TabsTrigger>
          <TabsTrigger value="proposals">Proposals ({query.proposals.length})</TabsTrigger>
          <TabsTrigger value="negotiations">Negotiations ({query.negotiations.length})</TabsTrigger>
          <TabsTrigger value="activities">
            Activities & Interactions ({query.activities.length + query.clientInteractions.length})
          </TabsTrigger>
          <TabsTrigger value="assignments">
            Assignment History ({query.assignmentHistory.length})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="overview">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <Card className="md:col-span-2">
              <CardHeader>
                <CardTitle className="text-base">Query Summary & Requirements</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4 text-sm">
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
                  <div>
                    <div className="text-xs text-muted-foreground">Estimated Budget</div>
                    <div className="font-semibold">
                      {formatCurrency(Number(query.estimatedBudget), query.currency)}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-muted-foreground">Assigned Sales Member</div>
                    <div className="font-medium">
                      {query.activeAssignment?.name ?? "Unassigned"}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-muted-foreground">Received Date</div>
                    <div className="font-medium">{formatDate(query.receivedAt)}</div>
                  </div>
                  <div>
                    <div className="text-xs text-muted-foreground">Qualification Date</div>
                    <div className="font-medium">
                      {query.qualifiedAt ? formatDate(query.qualifiedAt) : "Not yet qualified"}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-muted-foreground">Next Follow-up</div>
                    <div className="font-medium">
                      {query.nextFollowUpAt ? formatDate(query.nextFollowUpAt) : "Not scheduled"}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-muted-foreground">Primary Contact</div>
                    <div className="font-medium">{query.clientContact?.name ?? "—"}</div>
                  </div>
                  {isProfileTrackedLeadSource(query.leadSource.name) ? (
                    <div>
                      <div className="text-xs text-muted-foreground">
                        {query.leadSource.name} Profile
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={
                            query.sourceProfileName
                              ? "font-medium text-primary"
                              : "text-muted-foreground"
                          }
                        >
                          {query.sourceProfileName ?? "Unspecified"}
                        </span>
                        {canMutateSales ? (
                          <button
                            type="button"
                            className="text-[11px] font-medium text-primary hover:underline"
                            onClick={() => {
                              setFormError(null);
                              setProfileInput(query.sourceProfileName ?? "");
                              setProfileOpen(true);
                            }}
                          >
                            {query.sourceProfileName ? "Change" : "Set Profile"}
                          </button>
                        ) : null}
                      </div>
                    </div>
                  ) : null}
                </div>
                <div className="border-t pt-3">
                  <div className="mb-1 text-xs font-medium text-muted-foreground">
                    Requested Services
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {query.services.map((s) => (
                      <Badge key={s.id} variant="secondary">
                        {s.name}
                      </Badge>
                    ))}
                  </div>
                </div>
                <div className="border-t pt-3">
                  <div className="mb-1 text-xs font-medium text-muted-foreground">
                    Captured Requirements
                  </div>
                  <p className="whitespace-pre-wrap leading-relaxed text-foreground">
                    {query.requirements}
                  </p>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">Pipeline Metrics</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Query Status</span>
                  <StatusBadge status={QUERY_STATUS_LABELS[query.status]} />
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Proposal Versions</span>
                  <span className="font-semibold">{query.proposals.length}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Negotiation Rounds</span>
                  <span className="font-semibold">{query.negotiations.length}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Deal Conversion</span>
                  {query.deal ? (
                    <Link
                      href={`/sales/deals/${query.deal.id}`}
                      className="font-mono font-semibold text-primary hover:underline"
                    >
                      {query.deal.dealCode}
                    </Link>
                  ) : (
                    <Badge variant="outline">Pending</Badge>
                  )}
                </div>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="client">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle className="text-base">{query.client.companyName}</CardTitle>
              <Button size="sm" variant="outline" render={<Link href={`/clients/${query.client.id}`} />}>
                Open Client Account
              </Button>
            </CardHeader>
            <CardContent className="space-y-4 text-sm">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <div className="text-xs text-muted-foreground">Client Type</div>
                  <div className="font-medium">{CLIENT_TYPE_LABELS[query.client.clientType]}</div>
                </div>
                <div>
                  <div className="text-xs text-muted-foreground">Industry</div>
                  <div className="font-medium">{query.client.industry ?? "General"}</div>
                </div>
                <div>
                  <div className="text-xs text-muted-foreground">Country</div>
                  <div className="font-medium">{query.client.country}</div>
                </div>
              </div>
              <div className="border-t pt-3">
                <div className="mb-2 text-xs font-medium text-muted-foreground">
                  Registered Client Contacts
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  {query.clientContacts.map((c) => (
                    <div key={c.id} className="rounded-md border p-2.5 text-xs">
                      <div className="font-medium">
                        {c.name} {c.isPrimary ? "(Primary)" : ""}
                      </div>
                      <div className="text-muted-foreground">{c.email}</div>
                      {c.designation ? (
                        <div className="text-muted-foreground">{c.designation}</div>
                      ) : null}
                    </div>
                  ))}
                </div>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="proposals">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle className="text-base">Proposal Versions</CardTitle>
              {canDraftCommercials ? (
                <Button size="sm" onClick={openCreateProposal}>
                  <FileTextIcon className="mr-1.5 size-3.5" />
                  Create Proposal v{(query.proposals[0]?.versionNumber ?? 0) + 1}
                </Button>
              ) : null}
            </CardHeader>
            <CardContent className="space-y-3">
              {query.proposals.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No proposals drafted for this query yet.
                </p>
              ) : (
                query.proposals.map((p) => (
                  <div key={p.id} className="space-y-2 rounded-md border p-4 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-primary">
                          {p.proposalCode}
                        </span>
                        <Badge variant="outline">v{p.versionNumber}</Badge>
                        <StatusBadge status={PROPOSAL_STATUS_LABELS[p.status]} />
                      </div>
                      <div className="font-semibold tabular-nums">
                        {formatCurrency(Number(p.totalAmount), p.currency)}
                      </div>
                    </div>
                    {p.scopeSummary ? (
                      <p className="text-xs text-muted-foreground">{p.scopeSummary}</p>
                    ) : null}
                    <div className="space-y-1 rounded bg-muted/30 p-2 text-xs">
                      {p.items.map((it) => (
                        <div key={it.id} className="flex justify-between gap-2">
                          <span>
                            <strong>{it.serviceName}:</strong> {it.scopeDescription}
                          </span>
                          <span className="shrink-0 font-medium tabular-nums">
                            {formatCurrency(Number(it.amount), p.currency)}
                          </span>
                        </div>
                      ))}
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
                      <span>
                        Created by {p.createdByName} · {formatDate(p.createdAt)}
                        {p.validUntil ? ` · Valid until ${formatDate(p.validUntil)}` : ""}
                      </span>
                      {canMutateSales && !query.deal ? (
                        <div className="flex gap-1.5">
                          {p.status === "DRAFT" ? (
                            <Button
                              size="xs"
                              onClick={() => void handleProposalStatusUpdate(p.id, "SENT")}
                            >
                              Mark Sent
                            </Button>
                          ) : null}
                          {p.status === "SENT" ? (
                            <Button
                              size="xs"
                              variant="outline"
                              onClick={() => void handleProposalStatusUpdate(p.id, "UNDER_REVIEW")}
                            >
                              Under Review
                            </Button>
                          ) : null}
                          {p.status === "SENT" || p.status === "UNDER_REVIEW" ? (
                            <>
                              <Button
                                size="xs"
                                onClick={() => void handleProposalStatusUpdate(p.id, "ACCEPTED")}
                              >
                                Accept
                              </Button>
                              <Button
                                size="xs"
                                variant="destructive"
                                onClick={() => void handleProposalStatusUpdate(p.id, "DECLINED")}
                              >
                                Decline
                              </Button>
                            </>
                          ) : null}
                        </div>
                      ) : null}
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="negotiations">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle className="text-base">Pricing & Scope Negotiation History</CardTitle>
              {canDraftCommercials ? (
                <Button
                  size="sm"
                  onClick={() => {
                    setFormError(null);
                    setNegProposalId(query.proposals[0]?.id ?? "");
                    setNegPreviousAmount(
                      query.proposals[0]?.totalAmount ?? query.estimatedBudget,
                    );
                    setNegRevisedAmount("");
                    setNegScopeNotes("");
                    setNegSummary("");
                    setNegTerms("");
                    setNegOpen(true);
                  }}
                >
                  <HandshakeIcon className="mr-1.5 size-3.5" />
                  Record Negotiation
                </Button>
              ) : null}
            </CardHeader>
            <CardContent className="space-y-3">
              {query.negotiations.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No negotiation notes recorded yet. Previous proposals remain immutable for audit
                  purposes.
                </p>
              ) : (
                query.negotiations.map((neg) => (
                  <div key={neg.id} className="space-y-1.5 rounded-md border p-3 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs font-medium">
                        {neg.proposalCode ? (
                          <Badge variant="outline">
                            {neg.proposalCode} (v{neg.proposalVersion})
                          </Badge>
                        ) : null}
                        <span>Recorded by {neg.recordedByName}</span>
                      </div>
                      <span className="text-xs text-muted-foreground">
                        {formatDateTime(neg.negotiatedAt)}
                      </span>
                    </div>
                    {neg.previousAmount || neg.revisedAmount ? (
                      <div className="text-xs font-medium">
                        Pricing Revision:{" "}
                        {neg.previousAmount
                          ? formatCurrency(Number(neg.previousAmount), neg.currency)
                          : "—"}{" "}
                        →{" "}
                        {neg.revisedAmount
                          ? formatCurrency(Number(neg.revisedAmount), neg.currency)
                          : "—"}
                      </div>
                    ) : null}
                    <p className="text-xs text-foreground">{neg.discussionSummary}</p>
                    {neg.scopeNotes ? (
                      <p className="text-xs text-muted-foreground">
                        <strong>Scope Notes:</strong> {neg.scopeNotes}
                      </p>
                    ) : null}
                    {neg.agreedTerms ? (
                      <p className="text-xs text-emerald-700">
                        <strong>Agreed Terms:</strong> {neg.agreedTerms}
                      </p>
                    ) : null}
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="activities">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle className="text-base">Sales Activity & Interaction Log</CardTitle>
              {canMutateSales ? (
                <Button
                  size="sm"
                  onClick={() => {
                    setFormError(null);
                    setActContactId(query.clientContact?.id ?? "");
                    setActSubject("");
                    setActSummary("");
                    setActNextFollowUp("");
                    setActOpen(true);
                  }}
                >
                  <MessageSquarePlusIcon className="mr-1.5 size-3.5" />
                  Log Client Interaction
                </Button>
              ) : null}
            </CardHeader>
            <CardContent className="space-y-3">
              {query.clientInteractions.map((ci) => (
                <div key={ci.id} className="rounded-md border border-blue-200/70 bg-blue-50/30 p-3 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium">{ci.subject}</span>
                    <Badge variant="outline" className="text-[11px]">
                      {ci.channel} ({ci.direction})
                    </Badge>
                  </div>
                  <p className="mt-1 text-xs text-foreground">{ci.summary}</p>
                  <div className="mt-1.5 text-[11px] text-muted-foreground">
                    Handled by {ci.handledByName}
                    {ci.contactName ? ` with ${ci.contactName}` : ""} ·{" "}
                    {formatDateTime(ci.occurredAt)}
                  </div>
                </div>
              ))}

              {query.activities.map((act) => (
                <div key={act.id} className="rounded-md border p-3 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Badge variant="secondary" className="font-mono text-[10px]">
                      {act.activityType}
                    </Badge>
                    <span className="text-xs text-muted-foreground">
                      {formatDateTime(act.activityAt)}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-foreground">{act.description}</p>
                  <div className="mt-1 text-[11px] text-muted-foreground">
                    By {act.employeeName} ({act.employeeDesignation})
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="assignments">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Sales Assignment History</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {query.assignmentHistory.length === 0 ? (
                <p className="text-sm text-muted-foreground">No Sales Member assigned yet.</p>
              ) : (
                query.assignmentHistory.map((asg) => (
                  <div
                    key={asg.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3 text-sm"
                  >
                    <div>
                      <div className="font-medium">{asg.employeeName}</div>
                      <div className="text-xs text-muted-foreground">
                        {asg.employeeDesignation} · Assigned by {asg.assignedByName} on{" "}
                        {formatDateTime(asg.assignedAt)}
                      </div>
                      {asg.endedAt ? (
                        <div className="text-[11px] text-muted-foreground">
                          Ended: {formatDateTime(asg.endedAt)}
                        </div>
                      ) : null}
                    </div>
                    <Badge
                      variant={asg.assignmentStatus === "ACTIVE" ? "default" : "outline"}
                    >
                      {asg.assignmentStatus}
                    </Badge>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Edit Query Dialog */}
      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Edit Query Details</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSaveEdit} className="space-y-3">
            {formError ? (
              <div className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                {formError}
              </div>
            ) : null}
            <div className="space-y-1">
              <Label>Subject *</Label>
              <Input required value={editSubject} onChange={(e) => setEditSubject(e.target.value)} />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label>Lead Source *</Label>
                <select
                  value={editSourceId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setEditSourceId(nextId);
                    const nextSrc = metadata?.leadSources.find((s) => s.id === nextId);
                    if (!isProfileTrackedLeadSource(nextSrc?.name)) {
                      setEditProfileName("");
                    }
                  }}
                  className={SELECT_CLS}
                >
                  {(metadata?.leadSources ?? []).map((src) => (
                    <option key={src.id} value={src.id}>
                      {src.name}
                    </option>
                  ))}
                </select>
              </div>
              {(() => {
                const srcObj = metadata?.leadSources.find((s) => s.id === editSourceId);
                if (!isProfileTrackedLeadSource(srcObj?.name)) return null;
                const suggestions = (metadata?.sourceProfiles ?? []).filter(
                  (p) => p.leadSourceId === editSourceId,
                );
                return (
                  <div className="space-y-1 sm:col-span-2">
                    <Label>{srcObj?.name} Profile Name *</Label>
                    <Input
                      required
                      list="edit-query-profile-suggestions"
                      value={editProfileName}
                      onChange={(e) => setEditProfileName(e.target.value)}
                      placeholder={`e.g., DoptorTech ${srcObj?.name ?? ""} Profile`}
                    />
                    {suggestions.length > 0 ? (
                      <datalist id="edit-query-profile-suggestions">
                        {suggestions.map((sp) => (
                          <option key={sp.profileName} value={sp.profileName} />
                        ))}
                      </datalist>
                    ) : null}
                  </div>
                );
              })()}
              <div className="space-y-1">
                <Label>Contact</Label>
                <select
                  value={editContactId}
                  onChange={(e) => setEditContactId(e.target.value)}
                  className={SELECT_CLS}
                >
                  <option value="">None</option>
                  {query.clientContacts.map((ct) => (
                    <option key={ct.id} value={ct.id}>
                      {ct.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <Label>Estimated Budget</Label>
                <Input
                  type="number"
                  min={0}
                  step="0.01"
                  value={editBudget}
                  onChange={(e) => setEditBudget(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label>Currency</Label>
                <Input
                  maxLength={3}
                  value={editCurrency}
                  onChange={(e) => setEditCurrency(e.target.value.toUpperCase())}
                />
              </div>
              <div className="space-y-1 sm:col-span-2">
                <Label>Next Follow-Up</Label>
                <Input
                  type="date"
                  value={editFollowUp}
                  onChange={(e) => setEditFollowUp(e.target.value)}
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label>Requested Services</Label>
              <div className="grid gap-2 rounded-md border p-2.5 sm:grid-cols-2">
                {(metadata?.services ?? []).map((srv) => (
                  <label key={srv.id} className="flex items-center gap-2 text-xs">
                    <Checkbox
                      checked={editServiceIds.includes(srv.id)}
                      onCheckedChange={() =>
                        setEditServiceIds((prev) =>
                          prev.includes(srv.id)
                            ? prev.length > 1
                              ? prev.filter((id) => id !== srv.id)
                              : prev
                            : [...prev, srv.id],
                        )
                      }
                    />
                    <span>{srv.name}</span>
                  </label>
                ))}
              </div>
            </div>
            <div className="space-y-1">
              <Label>Requirements *</Label>
              <Textarea
                required
                rows={3}
                value={editRequirements}
                onChange={(e) => setEditRequirements(e.target.value)}
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setEditOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? "Saving..." : "Save Changes"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Transition Status Dialog */}
      <Dialog open={statusOpen} onOpenChange={setStatusOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Update Query Lifecycle Status</DialogTitle>
            <DialogDescription>
              Only server-validated lifecycle transitions from{" "}
              <strong>{QUERY_STATUS_LABELS[query.status]}</strong> are permitted.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleTransitionStatus} className="space-y-3">
            {formError ? (
              <div className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                {formError}
              </div>
            ) : null}
            <div className="space-y-1">
              <Label>Next Status *</Label>
              <select
                value={nextStatus}
                onChange={(e) => setNextStatus(e.target.value as QueryStatus)}
                className={SELECT_CLS}
              >
                {allowedTransitions.map((st) => (
                  <option key={st} value={st}>
                    {QUERY_STATUS_LABELS[st]}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <Label>Transition Note (Optional)</Label>
              <Input
                value={statusReason}
                onChange={(e) => setStatusReason(e.target.value)}
                placeholder="Reason or context for audit trail"
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setStatusOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? "Updating..." : "Confirm Transition"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Assign Sales Member Dialog */}
      <Dialog open={assignOpen} onOpenChange={setAssignOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Assign Sales Member</DialogTitle>
            <DialogDescription>
              Select an active sales-eligible employee. Prior assignments remain recorded in history.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleAssignSales} className="space-y-3">
            {formError ? (
              <div className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                {formError}
              </div>
            ) : null}
            <div className="space-y-1">
              <Label>Sales Assignee *</Label>
              <select
                required
                value={assigneeEmployeeId}
                onChange={(e) => setAssigneeEmployeeId(e.target.value)}
                className={SELECT_CLS}
              >
                {(metadata?.salesEmployees ?? []).map((emp) => (
                  <option key={emp.employeeId} value={emp.employeeId}>
                    {emp.name} ({emp.designation})
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <Label>Assignment Note (Optional)</Label>
              <Input
                value={assignNotes}
                onChange={(e) => setAssignNotes(e.target.value)}
                placeholder="Handover context or focus instructions"
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setAssignOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? "Assigning..." : "Assign Sales Member"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Create Proposal Dialog */}
      <Dialog open={proposalOpen} onOpenChange={setProposalOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Create Proposal Version</DialogTitle>
            <DialogDescription>
              Each proposal version preserves full pricing & scope history for {query.queryCode}.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateProposal} className="space-y-3">
            {formError ? (
              <div className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                {formError}
              </div>
            ) : null}
            <div className="space-y-1">
              <Label>Scope Summary</Label>
              <Textarea
                rows={2}
                value={prpScopeSummary}
                onChange={(e) => setPrpScopeSummary(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label>Service Line Items *</Label>
                {metadata?.services.length ? (
                  <Button
                    type="button"
                    size="xs"
                    variant="outline"
                    onClick={() =>
                      setPrpItems((prev) => [
                        ...prev,
                        {
                          serviceId: metadata.services[0]!.id,
                          scopeDescription: "Additional scope item",
                          amount: "0",
                        },
                      ])
                    }
                  >
                    + Add Line Item
                  </Button>
                ) : null}
              </div>
              {prpItems.map((item, idx) => (
                <div key={idx} className="grid gap-2 rounded border p-2 sm:grid-cols-6">
                  <select
                    value={item.serviceId}
                    onChange={(e) => {
                      const next = [...prpItems];
                      next[idx] = { ...item, serviceId: e.target.value };
                      setPrpItems(next);
                    }}
                    className={`sm:col-span-2 ${SELECT_CLS}`}
                  >
                    {(metadata?.services ?? []).map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                  <Input
                    required
                    placeholder="Scope description"
                    value={item.scopeDescription}
                    onChange={(e) => {
                      const next = [...prpItems];
                      next[idx] = { ...item, scopeDescription: e.target.value };
                      setPrpItems(next);
                    }}
                    className="sm:col-span-3"
                  />
                  <Input
                    type="number"
                    min={0}
                    step="0.01"
                    required
                    value={item.amount}
                    onChange={(e) => {
                      const next = [...prpItems];
                      next[idx] = { ...item, amount: e.target.value };
                      setPrpItems(next);
                    }}
                  />
                </div>
              ))}
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label>Valid Until (Optional)</Label>
                <Input
                  type="date"
                  value={prpValidUntil}
                  onChange={(e) => setPrpValidUntil(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label>Internal Notes (Optional)</Label>
                <Input value={prpNotes} onChange={(e) => setPrpNotes(e.target.value)} />
              </div>
            </div>
            <label className="flex items-center gap-2 text-xs font-medium">
              <Checkbox
                checked={prpSendNow}
                onCheckedChange={(v) => setPrpSendNow(Boolean(v))}
              />
              <span>Send proposal immediately (marks proposal SENT & advances query)</span>
            </label>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setProposalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? "Creating..." : "Create Proposal"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Record Negotiation Dialog */}
      <Dialog open={negOpen} onOpenChange={setNegOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Record Pricing & Scope Negotiation</DialogTitle>
            <DialogDescription>
              Log revised figures and client agreement notes without overwriting prior proposal
              versions.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleRecordNegotiation} className="space-y-3">
            {formError ? (
              <div className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                {formError}
              </div>
            ) : null}
            <div className="space-y-1">
              <Label>Referenced Proposal (Optional)</Label>
              <select
                value={negProposalId}
                onChange={(e) => setNegProposalId(e.target.value)}
                className={SELECT_CLS}
              >
                <option value="">General query negotiation</option>
                {query.proposals.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.proposalCode} (v{p.versionNumber}) — {p.totalAmount} {p.currency}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label>Previous Amount ({query.currency})</Label>
                <Input
                  type="number"
                  min={0}
                  step="0.01"
                  value={negPreviousAmount}
                  onChange={(e) => setNegPreviousAmount(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label>Revised / Counter Amount ({query.currency})</Label>
                <Input
                  type="number"
                  min={0}
                  step="0.01"
                  value={negRevisedAmount}
                  onChange={(e) => setNegRevisedAmount(e.target.value)}
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label>Discussion Summary *</Label>
              <Textarea
                required
                rows={2}
                value={negSummary}
                onChange={(e) => setNegSummary(e.target.value)}
                placeholder="Client requested milestone split and revised total..."
              />
            </div>
            <div className="space-y-1">
              <Label>Scope Adjustment Notes</Label>
              <Textarea
                rows={2}
                value={negScopeNotes}
                onChange={(e) => setNegScopeNotes(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label>Agreed Commercial Terms</Label>
              <Input
                value={negTerms}
                onChange={(e) => setNegTerms(e.target.value)}
                placeholder="e.g., 40% kickoff, 60% staging approval"
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setNegOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? "Saving..." : "Record Negotiation"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Convert to Deal Dialog */}
      <Dialog open={dealOpen} onOpenChange={setDealOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Record Deal Conversion</DialogTitle>
            <DialogDescription>
              Convert {query.queryCode} into a WON (Confirmed) or LOST deal. Confirmed deals can be
              launched as Projects in Stage B.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleConvertDeal} className="space-y-3">
            {formError ? (
              <div className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                {formError}
              </div>
            ) : null}
            <div className="space-y-1">
              <Label>Deal Outcome *</Label>
              <select
                value={dealOutcome}
                onChange={(e) => setDealOutcome(e.target.value as "CONFIRMED" | "LOST")}
                className={SELECT_CLS}
              >
                <option value="CONFIRMED">CONFIRMED (Won Deal)</option>
                <option value="LOST">LOST (Opportunity Lost)</option>
              </select>
            </div>
            {dealOutcome === "CONFIRMED" ? (
              <>
                <div className="space-y-1">
                  <Label>Accepted Proposal *</Label>
                  <select
                    required
                    value={dealProposalId}
                    onChange={(e) => {
                      setDealProposalId(e.target.value);
                      const found = eligibleProposalsForDeal.find((p) => p.id === e.target.value);
                      if (found) setDealBudget(found.totalAmount);
                    }}
                    className={SELECT_CLS}
                  >
                    <option value="">Select proposal...</option>
                    {eligibleProposalsForDeal.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.proposalCode} (v{p.versionNumber}) — {p.totalAmount} {p.currency}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <Label>Confirmed Budget ({query.currency}) *</Label>
                  <Input
                    type="number"
                    min={0}
                    step="0.01"
                    required
                    value={dealBudget}
                    onChange={(e) => setDealBudget(e.target.value)}
                  />
                </div>
              </>
            ) : (
              <div className="space-y-1">
                <Label>Loss Reason *</Label>
                <Textarea
                  required
                  rows={2}
                  value={dealLossReason}
                  onChange={(e) => setDealLossReason(e.target.value)}
                  placeholder="Budget mismatch, timeline conflict, competitor selected..."
                />
              </div>
            )}
            <div className="space-y-1">
              <Label>Commercial Notes (Optional)</Label>
              <Textarea
                rows={2}
                value={dealNotes}
                onChange={(e) => setDealNotes(e.target.value)}
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDealOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? "Converting..." : "Save Deal Outcome"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Log Sales Interaction Dialog */}
      <Dialog open={actOpen} onOpenChange={setActOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Log Client Interaction</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleLogActivity} className="space-y-3">
            {formError ? (
              <div className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                {formError}
              </div>
            ) : null}
            {query.clientContacts.length === 0 ? (
              <div className="space-y-2 rounded-md border border-amber-300 bg-amber-50/70 p-3 text-xs text-amber-900">
                <p>
                  This client has no registered contacts yet. Add at least one contact before
                  logging a client interaction.
                </p>
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  render={<Link href={`/clients/${query.client.id}`} />}
                >
                  Open {query.client.companyName} Contacts
                </Button>
              </div>
            ) : (
              <div className="space-y-1">
                <Label>Client Contact *</Label>
                <select
                  value={actContactId || query.clientContacts[0]?.id || ""}
                  onChange={(e) => setActContactId(e.target.value)}
                  className={SELECT_CLS}
                >
                  {query.clientContacts.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.email})
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label>Channel *</Label>
                <select
                  value={actChannel}
                  onChange={(e) => setActChannel(e.target.value as CommunicationChannel)}
                  className={SELECT_CLS}
                >
                  {COMMUNICATION_CHANNELS.map((ch) => (
                    <option key={ch} value={ch}>
                      {ch}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <Label>Direction *</Label>
                <select
                  value={actDirection}
                  onChange={(e) => setActDirection(e.target.value as CommunicationDirection)}
                  className={SELECT_CLS}
                >
                  {COMMUNICATION_DIRECTIONS.map((dir) => (
                    <option key={dir} value={dir}>
                      {dir}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="space-y-1">
              <Label>Subject *</Label>
              <Input
                required
                value={actSubject}
                onChange={(e) => setActSubject(e.target.value)}
                placeholder="Discovery call summary"
              />
            </div>
            <div className="space-y-1">
              <Label>Summary *</Label>
              <Textarea
                required
                rows={3}
                value={actSummary}
                onChange={(e) => setActSummary(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label>Next Follow-Up Date (Optional)</Label>
              <Input
                type="date"
                value={actNextFollowUp}
                onChange={(e) => setActNextFollowUp(e.target.value)}
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setActOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? "Saving..." : "Log Interaction"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={profileOpen} onOpenChange={setProfileOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              Tag {query.leadSource.name} Profile — {query.queryCode}
            </DialogTitle>
            <DialogDescription>
              Attribute this query and any linked deal or launched project to a specific{" "}
              {query.leadSource.name} profile without altering commercial terms.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveSourceProfile} className="space-y-3">
            {formError ? (
              <div className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                {formError}
              </div>
            ) : null}
            <div className="space-y-1">
              <Label htmlFor="tag-profile-input">{query.leadSource.name} Profile Name *</Label>
              <Input
                id="tag-profile-input"
                required
                minLength={2}
                maxLength={120}
                list="tag-query-profile-suggestions"
                value={profileInput}
                onChange={(e) => setProfileInput(e.target.value)}
                placeholder={`e.g., DoptorTech ${query.leadSource.name} Studio`}
              />
              {(metadata?.sourceProfiles ?? []).filter((p) => p.leadSourceId === query.leadSource.id)
                .length > 0 ? (
                <datalist id="tag-query-profile-suggestions">
                  {(metadata?.sourceProfiles ?? [])
                    .filter((p) => p.leadSourceId === query.leadSource.id)
                    .map((sp) => (
                      <option key={sp.profileName} value={sp.profileName} />
                    ))}
                </datalist>
              ) : null}
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setProfileOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? "Saving..." : "Save Profile"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </PageContainer>
  );
}
