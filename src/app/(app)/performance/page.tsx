"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { CalculatorIcon, CheckCircle2Icon, PlusIcon, RefreshCwIcon } from "lucide-react";
import { toast } from "sonner";
import { PageContainer } from "@/components/layout/page-container";
import { EmptyState } from "@/components/shared/empty-state";
import { LoadingSkeleton } from "@/components/shared/loading-skeleton";
import { PageHeader } from "@/components/shared/page-header";
import { ProgressIndicator } from "@/components/shared/progress-indicator";
import { StatusBadge } from "@/components/shared/status-badge";
import { UserAvatar } from "@/components/shared/user-avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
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
import type { DeveloperKpiDashboardDto } from "@/modules/performance";

const SELECT_CLS =
  "h-9 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground shadow-xs outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30";

export default function PerformanceOverviewPage() {
  const [dashboard, setDashboard] = useState<DeveloperKpiDashboardDto | null>(null);
  const [selectedPeriodId, setSelectedPeriodId] = useState("");
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  // Calculate dialog
  const [calcOpen, setCalcOpen] = useState(false);
  const [calcEmpId, setCalcEmpId] = useState("");
  const [calcPeriodId, setCalcPeriodId] = useState("");
  const [recalculate, setRecalculate] = useState(false);
  const [calcNotes, setCalcNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Create period dialog
  const [periodOpen, setPeriodOpen] = useState(false);
  const [periodName, setPeriodName] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [periodType, setPeriodType] = useState<"MONTHLY" | "QUARTERLY">("MONTHLY");

  const reload = useCallback(() => {
    setLoading(true);
    setErrorMessage(null);
    setReloadNonce((n) => n + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const params = new URLSearchParams();
        if (selectedPeriodId) params.set("periodId", selectedPeriodId);

        const res = await fetch(`/api/kpis?${params.toString()}`, { cache: "no-store" });
        const json = (await res.json()) as {
          success: boolean;
          data?: DeveloperKpiDashboardDto;
          error?: { message?: string };
        };
        if (cancelled) return;
        if (!res.ok || !json.success || !json.data) {
          setErrorMessage(json.error?.message ?? "Unable to load Developer KPI dashboard.");
          return;
        }
        setDashboard(json.data);
        setCalcEmpId((prev) => prev || json.data!.developers[0]?.id || "");
        setCalcPeriodId((prev) => prev || json.data!.periods[0]?.id || "");
      } catch {
        if (!cancelled) setErrorMessage("Network error loading Developer KPI dashboard.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [selectedPeriodId, reloadNonce]);

  async function handleCalculate(e: React.FormEvent) {
    e.preventDefault();
    if (!calcEmpId || !calcPeriodId) {
      toast.error("Select both a developer and reporting period.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch("/api/kpis/calculate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          employeeId: calcEmpId,
          periodId: calcPeriodId,
          recalculate,
          notes: calcNotes.trim() || null,
        }),
      });
      const json = (await res.json()) as {
        success: boolean;
        data?: { resultStatus: string; finalScore: string | null };
        error?: { message?: string };
      };
      if (!res.ok || !json.success || !json.data) {
        toast.error(json.error?.message ?? "KPI calculation failed.");
        return;
      }
      toast.success(
        json.data.resultStatus === "INSUFFICIENT_DATA"
          ? "KPI calculation saved as INSUFFICIENT_DATA."
          : `KPI snapshot calculated: ${json.data.finalScore}%.`,
      );
      setCalcOpen(false);
      setCalcNotes("");
      setRecalculate(false);
      window.dispatchEvent(new CustomEvent("doptortech:notifications-changed"));
      reload();
    } catch {
      toast.error("Network error running KPI calculation.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handlePublish(snapshotId: string) {
    try {
      const res = await fetch(`/api/kpis/${snapshotId}/publish`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const json = (await res.json()) as {
        success: boolean;
        error?: { message?: string };
      };
      if (!res.ok || !json.success) {
        toast.error(json.error?.message ?? "Unable to publish KPI snapshot.");
        return;
      }
      toast.success("KPI snapshot published and locked as immutable.");
      window.dispatchEvent(new CustomEvent("doptortech:notifications-changed"));
      reload();
    } catch {
      toast.error("Network error publishing KPI snapshot.");
    }
  }

  async function handleCreatePeriod(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch("/api/kpis/periods", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          periodName: periodName.trim(),
          startDate,
          endDate,
          periodType,
        }),
      });
      const json = (await res.json()) as {
        success: boolean;
        data?: { id: string; periodName: string };
        error?: { message?: string };
      };
      if (!res.ok || !json.success || !json.data) {
        toast.error(json.error?.message ?? "Failed to create reporting period.");
        return;
      }
      toast.success(`Reporting period "${json.data.periodName}" created.`);
      setPeriodOpen(false);
      setPeriodName("");
      reload();
    } catch {
      toast.error("Network error creating reporting period.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <PageContainer>
      <PageHeader
        title="Employee Performance & KPI"
        description="Versioned Developer KPI snapshots derived from approved deliverables (40%), on-time tasks (25%), developer revisions (20%), and approved cancellation attributions (15%)."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={reload} disabled={loading}>
              <RefreshCwIcon className="mr-1.5 size-3.5" />
              Refresh
            </Button>
            <Button variant="outline" size="sm" render={<Link href="/performance/kpis" />}>
              KPI Formulas
            </Button>
            <Button variant="outline" size="sm" render={<Link href="/performance/history" />}>
              Snapshot History
            </Button>
            {dashboard?.canManageKpis ? (
              <>
                <Button variant="outline" size="sm" onClick={() => setPeriodOpen(true)}>
                  <PlusIcon className="mr-1.5 size-3.5" />
                  New Period
                </Button>
                <Button
                  size="sm"
                  onClick={() => setCalcOpen(true)}
                  disabled={dashboard.developers.length === 0 || dashboard.periods.length === 0}
                >
                  <CalculatorIcon className="mr-1.5 size-3.5" />
                  Calculate Developer KPI
                </Button>
              </>
            ) : null}
          </div>
        }
      />

      {dashboard ? (
        <div className="flex flex-wrap items-center gap-3">
          <select
            value={selectedPeriodId}
            onChange={(e) => setSelectedPeriodId(e.target.value)}
            className={`${SELECT_CLS} w-56 text-xs`}
            aria-label="Filter by reporting period"
          >
            <option value="">All Reporting Periods</option>
            {dashboard.periods.map((p) => (
              <option key={p.id} value={p.id}>
                {p.periodName} ({p.startDate} → {p.endDate})
              </option>
            ))}
          </select>
        </div>
      ) : null}

      {loading ? (
        <LoadingSkeleton rows={4} />
      ) : errorMessage ? (
        <EmptyState
          title="Unable to load KPI dashboard"
          description={errorMessage}
          action={
            <Button size="sm" variant="outline" onClick={reload}>
              Retry
            </Button>
          }
        />
      ) : !dashboard || dashboard.snapshots.length === 0 ? (
        <EmptyState
          title="No Developer KPI snapshots calculated yet"
          description={
            dashboard?.canManageKpis
              ? "Click 'Calculate Developer KPI' to generate auditable snapshots for active Developers."
              : "Your KPI snapshots will appear here once evaluated by management."
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {dashboard.snapshots.map((snap) => {
            const scoreNum = snap.finalScore !== null ? Number(snap.finalScore) : null;
            return (
              <Card key={snap.id} className="flex flex-col justify-between">
                <CardHeader className="pb-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-3">
                      <UserAvatar name={snap.employeeName} size="md" />
                      <div>
                        <Link
                          href={`/performance/${snap.employeeId}`}
                          className="text-sm font-semibold hover:text-primary"
                        >
                          {snap.employeeName}
                        </Link>
                        <CardDescription className="text-xs">
                          {snap.designation} · {snap.periodName}
                        </CardDescription>
                      </div>
                    </div>
                    <StatusBadge status={snap.resultStatus} />
                  </div>
                </CardHeader>
                <CardContent className="space-y-3 text-xs">
                  <div className="flex items-baseline justify-between">
                    <span className="text-muted-foreground">
                      {snap.resultStatus === "PUBLISHED" ? "Published Snapshot" : "Calculated Draft"} (v
                      {snap.calculationVersion})
                    </span>
                    <span className="text-xl font-bold tabular-nums text-foreground">
                      {scoreNum !== null ? `${scoreNum}%` : "Insufficient Data"}
                    </span>
                  </div>

                  {scoreNum !== null ? (
                    <ProgressIndicator value={scoreNum} showPercent={false} />
                  ) : (
                    <div className="rounded bg-muted/60 px-2.5 py-1.5 text-[11px] text-muted-foreground">
                      Zero eligible leaf tasks or deliverables recorded in this reporting period.
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <Badge variant="outline" className="text-[10px]">
                      {snap.formulaVersionName} v{snap.formulaVersionNumber}
                    </Badge>
                    <div className="flex items-center gap-2">
                      {dashboard.canManageKpis && snap.resultStatus === "CALCULATED" ? (
                        <Button
                          size="xs"
                          variant="outline"
                          onClick={() => void handlePublish(snap.id)}
                        >
                          <CheckCircle2Icon className="mr-1 size-3" />
                          Publish
                        </Button>
                      ) : null}
                      <Link
                        href={`/performance/${snap.employeeId}`}
                        className="font-medium text-primary hover:underline"
                      >
                        Breakdown →
                      </Link>
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Calculate Developer KPI Dialog */}
      <Dialog open={calcOpen} onOpenChange={setCalcOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Calculate Developer KPI</DialogTitle>
            <DialogDescription>
              Uses approved Developer KPI Formula v1 (40% Deliverables, 25% On-Time Tasks, 20% Revision/Rework, 15% Cancellation Attribution). Published snapshots are never overwritten.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCalculate} className="space-y-3">
            <Field>
              <FieldLabel>Developer *</FieldLabel>
              <select
                className={SELECT_CLS}
                value={calcEmpId}
                onChange={(e) => setCalcEmpId(e.target.value)}
                required
              >
                {dashboard?.developers.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} ({d.designation})
                  </option>
                ))}
              </select>
            </Field>
            <Field>
              <FieldLabel>Reporting Period *</FieldLabel>
              <select
                className={SELECT_CLS}
                value={calcPeriodId}
                onChange={(e) => setCalcPeriodId(e.target.value)}
                required
              >
                {dashboard?.periods.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.periodName} ({p.startDate} → {p.endDate})
                  </option>
                ))}
              </select>
            </Field>
            <label className="flex cursor-pointer items-center gap-2 rounded border p-2.5 text-xs">
              <Checkbox
                checked={recalculate}
                onCheckedChange={(v) => setRecalculate(Boolean(v))}
              />
              <span>Create new recalculation version if an unpublished draft already exists</span>
            </label>
            <Field>
              <FieldLabel>Calculation Notes (Optional)</FieldLabel>
              <Textarea
                rows={2}
                value={calcNotes}
                onChange={(e) => setCalcNotes(e.target.value)}
              />
            </Field>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCalcOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? "Calculating..." : "Run Calculation"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Create Reporting Period Dialog */}
      <Dialog open={periodOpen} onOpenChange={setPeriodOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Create KPI Reporting Period</DialogTitle>
            <DialogDescription>
              Defines an explicit date range for auditable KPI snapshot calculations.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreatePeriod} className="space-y-3">
            <Field>
              <FieldLabel>Period Name *</FieldLabel>
              <Input
                value={periodName}
                onChange={(e) => setPeriodName(e.target.value)}
                placeholder="e.g., 2027-01 Monthly"
                required
              />
            </Field>
            <div className="grid grid-cols-2 gap-2">
              <Field>
                <FieldLabel>Start Date *</FieldLabel>
                <Input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  required
                />
              </Field>
              <Field>
                <FieldLabel>End Date *</FieldLabel>
                <Input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  required
                />
              </Field>
            </div>
            <Field>
              <FieldLabel>Period Type</FieldLabel>
              <select
                className={SELECT_CLS}
                value={periodType}
                onChange={(e) => setPeriodType(e.target.value as "MONTHLY" | "QUARTERLY")}
              >
                <option value="MONTHLY">Monthly</option>
                <option value="QUARTERLY">Quarterly</option>
              </select>
            </Field>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setPeriodOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? "Creating..." : "Create Period"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </PageContainer>
  );
}
