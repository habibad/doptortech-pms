"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { MetricCard } from "@/components/dashboard/metric-card";
import { TaskStatusChart } from "@/components/dashboard/task-status-chart";
import { PageContainer } from "@/components/layout/page-container";
import { EmptyState } from "@/components/shared/empty-state";
import { LoadingSkeleton } from "@/components/shared/loading-skeleton";
import { PageHeader } from "@/components/shared/page-header";
import { ProgressIndicator } from "@/components/shared/progress-indicator";
import { StatusBadge } from "@/components/shared/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatCurrency, formatDate } from "@/lib/utils";
import {
  formatPctOrNa,
  getDefaultMonthKey,
  ReportFilterBar,
} from "@/modules/reports/components/report-toolbar";
import type { ProjectDeliveryReportDto } from "@/modules/reports/types/report.types";

export default function ProjectReportsPage() {
  const [month, setMonth] = useState<string>(getDefaultMonthKey);
  const [timezone, setTimezone] = useState<string>("Asia/Dhaka");
  const [report, setReport] = useState<ProjectDeliveryReportDto | null>(null);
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
        const res = await fetch(`/api/reports/projects?${qs}`, { cache: "no-store" });
        const json = (await res.json()) as {
          success: boolean;
          data?: ProjectDeliveryReportDto;
          error?: { message?: string };
        };
        if (cancelled) return;
        if (!res.ok || !json.success || !json.data) {
          setErrorMessage(json.error?.message ?? "Unable to load project delivery report.");
          return;
        }
        setReport(json.data);
      } catch {
        if (!cancelled) setErrorMessage("Network error loading project delivery report.");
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
        title="Project Delivery Reports"
        description="Portfolio launch/delivery timestamps, weighted task progress, deliverables, overdue backlog, and scope change governance."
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
          title="Project report unavailable"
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
              title="Portfolio Projects"
              value={report.summary.totalPortfolioProjects}
              subtitle={`${report.summary.activeProjectsCount} active · ${report.summary.projectsLaunchedInPeriod} launched in period`}
              tone="primary"
            />
            <MetricCard
              title="Delivered (Confirmed)"
              value={report.summary.projectsDeliveredInPeriod}
              subtitle={
                report.summary.avgDeliveryDurationDays !== null
                  ? `Avg ${report.summary.avgDeliveryDurationDays} days to deliver`
                  : "Confirmed via delivery workflow"
              }
              tone="success"
            />
            <MetricCard
              title="100% Tasks Awaiting Delivery"
              value={report.summary.taskCompletedPendingDeliveryCount}
              subtitle="Completed tasks != Delivered status"
              tone="warning"
            />
            <MetricCard
              title="Deliverables Submitted / Approved"
              value={`${report.summary.deliverablesSubmittedInPeriod} / ${report.summary.deliverablesApprovedInPeriod}`}
              subtitle={`${report.summary.deliverablesRevisionInPeriod} revision required`}
              tone="info"
            />
            <MetricCard
              title="Overdue Leaf Tasks"
              value={report.summary.overdueTasksCount}
              subtitle={`Scope changes: ${report.summary.scopeChangesApprovedInPeriod}/${report.summary.scopeChangesRequestedInPeriod} approved`}
              tone="danger"
            />
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <TaskStatusChart
              distribution={report.taskStatusDistribution.map((d) => ({
                status: d.statusName,
                count: d.count,
              }))}
            />

            <Card>
              <CardHeader>
                <CardTitle className="text-base">Monthly Launch &amp; Delivery Trends</CardTitle>
                <CardDescription>
                  Status distribution:{" "}
                  {report.byStatus.map((s) => `${s.status}: ${s.count}`).join(" · ") || "None"}
                </CardDescription>
              </CardHeader>
              <CardContent className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b text-muted-foreground">
                    <tr>
                      <th className="py-2 pr-3">Month</th>
                      <th className="py-2 pr-3">Launched</th>
                      <th className="py-2 pr-3">Delivered</th>
                      <th className="py-2 pr-3">Cancelled</th>
                      <th className="py-2">Deliverables (App/Sub)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {report.monthlyTrends.map((t) => (
                      <tr key={t.monthKey}>
                        <td className="py-2 pr-3 font-mono">{t.monthKey}</td>
                        <td className="py-2 pr-3 tabular-nums">{t.launchedCount}</td>
                        <td className="py-2 pr-3 font-semibold tabular-nums text-emerald-700">
                          {t.deliveredCount}
                        </td>
                        <td className="py-2 pr-3 tabular-nums text-destructive">{t.cancelledCount}</td>
                        <td className="py-2 tabular-nums">
                          {t.deliverablesApprovedCount} / {t.deliverablesSubmittedCount}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardContent>
            </Card>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">By Project Manager</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-xs">
                {report.byProjectManager.length === 0 ? (
                  <p className="text-muted-foreground">No PM assignments recorded.</p>
                ) : (
                  report.byProjectManager.map((pm) => (
                    <div key={pm.employeeId} className="rounded border p-2.5">
                      <div className="flex justify-between font-semibold">
                        <span>{pm.employeeName}</span>
                        <span>{formatPctOrNa(pm.avgProgressPercent)} avg</span>
                      </div>
                      <div className="text-muted-foreground">
                        {pm.totalProjects} total · {pm.activeProjects} active · {pm.deliveredProjects} delivered
                      </div>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">By Developer Allocation</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-xs">
                {report.byDeveloper.length === 0 ? (
                  <p className="text-muted-foreground">No active developers recorded.</p>
                ) : (
                  report.byDeveloper.map((dev) => (
                    <div key={dev.employeeId} className="rounded border p-2.5">
                      <div className="flex justify-between font-semibold">
                        <span>{dev.employeeName}</span>
                        <span>{dev.assignedProjects} projects</span>
                      </div>
                      <div className="text-muted-foreground">
                        {dev.approvedCompletedTasks}/{dev.assignedLeafTasks} leaf tasks ·{" "}
                        {dev.overdueTasks} overdue · {dev.approvedDeliverables} approved deliv.
                      </div>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">By Service &amp; Sales Manager</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-xs">
                {report.byService.map((svc) => (
                  <div key={svc.serviceId} className="flex justify-between rounded border p-2">
                    <span className="font-medium">{svc.serviceName}</span>
                    <span className="text-muted-foreground">
                      {svc.projectsCount} projects · On-time: {formatPctOrNa(svc.onTimeRatePercent)}
                    </span>
                  </div>
                ))}
                {report.bySalesManager.map((sm) => (
                  <div key={sm.employeeId} className="flex justify-between rounded border p-2">
                    <span className="font-medium">SM: {sm.employeeName}</span>
                    <span className="text-muted-foreground">
                      {sm.totalProjects} projects ({sm.deliveredProjects} delivered)
                    </span>
                  </div>
                ))}
              </CardContent>
            </Card>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Projects by Lead Source</CardTitle>
                <CardDescription>
                  Total portfolio and period-launched projects attributed to each acquisition source
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-2 text-xs">
                {(report.byLeadSource ?? []).length === 0 ? (
                  <p className="text-muted-foreground">No lead source attribution recorded.</p>
                ) : (
                  (report.byLeadSource ?? []).map((ls) => (
                    <div key={ls.leadSourceId} className="rounded border p-2.5">
                      <div className="flex justify-between font-semibold">
                        <span>{ls.leadSourceName}</span>
                        <span>{formatCurrency(ls.totalBudget, report.window.currency)}</span>
                      </div>
                      <div className="mt-1 text-muted-foreground">
                        {ls.totalProjects} total projects ({ls.launchedInPeriod} launched in period) ·{" "}
                        {ls.activeProjects} active · {ls.deliveredProjects} delivered
                      </div>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">Fiverr &amp; Upwork Profile Project Statistics</CardTitle>
                <CardDescription>
                  How many projects came from each Fiverr or Upwork profile across the portfolio
                </CardDescription>
              </CardHeader>
              <CardContent className="overflow-x-auto">
                {(report.byLeadSourceProfile ?? []).length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    No Fiverr or Upwork projects recorded yet.
                  </p>
                ) : (
                  <table className="w-full text-left text-xs">
                    <thead className="border-b text-muted-foreground">
                      <tr>
                        <th className="py-2 pr-3">Source</th>
                        <th className="py-2 pr-3">Profile Name</th>
                        <th className="py-2 pr-3">Projects</th>
                        <th className="py-2 pr-3">In Period</th>
                        <th className="py-2 pr-3">Active / Deliv.</th>
                        <th className="py-2">Budget</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {(report.byLeadSourceProfile ?? []).map((row) => (
                        <tr key={`${row.leadSourceId}:${row.profileName}`}>
                          <td className="py-2 pr-3">
                            <Badge variant="outline">{row.leadSourceName}</Badge>
                          </td>
                          <td className="py-2 pr-3 font-medium">{row.profileName}</td>
                          <td className="py-2 pr-3 font-semibold tabular-nums">
                            {row.totalProjects}
                          </td>
                          <td className="py-2 pr-3 tabular-nums">{row.launchedInPeriod}</td>
                          <td className="py-2 pr-3 tabular-nums">
                            {row.activeProjects} / {row.deliveredProjects}
                          </td>
                          <td className="py-2 font-semibold tabular-nums">
                            {formatCurrency(row.totalBudget, report.window.currency)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                Portfolio Delivery Health ({report.portfolioProjects.length})
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {report.portfolioProjects.length === 0 ? (
                <p className="text-xs text-muted-foreground">No projects found matching filters.</p>
              ) : (
                report.portfolioProjects.map((p) => (
                  <Link
                    key={p.id}
                    href={`/projects/${p.id}`}
                    className="grid grid-cols-1 items-center gap-3 rounded-lg border p-3 hover:bg-muted/40 md:grid-cols-12"
                  >
                    <div className="md:col-span-5">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-primary">
                          {p.projectCode}
                        </span>
                        {p.isOverdue ? <Badge variant="destructive">Overdue</Badge> : null}
                      </div>
                      <div className="text-sm font-medium">{p.title}</div>
                      <div className="text-xs text-muted-foreground">
                        {p.clientName} · PM: {p.projectManagerName}
                        {p.leadSourceName
                          ? ` · ${p.leadSourceName}${p.sourceProfileName ? ` (${p.sourceProfileName})` : ""}`
                          : ""}
                      </div>
                    </div>
                    <div className="md:col-span-2">
                      <StatusBadge status={p.status} />
                    </div>
                    <div className="md:col-span-3">
                      <ProgressIndicator value={p.weightedProgressPercent} />
                    </div>
                    <div className="text-xs text-muted-foreground md:col-span-2 md:text-right">
                      <div>Due {formatDate(p.deadline)}</div>
                      {p.deliveredAt ? (
                        <div className="text-emerald-700">Delivered {formatDate(p.deliveredAt)}</div>
                      ) : null}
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
