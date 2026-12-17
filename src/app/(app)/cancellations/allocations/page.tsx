"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { PageContainer } from "@/components/layout/page-container";
import { EmptyState } from "@/components/shared/empty-state";
import { LoadingSkeleton } from "@/components/shared/loading-skeleton";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card";
import type { CancellationSummaryDto } from "@/modules/cancellations";

export default function ResponsibilityAllocationsOverviewPage() {
  const [items, setItems] = useState<CancellationSummaryDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const res = await fetch("/api/cancellations?pageSize=50", { cache: "no-store" });
        const json = (await res.json()) as {
          success: boolean;
          data?: { items: CancellationSummaryDto[] };
          error?: { message?: string };
        };
        if (cancelled) return;
        if (!res.ok || !json.success || !json.data) {
          setErrorMessage(json.error?.message ?? "Unable to load responsibility allocations.");
          return;
        }
        setItems(json.data.items);
      } catch {
        if (!cancelled) setErrorMessage("Network error loading responsibility allocations.");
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
        title="Responsibility Allocation Governance"
        description="Employee-wise responsibility attribution for cancelled projects. Totals must validate to 100% and require Admin / CEO approval. Attribution impacts KPI scoring only — never salary deductions."
      />

      {loading ? (
        <LoadingSkeleton rows={4} />
      ) : errorMessage ? (
        <EmptyState title="Unable to load allocations" description={errorMessage} />
      ) : items.length === 0 ? (
        <EmptyState
          title="No cancellation allocations recorded"
          description="Responsibility attributions appear here once project cancellation requests are created."
        />
      ) : (
        <div className="space-y-4">
          {items.map((cancel) => {
            const total = Number(cancel.totalResponsibilityShare);
            const isTotalValid = Math.round(total * 100) === 10_000;

            return (
              <Card key={cancel.id}>
                <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-2">
                  <div>
                    <Link
                      href={`/cancellations/${cancel.id}`}
                      className="font-mono text-sm font-semibold text-primary hover:underline"
                    >
                      {cancel.cancellationCode} — {cancel.projectTitle}
                    </Link>
                    <CardDescription>
                      {cancel.projectCode} · {cancel.reasonName}
                    </CardDescription>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant={isTotalValid ? "default" : "destructive"}>
                      Total: {total}%
                    </Badge>
                    <StatusBadge status={cancel.approvalStatus} />
                  </div>
                </CardHeader>
                <CardContent className="space-y-2">
                  {cancel.allocations.length === 0 ? (
                    <p className="text-xs text-muted-foreground">
                      No employee allocations submitted yet. Open the case to allocate 100% before approval.
                    </p>
                  ) : (
                    cancel.allocations.map((alloc) => (
                      <div
                        key={alloc.id}
                        className="flex flex-col gap-1 rounded-md border p-2.5 text-xs sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div>
                          <span className="font-semibold">{alloc.employeeName}</span>{" "}
                          <span className="text-muted-foreground">({alloc.designation})</span>
                          <p className="text-muted-foreground">{alloc.justification}</p>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <Badge variant="secondary" className="tabular-nums">
                            {alloc.responsibilityShare}%
                          </Badge>
                          <StatusBadge status={alloc.status} />
                        </div>
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </PageContainer>
  );
}
