"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { RefreshCwIcon, RocketIcon, ShieldAlertIcon } from "lucide-react";
import { toast } from "sonner";
import { PageContainer } from "@/components/layout/page-container";
import { EmptyState } from "@/components/shared/empty-state";
import { LoadingSkeleton } from "@/components/shared/loading-skeleton";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { PriorityLevel } from "@/generated/prisma/enums";
import { useEffectiveCapabilities } from "@/hooks/use-effective-capabilities";
import {
  PRIORITY_LEVELS,
  type LaunchQueueDealDto,
  type ProjectLaunchMetadataDto,
} from "@/modules/projects";
import { formatCurrency, formatDate } from "@/lib/utils";

const SELECT_CLS =
  "h-9 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground shadow-xs outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30";

function defaultDateOffset(days: number): string {
  const dt = new Date();
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

export function ProjectLaunchView() {
  const router = useRouter();
  const capabilities = useEffectiveCapabilities();

  const [queue, setQueue] = useState<ProjectLaunchMetadataDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  const [selectedDealId, setSelectedDealId] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [priority, setPriority] = useState<PriorityLevel>("MEDIUM");
  const [launchDate, setLaunchDate] = useState(() => defaultDateOffset(0));
  const [deadline, setDeadline] = useState(() => defaultDateOffset(45));
  const [pmEmployeeId, setPmEmployeeId] = useState("");
  const [smEmployeeId, setSmEmployeeId] = useState("");
  const [selectedServiceIds, setSelectedServiceIds] = useState<string[]>([]);
  const [assignmentReason, setAssignmentReason] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const prefillAppliedRef = useRef(false);

  const refresh = useCallback(() => {
    setLoading(true);
    setErrorMessage(null);
    setReloadNonce((n) => n + 1);
  }, []);

  function populateFromDeal(deal: LaunchQueueDealDto, meta: ProjectLaunchMetadataDto) {
    setSelectedDealId(deal.id);
    const primaryService = deal.services[0]?.serviceName ?? "Engagement";
    setTitle(`${deal.client.companyName} — ${primaryService}`);
    const scopeText =
      deal.services.length > 0
        ? deal.services.map((s) => `${s.serviceName}: ${s.agreedScope}`).join("\n")
        : deal.query.requirements;
    setDescription(scopeText);
    const dealServiceIds = deal.services.map((s) => s.serviceId);
    setSelectedServiceIds(
      dealServiceIds.length > 0
        ? dealServiceIds
        : meta.services[0]
          ? [meta.services[0].id]
          : [],
    );
  }

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const res = await fetch("/api/projects/launch-queue", { cache: "no-store" });
        const payload = (await res.json()) as {
          success: boolean;
          data?: ProjectLaunchMetadataDto;
          error?: { message?: string };
        };
        if (!res.ok || !payload.success || !payload.data) {
          throw new Error(payload.error?.message ?? "Failed to load Project Launch Queue.");
        }
        if (cancelled) return;
        const data = payload.data;
        setQueue(data);
        setErrorMessage(null);

        if (data.projectManagers.length > 0) {
          setPmEmployeeId((prev) => prev || data.projectManagers[0]!.employeeId);
        }
        if (data.salesManagers.length > 0) {
          setSmEmployeeId((prev) => prev || data.salesManagers[0]!.employeeId);
        }

        if (data.confirmedDeals.length > 0) {
          let chosen = data.confirmedDeals[0]!;
          if (!prefillAppliedRef.current && typeof window !== "undefined") {
            prefillAppliedRef.current = true;
            const dealParam = new URLSearchParams(window.location.search).get("dealId");
            const matched = dealParam
              ? data.confirmedDeals.find((d) => d.id === dealParam)
              : undefined;
            if (matched) chosen = matched;
          }
          populateFromDeal(chosen, data);
        }
      } catch (err) {
        if (!cancelled) {
          setErrorMessage(
            err instanceof Error ? err.message : "Failed to load Project Launch Queue.",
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
  }, [reloadNonce]);

  const selectedDeal =
    queue?.confirmedDeals.find((d) => d.id === selectedDealId) ?? queue?.confirmedDeals[0] ?? null;

  function handleDealSelect(nextDealId: string) {
    if (!queue) return;
    const match = queue.confirmedDeals.find((d) => d.id === nextDealId);
    if (match) {
      populateFromDeal(match, queue);
    }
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

  async function handleLaunchSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedDeal) return;
    setFormError(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/projects/launch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          dealId: selectedDeal.id,
          title,
          description,
          priority,
          launchDate,
          deadline,
          projectManagerEmployeeId: pmEmployeeId,
          salesManagerEmployeeId: smEmployeeId,
          serviceIds: selectedServiceIds,
          assignmentReason: assignmentReason || null,
        }),
      });
      const payload = (await res.json()) as {
        success: boolean;
        data?: { id: string; projectCode: string };
        error?: { message?: string };
      };
      if (!res.ok || !payload.success || !payload.data) {
        setFormError(payload.error?.message ?? "Failed to launch project.");
        return;
      }

      toast.success(`Project ${payload.data.projectCode} launched from deal ${selectedDeal.dealCode}.`);
      router.push(`/projects/${payload.data.id}`);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Network error launching project.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <PageContainer>
      <PageHeader
        title="Guided Project Launch"
        description="Convert Confirmed Deals into active agency Projects and atomically assign Project Manager & Sales Manager."
        badge={
          <Badge variant="outline" className="tabular-nums">
            {queue?.confirmedDeals.length ?? 0} Confirmed Deals Ready
          </Badge>
        }
        actions={
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={refresh} disabled={loading}>
              <RefreshCwIcon className="mr-1.5 size-3.5" />
              Refresh
            </Button>
            <Button variant="outline" size="sm" render={<Link href="/sales/deals" />}>
              Deals Pipeline
            </Button>
          </div>
        }
      />

      {!capabilities.canLaunchProject ? (
        <Card className="border-amber-300 bg-amber-50/70 dark:border-amber-800 dark:bg-amber-950/30">
          <CardContent className="flex items-center gap-3 p-4 text-sm">
            <ShieldAlertIcon className="size-5 shrink-0 text-amber-600" />
            <div>
              <strong>Role Restriction:</strong> Active Role Preview is{" "}
              <span className="font-semibold">{capabilities.label}</span>. Only authorized
              Project Assigners or Admin/CEO can launch confirmed deals. Developers cannot be
              assigned during Project Launch.
            </div>
          </CardContent>
        </Card>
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
      ) : !queue || queue.confirmedDeals.length === 0 ? (
        <EmptyState
          title="No confirmed deals awaiting launch"
          description="Only Confirmed Deals that have not yet been launched into an active Project appear in the launch queue."
          action={
            <Button size="sm" render={<Link href="/sales/deals" />}>
              Open Deals Pipeline
            </Button>
          }
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-3">
          {/* Left: Launch Form */}
          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle className="text-base">Launch Configuration</CardTitle>
              <CardDescription>
                Project Assigner assigns 1 Project Manager and 1 Sales Manager atomically. Developer
                and Sales Member assignments happen inside the launched Project.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleLaunchSubmit} className="space-y-4">
                {formError ? (
                  <div className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                    {formError}
                  </div>
                ) : null}

                <div className="space-y-1.5">
                  <Label htmlFor="launch-deal">Confirmed Deal *</Label>
                  <select
                    id="launch-deal"
                    required
                    value={selectedDeal?.id ?? ""}
                    onChange={(e) => handleDealSelect(e.target.value)}
                    className={SELECT_CLS}
                  >
                    {queue.confirmedDeals.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.dealCode} — {d.client.companyName} (
                        {formatCurrency(Number(d.confirmedBudget), d.currency)})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5 sm:col-span-2">
                    <Label htmlFor="launch-title">Project Name / Title *</Label>
                    <Input
                      id="launch-title"
                      required
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="launch-pm">Assign Project Manager *</Label>
                    <select
                      id="launch-pm"
                      required
                      value={pmEmployeeId}
                      onChange={(e) => setPmEmployeeId(e.target.value)}
                      className={SELECT_CLS}
                    >
                      {queue.projectManagers.length === 0 ? (
                        <option value="">No active Project Managers found</option>
                      ) : (
                        queue.projectManagers.map((pm) => (
                          <option key={pm.employeeId} value={pm.employeeId}>
                            {pm.name} ({pm.designation})
                          </option>
                        ))
                      )}
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="launch-sm">Assign Sales Manager *</Label>
                    <select
                      id="launch-sm"
                      required
                      value={smEmployeeId}
                      onChange={(e) => setSmEmployeeId(e.target.value)}
                      className={SELECT_CLS}
                    >
                      {queue.salesManagers.length === 0 ? (
                        <option value="">No active Sales Managers found</option>
                      ) : (
                        queue.salesManagers.map((sm) => (
                          <option key={sm.employeeId} value={sm.employeeId}>
                            {sm.name} ({sm.designation})
                          </option>
                        ))
                      )}
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="launch-priority">Priority *</Label>
                    <select
                      id="launch-priority"
                      value={priority}
                      onChange={(e) => setPriority(e.target.value as PriorityLevel)}
                      className={SELECT_CLS}
                    >
                      {PRIORITY_LEVELS.map((p) => (
                        <option key={p} value={p}>
                          {p}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="launch-start">Launch Date *</Label>
                      <Input
                        id="launch-start"
                        type="date"
                        required
                        value={launchDate}
                        onChange={(e) => setLaunchDate(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="launch-deadline">Target Deadline *</Label>
                      <Input
                        id="launch-deadline"
                        type="date"
                        required
                        value={deadline}
                        onChange={(e) => setDeadline(e.target.value)}
                      />
                    </div>
                  </div>
                </div>

                <div className="space-y-2">
                  <Label>Linked Agency Services *</Label>
                  <div className="grid gap-2 rounded-md border p-3 sm:grid-cols-2">
                    {queue.services.map((srv) => (
                      <label
                        key={srv.id}
                        className="flex cursor-pointer items-center gap-2 text-xs font-medium"
                      >
                        <Checkbox
                          checked={selectedServiceIds.includes(srv.id)}
                          onCheckedChange={() => toggleService(srv.id)}
                        />
                        <span>{srv.name}</span>
                      </label>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="launch-scope">Confirmed Project Scope & Brief Summary *</Label>
                  <Textarea
                    id="launch-scope"
                    required
                    rows={4}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="launch-reason">Assignment / Launch Notes (Optional)</Label>
                  <Input
                    id="launch-reason"
                    value={assignmentReason}
                    onChange={(e) => setAssignmentReason(e.target.value)}
                    placeholder="Kickoff expectations or priority allocation rationale..."
                  />
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <Button
                    type="submit"
                    disabled={
                      submitting ||
                      !capabilities.canLaunchProject ||
                      !pmEmployeeId ||
                      !smEmployeeId ||
                      !selectedDeal
                    }
                  >
                    <RocketIcon className="mr-1.5 size-4" />
                    {submitting ? "Launching Project..." : "Confirm & Launch Project"}
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>

          {/* Right: Commercial Deal Summary */}
          {selectedDeal ? (
            <Card className="h-fit">
              <CardHeader>
                <div className="flex items-center justify-between">
                  <CardTitle className="text-base">{selectedDeal.dealCode}</CardTitle>
                  <StatusBadge status="Confirmed" />
                </div>
                <CardDescription>
                  Confirmed commercial baseline from PostgreSQL Deal
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                <div>
                  <div className="text-xs text-muted-foreground">Client Organization</div>
                  <Link
                    href={`/clients/${selectedDeal.client.id}`}
                    className="font-medium text-primary hover:underline"
                  >
                    {selectedDeal.client.companyName}
                  </Link>
                  <div className="text-xs text-muted-foreground">
                    {selectedDeal.client.country} · {selectedDeal.client.clientType}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-muted-foreground">Originating Query & Proposal</div>
                  <Link
                    href={`/sales/queries/${selectedDeal.query.id}`}
                    className="font-mono text-xs text-primary hover:underline"
                  >
                    {selectedDeal.query.queryCode}
                  </Link>
                  {selectedDeal.acceptedProposal ? (
                    <div className="font-mono text-xs text-muted-foreground">
                      {selectedDeal.acceptedProposal.proposalCode} (v
                      {selectedDeal.acceptedProposal.versionNumber})
                    </div>
                  ) : null}
                </div>
                <div className="grid grid-cols-2 gap-2 border-t pt-2">
                  <div>
                    <div className="text-xs text-muted-foreground">Deal Value</div>
                    <div className="font-semibold tabular-nums">
                      {formatCurrency(Number(selectedDeal.confirmedBudget), selectedDeal.currency)}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-muted-foreground">Confirmed On</div>
                    <div className="font-medium">{formatDate(selectedDeal.confirmedAt)}</div>
                  </div>
                </div>
                <div className="border-t pt-2">
                  <div className="mb-1 text-xs font-medium text-muted-foreground">
                    Agreed Services ({selectedDeal.services.length})
                  </div>
                  <div className="space-y-1.5">
                    {selectedDeal.services.map((srv) => (
                      <div key={srv.id} className="rounded border bg-muted/20 p-2 text-xs">
                        <div className="flex justify-between font-medium">
                          <span>{srv.serviceName}</span>
                          <span className="tabular-nums">
                            {formatCurrency(Number(srv.agreedAmount), selectedDeal.currency)}
                          </span>
                        </div>
                        <p className="mt-0.5 text-muted-foreground">{srv.agreedScope}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </CardContent>
            </Card>
          ) : null}
        </div>
      )}
    </PageContainer>
  );
}
