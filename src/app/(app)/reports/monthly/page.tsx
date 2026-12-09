"use client";

import { useState } from "react";
import { DownloadIcon } from "lucide-react";
import { toast } from "sonner";
import { MetricCard } from "@/components/dashboard/metric-card";
import { PageContainer } from "@/components/layout/page-container";
import { FilterToolbar } from "@/components/shared/filter-toolbar";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { EMPLOYEE_PERFORMANCE, MONTHLY_REPORTS, getMemberById } from "@/data";
import { formatCurrency } from "@/lib/utils";

export default function MonthlyReportsPage() {
  const [selectedId, setSelectedId] = useState(MONTHLY_REPORTS[0].id);
  const report = MONTHLY_REPORTS.find((r) => r.id === selectedId) ?? MONTHLY_REPORTS[0];
  const ops = report.sameMonthOperational;
  const cohort = report.cohortConversion;

  return (
    <PageContainer>
      <PageHeader
        title="Monthly Executive Reports"
        description="Operational throughput and cohort conversion analytics across queries, project launches, deliveries, cancellations, and employee KPIs."
        badge={
          <div className="flex items-center gap-1.5">
            <Badge variant="outline">Version v{report.versionNumber}</Badge>
            <StatusBadge status={report.status} />
          </div>
        }
        actions={
          <Button
            size="sm"
            variant="outline"
            onClick={() => toast.info("Static UI prototype — PDF/Excel export will be wired in Phase 2.")}
          >
            <DownloadIcon className="mr-1.5 size-3.5" />
            Export Report UI
          </Button>
        }
      />

      <FilterToolbar>
        <Select value={selectedId} onValueChange={(v) => v && setSelectedId(v)}>
          <SelectTrigger className="w-64">
            <SelectValue>
              {report.periodName} (v{report.versionNumber} · {report.status})
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            {MONTHLY_REPORTS.map((r) => (
              <SelectItem key={r.id} value={r.id}>
                {r.periodName} (v{r.versionNumber} · {r.status})
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </FilterToolbar>

      {/* Section 1: Same-Month Operational Metrics */}
      <section className="space-y-3">
        <div>
          <h2 className="text-base font-semibold">Same-Month Operational Activity ({report.periodName})</h2>
          <p className="text-xs text-muted-foreground">
            Events occurring within the selected calendar month regardless of original lead cohort.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <MetricCard title="Total Queries Received" value={ops.totalQueriesReceived} tone="primary" />
          <MetricCard title="Assigned Queries" value={ops.assignedQueries} tone="info" />
          <MetricCard title="Qualified Queries" value={ops.qualifiedQueries} tone="info" />
          <MetricCard title="Projects Launched" value={ops.projectsLaunched} tone="primary" />
          <MetricCard title="Projects Delivered" value={ops.projectsDelivered} tone="success" />
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard title="Projects Cancelled" value={ops.projectsCancelled} tone="danger" />
          <MetricCard
            title="Refund Amount"
            value={formatCurrency(ops.refundAmountUsd, "USD")}
            tone="warning"
          />
          <MetricCard title="Avg Delivery Duration" value={`${ops.avgDeliveryDays} days`} />
          <MetricCard
            title="Same-Month Query-to-Launch"
            value={`${ops.queryToLaunchRatioPercent}%`}
            tone="primary"
          />
        </div>
      </section>

      {/* Section 2: Cohort Conversion */}
      <Card className="border-primary/25 bg-primary/[0.02]">
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="text-base">
                Cohort Conversion ({cohort.cohortMonthLabel})
              </CardTitle>
              <CardDescription>
                Tracks downstream deals, launches, and deliveries originating strictly from a single
                intake query cohort — distinct from same-month operational totals.
              </CardDescription>
            </div>
            <Badge variant="outline">Cohort Tracking</Badge>
          </div>
        </CardHeader>
        <CardContent className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-5">
          <div>
            <div className="text-xs text-muted-foreground">Queries in Cohort</div>
            <div className="text-lg font-bold tabular-nums">{cohort.queriesInCohort}</div>
          </div>
          <div>
            <div className="text-xs text-muted-foreground">Won Deals</div>
            <div className="text-lg font-bold tabular-nums">{cohort.wonFromCohort}</div>
          </div>
          <div>
            <div className="text-xs text-muted-foreground">Launched Projects</div>
            <div className="text-lg font-bold tabular-nums">{cohort.launchedFromCohort}</div>
          </div>
          <div>
            <div className="text-xs text-muted-foreground">Delivered</div>
            <div className="text-lg font-bold tabular-nums">{cohort.deliveredFromCohort}</div>
          </div>
          <div>
            <div className="text-xs text-muted-foreground">Cohort Launch Ratio</div>
            <div className="text-lg font-bold tabular-nums text-primary">
              {cohort.cohortLaunchRatePercent}%
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Service-wise, Lead Source-wise, Cancellation Reasons */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Service-wise Performance</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            {report.servicePerformance.map((sp) => (
              <div key={sp.service} className="space-y-1 rounded border p-2.5">
                <div className="flex justify-between font-semibold">
                  <span>{sp.service}</span>
                  <span>{formatCurrency(sp.revenueUsd)}</span>
                </div>
                <div className="flex justify-between text-muted-foreground">
                  <span>{sp.projectsCount} projects</span>
                  <span>{sp.onTimeRatePercent}% on-time</span>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Lead Source Performance</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            {report.leadSourcePerformance.map((ls) => (
              <div key={ls.source} className="space-y-1 rounded border p-2.5">
                <div className="flex justify-between font-semibold">
                  <span>{ls.source}</span>
                  <span>{ls.conversionRatePercent}% won</span>
                </div>
                <div className="flex justify-between text-muted-foreground">
                  <span>{ls.queries} queries</span>
                  <span>{ls.wonDeals} won deals</span>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Cancellation Reasons</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            {report.cancellationReasons.map((cr) => (
              <div key={cr.reason} className="space-y-1 rounded border p-2.5">
                <div className="font-semibold">{cr.reason}</div>
                <div className="flex justify-between text-muted-foreground">
                  <span>{cr.count} case(s)</span>
                  <span>Refund: {formatCurrency(cr.refundUsd)}</span>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      {/* Employee Performance Summary */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Employee Performance Snapshot</CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {EMPLOYEE_PERFORMANCE.map((ep) => (
            <div key={ep.employeeId} className="flex items-center justify-between rounded-lg border p-3 text-xs">
              <div>
                <div className="font-semibold">{getMemberById(ep.employeeId)?.name}</div>
                <div className="text-muted-foreground">{ep.roleLabel}</div>
              </div>
              <div className="text-right">
                <div className="font-bold tabular-nums">
                  {ep.finalScore !== null ? `${ep.finalScore}%` : "Insufficient Data"}
                </div>
                <StatusBadge status={ep.resultStatus} />
              </div>
            </div>
          ))}
        </CardContent>
      </Card>
    </PageContainer>
  );
}
