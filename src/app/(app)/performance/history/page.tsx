"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { PageContainer } from "@/components/layout/page-container";
import { EmptyState } from "@/components/shared/empty-state";
import { LoadingSkeleton } from "@/components/shared/loading-skeleton";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import type { DeveloperKpiDashboardDto } from "@/modules/performance";
import { formatDateTime } from "@/lib/utils";

export default function PerformanceHistoryPage() {
  const [data, setData] = useState<DeveloperKpiDashboardDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const res = await fetch("/api/kpis?includeHistory=true", { cache: "no-store" });
        const json = (await res.json()) as {
          success: boolean;
          data?: DeveloperKpiDashboardDto;
          error?: { message?: string };
        };
        if (cancelled) return;
        if (!res.ok || !json.success || !json.data) {
          setErrorMessage(json.error?.message ?? "Unable to load KPI snapshot history.");
          return;
        }
        setData(json.data);
      } catch {
        if (!cancelled) setErrorMessage("Network error loading KPI snapshot history.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <PageContainer>
      <PageHeader
        title="KPI Calculation & Snapshot History"
        description="Complete versioned history of Developer KPI calculations, distinguishing immutable PUBLISHED snapshots from drafts and INSUFFICIENT_DATA runs."
      />

      {loading ? (
        <LoadingSkeleton rows={4} />
      ) : errorMessage ? (
        <EmptyState title="Unable to load KPI history" description={errorMessage} />
      ) : !data || data.snapshots.length === 0 ? (
        <EmptyState
          title="No KPI calculation history recorded yet"
          description="Historical snapshots and calculation versions appear here after running Developer KPI evaluations."
        />
      ) : (
        <div className="space-y-3">
          {data.snapshots.map((snap) => (
            <Card key={snap.id}>
              <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-2">
                <div>
                  <Link
                    href={`/performance/${snap.employeeId}`}
                    className="text-sm font-semibold hover:text-primary"
                  >
                    {snap.employeeName} — {snap.periodName}
                  </Link>
                  <p className="text-xs text-muted-foreground">
                    {snap.formulaVersionName} v{snap.formulaVersionNumber} · Calc v
                    {snap.calculationVersion} · Calculated {formatDateTime(snap.calculatedAt)}
                    {snap.publishedAt ? ` · Published ${formatDateTime(snap.publishedAt)}` : ""}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {snap.isLatest ? <Badge variant="secondary">Latest</Badge> : null}
                  <StatusBadge status={snap.resultStatus} />
                  <Badge variant="outline" className="font-bold tabular-nums">
                    {snap.finalScore !== null ? `${snap.finalScore}%` : "Insufficient Data"}
                  </Badge>
                </div>
              </CardHeader>
              <CardContent className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
                {snap.metrics.map((m) => (
                  <div key={m.id} className="rounded border bg-muted/30 p-2">
                    <div className="font-medium truncate">{m.metricName}</div>
                    <div className="mt-1 flex justify-between text-muted-foreground">
                      <span>Weight {m.weightSnapshot ?? 0}%</span>
                      <span className="font-semibold text-foreground">{m.normalizedScore}%</span>
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </PageContainer>
  );
}
