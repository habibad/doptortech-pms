"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { MetricCard } from "@/components/dashboard/metric-card";
import { PageContainer } from "@/components/layout/page-container";
import { EmptyState } from "@/components/shared/empty-state";
import { LoadingSkeleton } from "@/components/shared/loading-skeleton";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatCurrency, formatDateTime } from "@/lib/utils";
import {
  formatPctOrNa,
  getDefaultMonthKey,
  ReportFilterBar,
} from "@/modules/reports/components/report-toolbar";
import type { SalesCrmReportDto } from "@/modules/reports/types/report.types";

export default function SalesReportsPage() {
  const [month, setMonth] = useState<string>(getDefaultMonthKey);
  const [timezone, setTimezone] = useState<string>("Asia/Dhaka");
  const [report, setReport] = useState<SalesCrmReportDto | null>(null);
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
        const res = await fetch(`/api/reports/sales?${qs}`, { cache: "no-store" });
        const json = (await res.json()) as {
          success: boolean;
          data?: SalesCrmReportDto;
          error?: { message?: string };
        };
        if (cancelled) return;
        if (!res.ok || !json.success || !json.data) {
          setErrorMessage(json.error?.message ?? "Unable to load Sales & CRM reports.");
          return;
        }
        setReport(json.data);
      } catch {
        if (!cancelled) setErrorMessage("Network error loading Sales & CRM reports.");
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
        title="Sales & CRM Reports"
        description="Lead source conversion, service pipeline, proposal versions, Sales Member workload, and monthly sales trends."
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
          title="Sales report unavailable"
          description={errorMessage ?? "Verify your reporting permissions."}
          action={
            <Button size="sm" variant="outline" onClick={reload}>
              Retry
            </Button>
          }
        />
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <MetricCard
              title="Queries Received"
              value={report.summary.totalQueriesReceived}
              subtitle={`${report.summary.assignedQueriesInPeriod} assigned · ${report.summary.qualifiedQueriesInPeriod} qualified`}
              tone="primary"
            />
            <MetricCard
              title="Proposals Created"
              value={report.summary.proposalsCreated}
              subtitle={`${report.summary.proposalVersionsCount} revisions · ${report.summary.proposalsAccepted} accepted`}
              tone="info"
            />
            <MetricCard
              title="Confirmed / Lost Deals"
              value={`${report.summary.confirmedDeals} / ${report.summary.lostDeals}`}
              subtitle={formatCurrency(report.summary.confirmedDealValue, report.window.currency)}
              tone="success"
            />
            <MetricCard
              title="Operational Deal Ratio"
              value={formatPctOrNa(report.summary.operationalConversionPercent)}
              subtitle="Deals confirmed / queries received in period"
              tone="warning"
            />
            <MetricCard
              title="Cohort Conversion"
              value={formatPctOrNa(report.summary.cohortConversionPercent)}
              subtitle={`${report.summary.cohortWonCount} won from ${report.summary.cohortQueriesCount} cohort queries`}
              tone="primary"
            />
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Queries &amp; Conversion by Lead Source</CardTitle>
                <CardDescription>Source-wise Cohort vs Same-Period Operational conversion</CardDescription>
              </CardHeader>
              <CardContent className="space-y-2 text-xs">
                {report.byLeadSource.length === 0 ? (
                  <p className="text-muted-foreground">No lead source records in selected period.</p>
                ) : (
                  report.byLeadSource.map((ls) => (
                    <div key={ls.leadSourceId} className="rounded border p-2.5">
                      <div className="flex justify-between font-semibold">
                        <span>{ls.leadSourceName}</span>
                        <span>{formatCurrency(ls.confirmedBudget, report.window.currency)}</span>
                      </div>
                      <div className="mt-1 flex justify-between text-muted-foreground">
                        <span>
                          {ls.queriesCount} queries · {ls.qualifiedCount} qualified · {ls.confirmedDealsCount} won
                          {typeof ls.projectsLaunchedCount === "number"
                            ? ` · ${ls.projectsLaunchedCount} projects`
                            : ""}
                        </span>
                        <span>
                          Cohort: {formatPctOrNa(ls.cohortConversionPercent)} · Op:{" "}
                          {formatPctOrNa(ls.operationalConversionPercent)}
                        </span>
                      </div>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">Query Status Distribution &amp; Service Pipeline</CardTitle>
                <CardDescription>
                  Est. inquiry pipeline: {formatCurrency(report.summary.estimatedPipelineValue, report.window.currency)}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                <div className="flex flex-wrap gap-2">
                  {report.byStatus.length === 0 ? (
                    <span className="text-muted-foreground">No queries in period.</span>
                  ) : (
                    report.byStatus.map((st) => (
                      <Badge key={st.status} variant="outline">
                        {st.status}: {st.count}
                      </Badge>
                    ))
                  )}
                </div>
                <div className="space-y-2 pt-2">
                  {report.byService.map((svc) => (
                    <div key={svc.serviceId} className="flex justify-between rounded border p-2">
                      <span className="font-medium">{svc.serviceName}</span>
                      <span className="text-muted-foreground">
                        {svc.queriesCount} queries · {svc.confirmedDealsCount} won (
                        {formatPctOrNa(svc.cohortDealConversionPercent)})
                      </span>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Sales Member Workload &amp; Activity</CardTitle>
              </CardHeader>
              <CardContent className="overflow-x-auto">
                {report.bySalesMember.length === 0 ? (
                  <p className="text-xs text-muted-foreground">No active sales members found.</p>
                ) : (
                  <table className="w-full text-left text-xs">
                    <thead className="border-b text-muted-foreground">
                      <tr>
                        <th className="py-2 pr-3">Sales Member</th>
                        <th className="py-2 pr-3">Assigned</th>
                        <th className="py-2 pr-3">Activities</th>
                        <th className="py-2 pr-3">Proposals</th>
                        <th className="py-2">Won Deals</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {report.bySalesMember.map((sm) => (
                        <tr key={sm.employeeId}>
                          <td className="py-2 pr-3 font-medium">{sm.employeeName}</td>
                          <td className="py-2 pr-3 tabular-nums">{sm.assignedQueriesCount}</td>
                          <td className="py-2 pr-3 tabular-nums">
                            {sm.activitiesLoggedCount + sm.clientInteractionsCount}
                          </td>
                          <td className="py-2 pr-3 tabular-nums">{sm.proposalsCreatedCount}</td>
                          <td className="py-2 font-semibold tabular-nums">
                            {sm.confirmedDealsCount} ({formatCurrency(sm.confirmedDealValue, report.window.currency)})
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">Monthly Sales Pipeline Trends</CardTitle>
                <CardDescription>Grouped in {report.window.reportingTimezone}</CardDescription>
              </CardHeader>
              <CardContent className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b text-muted-foreground">
                    <tr>
                      <th className="py-2 pr-3">Month</th>
                      <th className="py-2 pr-3">Queries</th>
                      <th className="py-2 pr-3">Qualified</th>
                      <th className="py-2 pr-3">Won / Lost</th>
                      <th className="py-2">Revenue</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {report.monthlyTrends.map((t) => (
                      <tr key={t.monthKey}>
                        <td className="py-2 pr-3 font-mono">{t.monthKey}</td>
                        <td className="py-2 pr-3 tabular-nums">{t.queriesReceived}</td>
                        <td className="py-2 pr-3 tabular-nums">{t.qualifiedQueries}</td>
                        <td className="py-2 pr-3 tabular-nums">
                          {t.confirmedDeals} / {t.lostDeals}
                        </td>
                        <td className="py-2 font-semibold tabular-nums">
                          {formatCurrency(t.confirmedBudget, report.window.currency)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Fiverr &amp; Upwork Profile Tracking</CardTitle>
              <CardDescription>
                Profile-level breakdown of incoming client queries, confirmed deals, launched projects, and revenue
              </CardDescription>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              {(report.byLeadSourceProfile ?? []).length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  No Fiverr or Upwork queries/deals recorded in this period.
                </p>
              ) : (
                <table className="w-full text-left text-xs">
                  <thead className="border-b text-muted-foreground">
                    <tr>
                      <th className="py-2 pr-3">Source</th>
                      <th className="py-2 pr-3">Profile Name</th>
                      <th className="py-2 pr-3">Queries</th>
                      <th className="py-2 pr-3">Qualified</th>
                      <th className="py-2 pr-3">Won Deals</th>
                      <th className="py-2 pr-3">Projects Launched</th>
                      <th className="py-2 pr-3">Revenue</th>
                      <th className="py-2">Conv. (Cohort / Op)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {(report.byLeadSourceProfile ?? []).map((row) => (
                      <tr key={`${row.leadSourceId}:${row.profileName}`}>
                        <td className="py-2 pr-3">
                          <Badge variant="outline">{row.leadSourceName}</Badge>
                        </td>
                        <td className="py-2 pr-3 font-medium">{row.profileName}</td>
                        <td className="py-2 pr-3 tabular-nums">{row.queriesCount}</td>
                        <td className="py-2 pr-3 tabular-nums">{row.qualifiedCount}</td>
                        <td className="py-2 pr-3 font-semibold tabular-nums">
                          {row.confirmedDealsCount}
                        </td>
                        <td className="py-2 pr-3 tabular-nums">{row.projectsLaunchedCount}</td>
                        <td className="py-2 pr-3 font-semibold tabular-nums">
                          {formatCurrency(row.confirmedBudget, report.window.currency)}
                        </td>
                        <td className="py-2 tabular-nums text-muted-foreground">
                          {formatPctOrNa(row.cohortConversionPercent)} /{" "}
                          {formatPctOrNa(row.operationalConversionPercent)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Deals Closed in Period ({report.recentDeals.length})</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-xs">
              {report.recentDeals.length === 0 ? (
                <p className="text-muted-foreground">No deals confirmed or lost during this period.</p>
              ) : (
                report.recentDeals.map((deal) => (
                  <Link
                    key={deal.id}
                    href={`/sales/deals/${deal.id}`}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 hover:bg-muted/40"
                  >
                    <div>
                      <div className="font-mono font-semibold text-primary">
                        {deal.dealCode} · {deal.queryCode}
                      </div>
                      <div className="font-medium">{deal.clientName}</div>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="text-muted-foreground">{formatDateTime(deal.eventAt)}</span>
                      <span className="font-semibold tabular-nums">
                        {formatCurrency(deal.confirmedBudget, deal.currency)}
                      </span>
                      <StatusBadge status={deal.status} />
                    </div>
                  </Link>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </PageContainer>
  );
}
