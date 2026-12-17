"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { LockIcon } from "lucide-react";
import { PageContainer } from "@/components/layout/page-container";
import { EmptyState } from "@/components/shared/empty-state";
import { LoadingSkeleton } from "@/components/shared/loading-skeleton";
import { PageHeader } from "@/components/shared/page-header";
import { ProgressIndicator } from "@/components/shared/progress-indicator";
import { StatusBadge } from "@/components/shared/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatCurrency, formatDateTime } from "@/lib/utils";
import {
  getDefaultMonthKey,
  ReportFilterBar,
} from "@/modules/reports/components/report-toolbar";
import type { EmployeePerformanceReportDto } from "@/modules/reports/types/report.types";

export default function EmployeeReportsPage() {
  const [month, setMonth] = useState<string>(getDefaultMonthKey);
  const [timezone, setTimezone] = useState<string>("Asia/Dhaka");
  const [report, setReport] = useState<EmployeePerformanceReportDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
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
        const res = await fetch(`/api/reports/performance?${qs}`, { cache: "no-store" });
        const json = (await res.json()) as {
          success: boolean;
          data?: EmployeePerformanceReportDto;
          error?: { message?: string };
        };
        if (cancelled) return;
        if (!res.ok || !json.success || !json.data) {
          setErrorMessage(json.error?.message ?? "Unable to load employee performance reports.");
          return;
        }
        setReport(json.data);
      } catch {
        if (!cancelled) setErrorMessage("Network error loading employee performance reports.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [month, timezone, reloadNonce]);

  return (
    <PageContainer>
      <PageHeader
        title="Employee Performance Reports"
        description="Official reporting derived from immutable published Developer KPI snapshots (40/25/20/15) and RBAC-scoped operational workload."
      />

      <ReportFilterBar
        month={month}
        onMonthChange={setMonth}
        timezone={timezone}
        onTimezoneChange={setTimezone}
        onRefresh={reload}
        loading={loading}
        windowInfo={report?.window}
      />

      {loading ? (
        <LoadingSkeleton rows={6} />
      ) : errorMessage || !report ? (
        <EmptyState
          title="Employee performance report unavailable"
          description={errorMessage ?? "Verify your reporting permissions."}
          action={
            <Button size="sm" variant="outline" onClick={reload}>
              Retry
            </Button>
          }
        />
      ) : (
        <div className="space-y-6">
          {/* Approved Formula Governance Banner */}
          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle className="text-base">
                    {report.approvedDeveloperFormula.versionName} (v
                    {report.approvedDeveloperFormula.versionNumber})
                  </CardTitle>
                  <CardDescription>
                    Official Developer KPI weights — strictly four approved weighted metrics; client scope requests are excluded from rework penalties.
                  </CardDescription>
                </div>
                <StatusBadge status={report.approvedDeveloperFormula.status} />
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {report.approvedDeveloperFormula.metrics.map((m) => (
                  <div key={m.metricCode} className="rounded border p-3 text-xs">
                    <div className="font-semibold">{m.metricName}</div>
                    <div className="mt-1 text-lg font-bold tabular-nums text-primary">
                      {m.weight ?? 0}%
                    </div>
                  </div>
                ))}
              </div>
              <div className="flex flex-wrap gap-2 text-[11px] text-muted-foreground">
                {report.unconfiguredRoleFormulas.map((u) => (
                  <Badge key={u.roleCode} variant="outline">
                    {u.roleCode}: {u.status}
                  </Badge>
                ))}
              </div>
            </CardContent>
          </Card>

          {/* Developer Published KPIs */}
          {report.canViewDeveloperKpis ? (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">
                  Published Developer KPI Snapshots ({report.developerKpis.length})
                </CardTitle>
                <CardDescription>
                  Historical published snapshots remain immutable; employees with zero eligible work display Insufficient Data separately from 0%.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {report.developerKpis.length === 0 ? (
                  <EmptyState
                    title="No published Developer KPI snapshots in this period"
                    description="Calculate and publish Developer KPI snapshots in Employee Performance before viewing official monthly comparisons."
                    action={
                      <Button size="sm" variant="outline" render={<Link href="/performance" />}>
                        Open KPI Dashboard
                      </Button>
                    }
                  />
                ) : (
                  report.developerKpis.map((rec) => (
                    <Link
                      key={rec.snapshotId}
                      href={`/performance/${rec.employeeId}`}
                      className="block rounded-lg border p-3.5 hover:bg-muted/40"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <div className="flex items-center gap-2 text-sm font-semibold">
                            <span>{rec.employeeName}</span>
                            <StatusBadge status={rec.resultStatus} />
                            {rec.resultStatus === "PUBLISHED" ? (
                              <Badge variant="outline" className="gap-1 text-[10px]">
                                <LockIcon className="size-2.5" />
                                Published v{rec.calculationVersion}
                              </Badge>
                            ) : null}
                          </div>
                          <div className="text-xs text-muted-foreground">
                            {rec.designation} · {rec.departmentName} · {rec.periodName} (
                            {rec.formulaVersionName})
                            {rec.publishedAt ? ` · Published ${formatDateTime(rec.publishedAt)}` : ""}
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="text-lg font-bold tabular-nums">
                            {rec.finalScore !== null ? `${rec.finalScore}%` : "Insufficient Data"}
                          </div>
                        </div>
                      </div>
                      {rec.finalScore !== null ? (
                        <div className="mt-2 space-y-2">
                          <ProgressIndicator value={rec.finalScore} showPercent={false} />
                          <div className="grid grid-cols-2 gap-2 text-[11px] sm:grid-cols-4">
                            {rec.metrics.map((m) => (
                              <div key={m.metricCode} className="rounded bg-muted/50 px-2 py-1">
                                <span className="text-muted-foreground">{m.metricName}: </span>
                                <span className="font-semibold tabular-nums">{m.normalizedScore}%</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      ) : null}
                    </Link>
                  ))
                )}
              </CardContent>
            </Card>
          ) : null}

          {/* Sales Operational Workload (NOT_CONFIGURED KPI notice preserved) */}
          {report.canViewSalesWorkload ? (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">
                  Sales Team Operational Activity ({report.salesWorkload.length})
                </CardTitle>
                <CardDescription>
                  Raw sales activity and deal metrics — Sales Manager / Sales Member KPI formulas remain NOT_CONFIGURED.
                </CardDescription>
              </CardHeader>
              <CardContent className="overflow-x-auto">
                {report.salesWorkload.length === 0 ? (
                  <p className="text-xs text-muted-foreground">No active sales staff found.</p>
                ) : (
                  <table className="w-full text-left text-xs">
                    <thead className="border-b text-muted-foreground">
                      <tr>
                        <th className="py-2 pr-3">Employee</th>
                        <th className="py-2 pr-3">Assigned Queries</th>
                        <th className="py-2 pr-3">Confirmed Deals</th>
                        <th className="py-2 pr-3">Interactions</th>
                        <th className="py-2 pr-3">Handovers</th>
                        <th className="py-2">KPI Formula</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {report.salesWorkload.map((sw) => (
                        <tr key={sw.employeeId}>
                          <td className="py-2 pr-3">
                            <div className="font-semibold">{sw.employeeName}</div>
                            <div className="text-[11px] text-muted-foreground">{sw.designation}</div>
                          </td>
                          <td className="py-2 pr-3 tabular-nums">{sw.assignedQueriesCount}</td>
                          <td className="py-2 pr-3 tabular-nums">
                            {sw.confirmedDealsCount} (
                            {formatCurrency(sw.confirmedDealValue, report.window.currency)})
                          </td>
                          <td className="py-2 pr-3 tabular-nums">{sw.clientInteractionsCount}</td>
                          <td className="py-2 pr-3 tabular-nums">{sw.submittedHandoversCount}</td>
                          <td className="py-2">
                            <Badge variant="outline">{sw.formulaStatus}</Badge>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </CardContent>
            </Card>
          ) : null}
        </div>
      )}
    </PageContainer>
  );
}
