"use client";

import { useEffect, useState } from "react";
import { PageContainer } from "@/components/layout/page-container";
import { EmptyState } from "@/components/shared/empty-state";
import { LoadingSkeleton } from "@/components/shared/loading-skeleton";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { KpiFormulaVersionDto } from "@/modules/performance";

export default function KpiOverviewPage() {
  const [formulas, setFormulas] = useState<KpiFormulaVersionDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const res = await fetch("/api/kpis/formulas", { cache: "no-store" });
        const json = (await res.json()) as {
          success: boolean;
          data?: KpiFormulaVersionDto[];
          error?: { message?: string };
        };
        if (cancelled) return;
        if (!res.ok || !json.success || !json.data) {
          setErrorMessage(json.error?.message ?? "Unable to load KPI formula definitions.");
          return;
        }
        setFormulas(json.data);
      } catch {
        if (!cancelled) setErrorMessage("Network error loading KPI formulas.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  const activeDeveloperFormula = formulas.find(
    (f) => f.status === "ACTIVE" && f.metrics.some((m) => m.roleCode === "DEVELOPER"),
  );
  const provisionalFormulas = formulas.filter((f) => f.id !== activeDeveloperFormula?.id);

  return (
    <PageContainer>
      <PageHeader
        title="Role-Based KPI Framework"
        description="Live database KPI formula versions: active approved Developer weights (100%) and provisional non-configured templates for PM and Sales roles."
      />

      {loading ? (
        <LoadingSkeleton rows={4} />
      ) : errorMessage ? (
        <EmptyState title="Unable to load KPI formulas" description={errorMessage} />
      ) : (
        <>
          {activeDeveloperFormula ? (
            <Card>
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <CardTitle className="text-base">
                      {activeDeveloperFormula.versionName} (v{activeDeveloperFormula.versionNumber})
                    </CardTitle>
                    <CardDescription>
                      Effective from {activeDeveloperFormula.effectiveFrom} · Total weight validates to 100%
                    </CardDescription>
                  </div>
                  <StatusBadge status={activeDeveloperFormula.status} />
                </div>
              </CardHeader>
              <CardContent className="space-y-3">
                {activeDeveloperFormula.metrics.map((item) => (
                  <div
                    key={item.id}
                    className="flex flex-col gap-2 rounded-lg border p-3 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div>
                      <div className="text-sm font-semibold">{item.metricName}</div>
                      <p className="text-xs text-muted-foreground">{item.calculationDescription}</p>
                    </div>
                    <Badge variant="secondary" className="w-fit text-sm font-bold tabular-nums">
                      {item.weight ?? 0}%
                    </Badge>
                  </div>
                ))}
              </CardContent>
            </Card>
          ) : null}

          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {provisionalFormulas.map((formula) => (
              <Card key={formula.id}>
                <CardHeader className="pb-2">
                  <StatusBadge status={formula.status} />
                  <CardTitle className="text-sm">{formula.versionName}</CardTitle>
                  <CardDescription className="text-xs">
                    Provisional configuration — final scores are blocked until explicitly configured &amp; activated.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-2 text-xs text-muted-foreground">
                  {formula.metrics.map((m) => (
                    <div key={m.id} className="rounded bg-muted/40 px-2.5 py-1.5 text-foreground">
                      <div className="font-medium">{m.metricName}</div>
                      <p className="text-[11px] text-muted-foreground">{m.calculationDescription}</p>
                    </div>
                  ))}
                </CardContent>
              </Card>
            ))}
          </div>
        </>
      )}
    </PageContainer>
  );
}
