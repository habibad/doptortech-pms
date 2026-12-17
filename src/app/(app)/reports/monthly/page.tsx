"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2Icon,
  DownloadIcon,
  FilePlus2Icon,
  HistoryIcon,
  LockIcon,
  RefreshCwIcon,
} from "lucide-react";
import { toast } from "sonner";
import { MetricCard } from "@/components/dashboard/metric-card";
import { PageContainer } from "@/components/layout/page-container";
import { EmptyState } from "@/components/shared/empty-state";
import { LoadingSkeleton } from "@/components/shared/loading-skeleton";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatCurrency, formatDateTime } from "@/lib/utils";
import {
  formatPctOrNa,
  getDefaultMonthKey,
  ReportFilterBar,
} from "@/modules/reports/components/report-toolbar";
import type {
  CancellationRefundReportDto,
  ExecutiveOverviewReportDto,
  PeriodDeltaMetric,
  PersistedReportDetailDto,
  PersistedReportSummaryDto,
} from "@/modules/reports/types/report.types";

function formatDeltaSubtitle(metric: PeriodDeltaMetric, prevMonthKey: string): string {
  const sign = metric.delta > 0 ? "+" : "";
  const pctText =
    metric.deltaPercent !== null ? ` (${sign}${metric.deltaPercent}%)` : " (prev: 0)";
  return `${sign}${metric.delta} vs ${prevMonthKey}${pctText}`;
}

export default function MonthlyReportsPage() {
  const [month, setMonth] = useState<string>(getDefaultMonthKey);
  const [timezone, setTimezone] = useState<string>("Asia/Dhaka");
  const [activeTab, setActiveTab] = useState<"executive" | "cancellation-refund" | "snapshots">(
    "executive",
  );
  const [overview, setOverview] = useState<ExecutiveOverviewReportDto | null>(null);
  const [cancelReport, setCancelReport] = useState<CancellationRefundReportDto | null>(null);
  const [versions, setVersions] = useState<PersistedReportSummaryDto[]>([]);
  const [selectedSnapshot, setSelectedSnapshot] = useState<PersistedReportDetailDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);

  const reload = useCallback(() => {
    setReloadNonce((n) => n + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setErrorMessage(null);
      try {
        const qs = new URLSearchParams({ month, timezone }).toString();
        const [ovRes, canRes, listRes] = await Promise.all([
          fetch(`/api/reports/overview?${qs}`, { cache: "no-store" }),
          fetch(`/api/reports/cancellations?${qs}`, { cache: "no-store" }),
          fetch("/api/reports/monthly?reportType=MONTHLY_EXECUTIVE", { cache: "no-store" }),
        ]);

        const ovJson = (await ovRes.json()) as {
          success: boolean;
          data?: ExecutiveOverviewReportDto;
          error?: { message?: string };
        };
        if (cancelled) return;
        if (!ovRes.ok || !ovJson.success || !ovJson.data) {
          setErrorMessage(ovJson.error?.message ?? "Unable to load monthly executive report.");
          return;
        }
        setOverview(ovJson.data);

        if (canRes.ok) {
          const canJson = (await canRes.json()) as {
            success: boolean;
            data?: CancellationRefundReportDto;
          };
          if (!cancelled && canJson.success && canJson.data) {
            setCancelReport(canJson.data);
          }
        } else {
          setCancelReport(null);
        }

        if (listRes.ok) {
          const listJson = (await listRes.json()) as {
            success: boolean;
            data?: { items: PersistedReportSummaryDto[] };
          };
          if (!cancelled && listJson.success && listJson.data) {
            setVersions(listJson.data.items);
          }
        }
      } catch {
        if (!cancelled) setErrorMessage("Network error loading monthly reports.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [month, timezone, reloadNonce]);

  async function handleInspectSnapshot(reportId: string) {
    setBusyAction(true);
    try {
      const res = await fetch(`/api/reports/${reportId}`, { cache: "no-store" });
      const json = (await res.json()) as {
        success: boolean;
        data?: PersistedReportDetailDto;
        error?: { message?: string };
      };
      if (!res.ok || !json.success || !json.data) {
        toast.error(json.error?.message ?? "Failed to load persisted snapshot.");
        return;
      }
      setSelectedSnapshot(json.data);
      setActiveTab("snapshots");
    } catch {
      toast.error("Network error loading persisted snapshot.");
    } finally {
      setBusyAction(false);
    }
  }

  async function handleGenerateOrRecalculate() {
    setBusyAction(true);
    try {
      const res = await fetch("/api/reports/monthly", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          month,
          reportType: "MONTHLY_EXECUTIVE",
          timezone,
          recalculateDraft: true,
        }),
      });
      const json = (await res.json()) as {
        success: boolean;
        data?: PersistedReportDetailDto;
        error?: { message?: string };
      };
      if (!res.ok || !json.success || !json.data) {
        toast.error(json.error?.message ?? "Could not save draft report snapshot.");
        return;
      }
      toast.success(
        `Saved ${json.data.periodName} v${json.data.versionNumber} (${json.data.reportStatus}).`,
      );
      setSelectedSnapshot(json.data);
      reload();
    } catch {
      toast.error("Network error generating monthly report snapshot.");
    } finally {
      setBusyAction(false);
    }
  }

  async function handlePublishVersion(reportId: string) {
    setBusyAction(true);
    try {
      const res = await fetch(`/api/reports/${reportId}/publish`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const json = (await res.json()) as {
        success: boolean;
        data?: PersistedReportDetailDto;
        error?: { message?: string };
      };
      if (!res.ok || !json.success || !json.data) {
        toast.error(json.error?.message ?? "Failed to publish report.");
        return;
      }
      toast.success(
        `Published v${json.data.versionNumber} — historical snapshot is now immutable.`,
      );
      setSelectedSnapshot(json.data);
      reload();
    } catch {
      toast.error("Network error publishing report.");
    } finally {
      setBusyAction(false);
    }
  }

  async function handleCreateCorrectionVersion(sourceId: string) {
    setBusyAction(true);
    try {
      const res = await fetch(`/api/reports/${sourceId}/versions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ timezone }),
      });
      const json = (await res.json()) as {
        success: boolean;
        data?: PersistedReportDetailDto;
        error?: { message?: string };
      };
      if (!res.ok || !json.success || !json.data) {
        toast.error(json.error?.message ?? "Unable to create correction version.");
        return;
      }
      toast.success(`Created correction draft v${json.data.versionNumber}.`);
      setSelectedSnapshot(json.data);
      reload();
    } catch {
      toast.error("Network error creating correction version.");
    } finally {
      setBusyAction(false);
    }
  }

  const activeData =
    selectedSnapshot &&
    selectedSnapshot.reportType === "MONTHLY_EXECUTIVE" &&
    selectedSnapshot.snapshotPayload
      ? (selectedSnapshot.snapshotPayload as ExecutiveOverviewReportDto)
      : overview;

  const ops = activeData?.operational;
  const cmp = activeData?.previousMonthComparison;
  const cohort = activeData?.cohortConversion;
  const prevKey = activeData?.window.previousMonthKey ?? "previous month";

  return (
    <PageContainer>
      <PageHeader
        title="Monthly Executive Reports"
        description="Live PostgreSQL operational throughput, previous-month deltas, cohort conversion, cancellations & refunds, and immutable versioned reports."
        badge={
          selectedSnapshot ? (
            <div className="flex items-center gap-1.5">
              <Badge variant="outline">
                Snapshot v{selectedSnapshot.versionNumber} ({selectedSnapshot.periodName})
              </Badge>
              <StatusBadge status={selectedSnapshot.reportStatus} />
            </div>
          ) : (
            <Badge variant="secondary">Live Period Query</Badge>
          )
        }
        actions={
          <div className="flex flex-wrap gap-2">
            {selectedSnapshot ? (
              <Button
                size="sm"
                variant="outline"
                onClick={() => setSelectedSnapshot(null)}
              >
                <RefreshCwIcon className="mr-1.5 size-3.5" />
                Back to Live View
              </Button>
            ) : null}
            {overview?.capabilities.canPublishReports ? (
              <Button
                size="sm"
                onClick={() => void handleGenerateOrRecalculate()}
                disabled={busyAction || loading}
              >
                <FilePlus2Icon className="mr-1.5 size-3.5" />
                Generate / Refresh Draft
              </Button>
            ) : null}
            {selectedSnapshot ? (
              <Button
                size="sm"
                variant="outline"
                render={<a href={`/api/reports/${selectedSnapshot.id}/export`} />}
              >
                <DownloadIcon className="mr-1.5 size-3.5" />
                Export CSV
              </Button>
            ) : null}
          </div>
        }
      />

      <ReportFilterBar
        month={month}
        onMonthChange={(next) => {
          setSelectedSnapshot(null);
          setMonth(next);
        }}
        timezone={timezone}
        onTimezoneChange={(next) => {
          setSelectedSnapshot(null);
          setTimezone(next);
        }}
        onRefresh={reload}
        loading={loading}
        windowInfo={activeData?.window}
      />

      {loading ? (
        <LoadingSkeleton rows={6} />
      ) : errorMessage || !activeData || !ops || !cmp || !cohort ? (
        <EmptyState
          title="Unable to load monthly report"
          description={errorMessage ?? "Verify your reporting permissions and try again."}
          action={
            <Button size="sm" variant="outline" onClick={reload}>
              Retry
            </Button>
          }
        />
      ) : (
        <Tabs
          value={activeTab}
          onValueChange={(v) =>
            setActiveTab(v as "executive" | "cancellation-refund" | "snapshots")
          }
        >
          <TabsList>
            <TabsTrigger value="executive">Executive Overview</TabsTrigger>
            <TabsTrigger value="cancellation-refund" disabled={!cancelReport}>
              Cancellations &amp; Refunds
            </TabsTrigger>
            <TabsTrigger value="snapshots">
              Saved Versions ({versions.length})
            </TabsTrigger>
          </TabsList>

          <TabsContent value="executive" className="space-y-6 pt-4">
            {/* Operational Metrics Section */}
            <section className="space-y-3">
              <div>
                <h2 className="text-base font-semibold">
                  Same-Month Operational Activity ({activeData.window.label})
                </h2>
                <p className="text-xs text-muted-foreground">
                  Event-date totals occurring inside [{activeData.window.startDate},{" "}
                  {activeData.window.nextPeriodStartDate}) in {activeData.window.reportingTimezone}
                  {" "}— independent from Cohort Conversion.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
                <MetricCard
                  title="Total Queries Received"
                  value={ops.totalQueriesReceived}
                  subtitle={formatDeltaSubtitle(cmp.queriesReceived, prevKey)}
                  tone="primary"
                />
                <MetricCard
                  title="Assigned Queries"
                  value={ops.assignedQueries}
                  subtitle="Sales member assignments"
                  tone="info"
                />
                <MetricCard
                  title="Qualified Queries"
                  value={ops.qualifiedQueries}
                  subtitle={formatDeltaSubtitle(cmp.qualifiedQueries, prevKey)}
                  tone="info"
                />
                <MetricCard
                  title="Confirmed Deals"
                  value={ops.confirmedDeals}
                  subtitle={formatDeltaSubtitle(cmp.confirmedDeals, prevKey)}
                  tone="success"
                />
                <MetricCard
                  title="Projects Launched"
                  value={ops.projectsLaunched}
                  subtitle={formatDeltaSubtitle(cmp.projectsLaunched, prevKey)}
                  tone="primary"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
                <MetricCard
                  title="Projects Delivered"
                  value={ops.projectsDelivered}
                  subtitle={formatDeltaSubtitle(cmp.projectsDelivered, prevKey)}
                  tone="success"
                />
                <MetricCard
                  title="Active Portfolio"
                  value={ops.activeProjects}
                  subtitle={`${ops.overdueTasksCount} overdue leaf tasks`}
                  tone="info"
                />
                <MetricCard
                  title="Projects Cancelled"
                  value={ops.projectsCancelled}
                  subtitle={formatDeltaSubtitle(cmp.projectsCancelled, prevKey)}
                  tone="danger"
                />
                <MetricCard
                  title="Processed Refunds"
                  value={
                    ops.processedRefundAmount !== null
                      ? formatCurrency(ops.processedRefundAmount, activeData.window.currency)
                      : "Restricted"
                  }
                  subtitle={
                    ops.approvedRefundAmount !== null
                      ? `Approved cap: ${formatCurrency(ops.approvedRefundAmount, activeData.window.currency)}`
                      : "Requires refund permission"
                  }
                  tone="warning"
                />
                <MetricCard
                  title="Avg Delivery Duration"
                  value={
                    ops.avgDeliveryDurationDays !== null
                      ? `${ops.avgDeliveryDurationDays} days`
                      : "N/A"
                  }
                  subtitle={`Same-period deal ratio: ${formatPctOrNa(ops.samePeriodDealConversionPercent)}`}
                />
              </div>
            </section>

            {/* Cohort Conversion Section (Explicitly separated from Same-Month Operational) */}
            <Card className="border-primary/25 bg-primary/[0.02]">
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <CardTitle className="text-base">
                      Cohort Conversion ({cohort.cohortMonthLabel})
                    </CardTitle>
                    <CardDescription>
                      Tracks downstream deals, launches, and deliveries originating strictly from queries received in this cohort window — never mixed with same-month operational ratios.
                    </CardDescription>
                  </div>
                  <Badge variant="outline">Cohort Funnel</Badge>
                </div>
              </CardHeader>
              <CardContent className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-6">
                <div>
                  <div className="text-xs text-muted-foreground">Queries in Cohort</div>
                  <div className="text-lg font-bold tabular-nums">{cohort.queriesInCohort}</div>
                </div>
                <div>
                  <div className="text-xs text-muted-foreground">Qualified</div>
                  <div className="text-lg font-bold tabular-nums">
                    {cohort.qualifiedFromCohort}{" "}
                    <span className="text-xs font-normal text-muted-foreground">
                      ({formatPctOrNa(cohort.cohortQualificationRatePercent)})
                    </span>
                  </div>
                </div>
                <div>
                  <div className="text-xs text-muted-foreground">Won Deals</div>
                  <div className="text-lg font-bold tabular-nums">{cohort.wonFromCohort}</div>
                </div>
                <div>
                  <div className="text-xs text-muted-foreground">Cohort Deal Rate</div>
                  <div className="text-lg font-bold tabular-nums text-primary">
                    {formatPctOrNa(cohort.cohortDealConversionPercent)}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-muted-foreground">Launched</div>
                  <div className="text-lg font-bold tabular-nums">
                    {cohort.launchedFromCohort}{" "}
                    <span className="text-xs font-normal text-muted-foreground">
                      ({formatPctOrNa(cohort.cohortLaunchRatePercent)})
                    </span>
                  </div>
                </div>
                <div>
                  <div className="text-xs text-muted-foreground">Delivered</div>
                  <div className="text-lg font-bold tabular-nums text-emerald-700">
                    {cohort.deliveredFromCohort}{" "}
                    <span className="text-xs font-normal text-muted-foreground">
                      ({formatPctOrNa(cohort.cohortDeliveryRatePercent)})
                    </span>
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Service, Lead Source & Cancellation Reasons */}
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Service Performance</CardTitle>
                </CardHeader>
                <CardContent className="space-y-2.5 text-xs">
                  {activeData.servicePerformance.length === 0 ? (
                    <p className="text-muted-foreground">No service activity in this period.</p>
                  ) : (
                    activeData.servicePerformance.map((sp) => (
                      <div key={sp.serviceId} className="space-y-1 rounded border p-2.5">
                        <div className="flex justify-between font-semibold">
                          <span>{sp.serviceName}</span>
                          <span>{formatCurrency(sp.confirmedBudget, activeData.window.currency)}</span>
                        </div>
                        <div className="flex justify-between text-muted-foreground">
                          <span>{sp.queriesCount} queries · {sp.confirmedDealsCount} deals</span>
                          <span>On-time: {formatPctOrNa(sp.onTimeRatePercent)}</span>
                        </div>
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Lead Source Attribution</CardTitle>
                </CardHeader>
                <CardContent className="space-y-2.5 text-xs">
                  {activeData.leadSourcePerformance.length === 0 ? (
                    <p className="text-muted-foreground">No lead source queries in this period.</p>
                  ) : (
                    activeData.leadSourcePerformance.map((ls) => (
                      <div key={ls.leadSourceId} className="space-y-1 rounded border p-2.5">
                        <div className="flex justify-between font-semibold">
                          <span>{ls.leadSourceName}</span>
                          <span>Cohort: {formatPctOrNa(ls.cohortConversionPercent)}</span>
                        </div>
                        <div className="flex justify-between text-muted-foreground">
                          <span>{ls.queriesCount} queries · {ls.confirmedDealsCount} won</span>
                          <span>Op ratio: {formatPctOrNa(ls.operationalConversionPercent)}</span>
                        </div>
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Cancellation Reasons</CardTitle>
                </CardHeader>
                <CardContent className="space-y-2.5 text-xs">
                  {activeData.cancellationReasons.length === 0 ? (
                    <p className="text-muted-foreground">No approved cancellations in this period.</p>
                  ) : (
                    activeData.cancellationReasons.map((cr) => (
                      <div key={cr.reasonId} className="space-y-1 rounded border p-2.5">
                        <div className="font-semibold">{cr.reasonName}</div>
                        <div className="flex justify-between text-muted-foreground">
                          <span>{cr.cancellationsCount} case(s)</span>
                          <span>
                            {cr.approvedRefundAmount !== null
                              ? `Cap: ${formatCurrency(cr.approvedRefundAmount, activeData.window.currency)}`
                              : "Financial cap restricted"}
                          </span>
                        </div>
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>
            </div>

            {/* Published Developer KPI Overview */}
            <Card>
              <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle className="text-base">Developer KPI Overview (Published Snapshots)</CardTitle>
                  <CardDescription>
                    Official scores from published 40/25/20/15 Developer KPI snapshots. PM/SM/Sales formulas remain unconfigured.
                  </CardDescription>
                </div>
                <div className="flex flex-wrap gap-2 text-xs">
                  <Badge variant="outline">
                    Published: {activeData.kpiOverview.publishedSnapshotsCount}
                  </Badge>
                  <Badge variant="outline">
                    Insufficient Data: {activeData.kpiOverview.insufficientDataCount}
                  </Badge>
                  <Badge variant="secondary">
                    Avg Published:{" "}
                    {activeData.kpiOverview.averagePublishedScore !== null
                      ? `${activeData.kpiOverview.averagePublishedScore}%`
                      : "N/A"}
                  </Badge>
                </div>
              </CardHeader>
              <CardContent>
                {activeData.kpiOverview.redacted ? (
                  <p className="text-xs text-muted-foreground">
                    Employee-level KPI breakdown is restricted for your current role.
                  </p>
                ) : activeData.kpiOverview.publishedDevelopers.length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    No published Developer KPI snapshots recorded for this period yet.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {activeData.kpiOverview.publishedDevelopers.map((dev) => (
                      <Link
                        key={dev.employeeId}
                        href={`/performance/${dev.employeeId}`}
                        className="flex items-center justify-between rounded-lg border p-3 text-xs hover:bg-muted/40"
                      >
                        <div>
                          <div className="font-semibold">{dev.employeeName}</div>
                          <div className="text-muted-foreground">
                            {dev.designation} · {dev.periodName} (v{dev.calculationVersion})
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="font-bold tabular-nums">
                            {dev.finalScore !== null ? `${dev.finalScore}%` : "Insufficient Data"}
                          </div>
                          <StatusBadge status={dev.resultStatus} />
                        </div>
                      </Link>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="cancellation-refund" className="space-y-6 pt-4">
            {cancelReport ? (
              <>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <MetricCard
                    title="Cancellation Requests"
                    value={cancelReport.cancellationsSummary.requestsCreatedInPeriod}
                    subtitle="Created in selected period"
                    tone="warning"
                  />
                  <MetricCard
                    title="Approved Cancellations"
                    value={cancelReport.cancellationsSummary.approvedInPeriod}
                    subtitle={`${cancelReport.cancellationsSummary.pendingReviewCount} pending Admin review`}
                    tone="danger"
                  />
                  <MetricCard
                    title="Processed Refunds"
                    value={
                      cancelReport.refundsSummary.redacted
                        ? "Restricted"
                        : formatCurrency(
                            cancelReport.refundsSummary.processedRefundAmount ?? 0,
                            cancelReport.window.currency,
                          )
                    }
                    subtitle={
                      cancelReport.refundsSummary.redacted
                        ? "Requires refunds:process permission"
                        : `Approved cap: ${formatCurrency(
                            cancelReport.refundsSummary.approvedRefundLimitTotal ?? 0,
                            cancelReport.window.currency,
                          )}`
                    }
                    tone="info"
                  />
                  <MetricCard
                    title="Failed / Rejected Refunds"
                    value={
                      cancelReport.refundsSummary.redacted
                        ? "Restricted"
                        : `${cancelReport.refundsSummary.failedRefundCount ?? 0} failed · ${cancelReport.refundsSummary.rejectedRefundCount ?? 0} rejected`
                    }
                    subtitle="Excluded from processed totals"
                  />
                </div>

                <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                  <Card>
                    <CardHeader>
                      <CardTitle className="text-base">Responsibility Attribution by Employee</CardTitle>
                      <CardDescription>
                        From Admin-approved cancellation cases only; never a salary deduction.
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-2 text-xs">
                      {cancelReport.responsibilityByEmployee.length === 0 ? (
                        <p className="text-muted-foreground">No approved responsibility allocations in period.</p>
                      ) : (
                        cancelReport.responsibilityByEmployee.map((row) => (
                          <div key={row.employeeId} className="flex items-center justify-between rounded border p-2.5">
                            <div>
                              <div className="font-semibold">{row.employeeName}</div>
                              <div className="text-muted-foreground">{row.designation}</div>
                            </div>
                            <div className="text-right tabular-nums">
                              <div className="font-semibold">{row.casesCount} case(s)</div>
                              <div className="text-muted-foreground">
                                Avg share: {formatPctOrNa(row.averageSharePercent)}
                              </div>
                            </div>
                          </div>
                        ))
                      )}
                    </CardContent>
                  </Card>

                  <Card>
                    <CardHeader>
                      <CardTitle className="text-base">Refunds by Payment Method</CardTitle>
                      <CardDescription>Processed disbursements only</CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-2 text-xs">
                      {cancelReport.refundsSummary.redacted ? (
                        <p className="text-muted-foreground">Financial refund breakdown requires refunds:process permission.</p>
                      ) : cancelReport.refundsByPaymentMethod.length === 0 ? (
                        <p className="text-muted-foreground">No processed refunds in selected period.</p>
                      ) : (
                        cancelReport.refundsByPaymentMethod.map((pm) => (
                          <div key={pm.paymentMethod} className="flex items-center justify-between rounded border p-2.5">
                            <span className="font-medium">{pm.paymentMethod.replaceAll("_", " ")}</span>
                            <span className="font-semibold tabular-nums">
                              {formatCurrency(pm.processedAmount, cancelReport.window.currency)} ({pm.processedCount})
                            </span>
                          </div>
                        ))
                      )}
                    </CardContent>
                  </Card>
                </div>

                {!cancelReport.refundsSummary.redacted ? (
                  <Card>
                    <CardHeader>
                      <CardTitle className="text-base">Staged Refund Ledger Reconciliation</CardTitle>
                    </CardHeader>
                    <CardContent className="overflow-x-auto">
                      {cancelReport.refundLedgerHistory.length === 0 ? (
                        <p className="text-xs text-muted-foreground">No refund records found.</p>
                      ) : (
                        <table className="w-full text-left text-xs">
                          <thead className="border-b text-muted-foreground">
                            <tr>
                              <th className="py-2 pr-3">Refund</th>
                              <th className="py-2 pr-3">Case / Project</th>
                              <th className="py-2 pr-3">Amount</th>
                              <th className="py-2 pr-3">Method &amp; Ref</th>
                              <th className="py-2 pr-3">Status</th>
                              <th className="py-2">Processed</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y">
                            {cancelReport.refundLedgerHistory.map((r) => (
                              <tr key={r.refundId}>
                                <td className="py-2 pr-3 font-mono font-semibold">{r.refundCode}</td>
                                <td className="py-2 pr-3">
                                  {r.cancellationCode} · {r.projectCode}
                                </td>
                                <td className="py-2 pr-3 font-semibold tabular-nums">
                                  {formatCurrency(r.refundAmount, r.currency)}
                                </td>
                                <td className="py-2 pr-3">
                                  {r.paymentMethod ?? "—"} ({r.paymentReference ?? "Pending"})
                                </td>
                                <td className="py-2 pr-3">
                                  <StatusBadge status={r.status} />
                                </td>
                                <td className="py-2 text-muted-foreground">
                                  {r.processedAt ? formatDateTime(r.processedAt) : "Not processed"}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      )}
                    </CardContent>
                  </Card>
                ) : null}
              </>
            ) : null}
          </TabsContent>

          <TabsContent value="snapshots" className="space-y-4 pt-4">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <HistoryIcon className="size-4" />
                  Versioned Report History &amp; Publication Governance
                </CardTitle>
                <CardDescription>
                  Published versions are immutable in PostgreSQL (`trg_protect_published_monthly_report`). Corrections always create version vN+1.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {versions.length === 0 ? (
                  <EmptyState
                    title="No saved monthly report snapshots yet"
                    description="Authorized publishers can click 'Generate / Refresh Draft' to save a reproducible report snapshot."
                  />
                ) : (
                  versions.map((ver) => (
                    <div
                      key={ver.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3 text-xs"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold">
                            {ver.periodName} · v{ver.versionNumber}
                          </span>
                          <StatusBadge status={ver.reportStatus} />
                          {ver.isLatest ? <Badge variant="secondary">Latest</Badge> : null}
                          <Badge variant="outline">{ver.reportingTimezone}</Badge>
                        </div>
                        <div className="text-muted-foreground">
                          Generated {formatDateTime(ver.generatedAt)} by {ver.generatedByName}
                          {ver.publishedAt
                            ? ` · Published ${formatDateTime(ver.publishedAt)} by ${ver.publishedByName}`
                            : " · Editable Draft"}
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          size="xs"
                          variant="outline"
                          onClick={() => void handleInspectSnapshot(ver.id)}
                          disabled={busyAction}
                        >
                          View Snapshot
                        </Button>
                        <Button
                          size="xs"
                          variant="outline"
                          render={<a href={`/api/reports/${ver.id}/export`} />}
                        >
                          <DownloadIcon className="mr-1 size-3" />
                          CSV
                        </Button>
                        {overview?.capabilities.canPublishReports &&
                        ver.reportStatus === "DRAFT" ? (
                          <Button
                            size="xs"
                            onClick={() => void handlePublishVersion(ver.id)}
                            disabled={busyAction}
                          >
                            <CheckCircle2Icon className="mr-1 size-3" />
                            Publish
                          </Button>
                        ) : null}
                        {overview?.capabilities.canPublishReports &&
                        ver.reportStatus === "PUBLISHED" &&
                        ver.isLatest ? (
                          <Button
                            size="xs"
                            variant="outline"
                            onClick={() => void handleCreateCorrectionVersion(ver.id)}
                            disabled={busyAction}
                          >
                            <LockIcon className="mr-1 size-3" />
                            New Version (v{ver.versionNumber + 1})
                          </Button>
                        ) : null}
                      </div>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      )}
    </PageContainer>
  );
}
