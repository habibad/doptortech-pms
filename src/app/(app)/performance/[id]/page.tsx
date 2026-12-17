"use client";

import Link from "next/link";
import { Suspense, use, useCallback, useEffect, useState } from "react";
import { ArrowLeftIcon, CheckCircle2Icon, LockIcon } from "lucide-react";
import { toast } from "sonner";
import { PageContainer } from "@/components/layout/page-container";
import { EmptyState } from "@/components/shared/empty-state";
import { LoadingSkeleton } from "@/components/shared/loading-skeleton";
import { PageHeader } from "@/components/shared/page-header";
import { ProgressIndicator } from "@/components/shared/progress-indicator";
import { StatusBadge } from "@/components/shared/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { DeveloperKpiSnapshotDto } from "@/modules/performance";
import { formatDate, formatDateTime } from "@/lib/utils";

interface EmployeeKpiDetailResponse {
  employee: {
    id: string;
    name: string;
    email: string;
    designation: string;
    departmentName: string;
    roles: Array<{ code: string; name: string }>;
  };
  snapshots: DeveloperKpiSnapshotDto[];
  projectAssignments: Array<{
    id: string;
    projectId: string;
    projectCode: string;
    projectTitle: string;
    projectStatus: string;
    assignmentRole: string;
    assignedAt: string;
    endedAt: string | null;
  }>;
  approvedCancellationAttributions: Array<{
    id: string;
    cancellationId: string;
    cancellationCode: string;
    projectId: string;
    projectCode: string;
    projectTitle: string;
    responsibilityShare: string;
    justification: string;
    reviewedAt: string | null;
  }>;
  canManageKpis: boolean;
}

function EmployeePerformanceDetailContent({ employeeId }: { employeeId: string }) {
  const [detail, setDetail] = useState<EmployeeKpiDetailResponse | null>(null);
  const [selectedSnapshotId, setSelectedSnapshotId] = useState("");
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  const reload = useCallback(() => {
    setReloadNonce((n) => n + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const res = await fetch(`/api/kpis/employees/${employeeId}`, { cache: "no-store" });
        const json = (await res.json()) as {
          success: boolean;
          data?: EmployeeKpiDetailResponse;
          error?: { message?: string };
        };
        if (cancelled) return;
        if (!res.ok || !json.success || !json.data) {
          setErrorMessage(json.error?.message ?? "Unable to load employee KPI details.");
          return;
        }
        setDetail(json.data);
        setSelectedSnapshotId((prev) => prev || json.data!.snapshots[0]?.id || "");
      } catch {
        if (!cancelled) setErrorMessage("Network error loading employee KPI details.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [employeeId, reloadNonce]);

  async function handlePublish(snapshotId: string) {
    try {
      const res = await fetch(`/api/kpis/${snapshotId}/publish`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const json = (await res.json()) as { success: boolean; error?: { message?: string } };
      if (!res.ok || !json.success) {
        toast.error(json.error?.message ?? "Failed to publish KPI snapshot.");
        return;
      }
      toast.success("KPI snapshot published and permanently locked.");
      window.dispatchEvent(new CustomEvent("doptortech:notifications-changed"));
      reload();
    } catch {
      toast.error("Network error publishing snapshot.");
    }
  }

  if (loading) {
    return (
      <PageContainer>
        <LoadingSkeleton rows={5} />
      </PageContainer>
    );
  }

  if (errorMessage || !detail) {
    return (
      <PageContainer>
        <EmptyState
          title="Employee KPI Unavailable"
          description={errorMessage ?? "Unable to display employee KPI breakdown."}
          action={
            <Button variant="outline" render={<Link href="/performance" />}>
              Back to Employee Performance
            </Button>
          }
        />
      </PageContainer>
    );
  }

  const activeSnapshot =
    detail.snapshots.find((s) => s.id === selectedSnapshotId) ?? detail.snapshots[0] ?? null;
  const evidence = (activeSnapshot?.calculationEvidence ?? {}) as Record<string, unknown>;

  return (
    <PageContainer>
      <div className="mb-2">
        <Link
          href="/performance"
          className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeftIcon className="size-3.5" />
          Back to Employee Performance
        </Link>
      </div>

      <PageHeader
        title={`${detail.employee.name} — KPI Breakdown`}
        description={`${detail.employee.designation} · ${detail.employee.departmentName}`}
        badge={activeSnapshot ? <StatusBadge status={activeSnapshot.resultStatus} /> : undefined}
        actions={
          detail.canManageKpis && activeSnapshot?.resultStatus === "CALCULATED" ? (
            <Button size="sm" onClick={() => void handlePublish(activeSnapshot.id)}>
              <CheckCircle2Icon className="mr-1.5 size-4" />
              Publish Snapshot
            </Button>
          ) : activeSnapshot?.resultStatus === "PUBLISHED" ? (
            <Badge variant="secondary" className="gap-1">
              <LockIcon className="size-3" />
              Immutable Published Snapshot
            </Badge>
          ) : undefined
        }
      />

      {detail.snapshots.length === 0 ? (
        <EmptyState
          title="Insufficient Data / No Snapshots Calculated"
          description="No KPI calculations have been generated for this employee yet."
        />
      ) : activeSnapshot ? (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <select
              value={activeSnapshot.id}
              onChange={(e) => setSelectedSnapshotId(e.target.value)}
              className="h-9 rounded-md border border-input bg-background px-3 text-xs text-foreground"
              aria-label="Select KPI snapshot version"
            >
              {detail.snapshots.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.periodName} · Calc v{s.calculationVersion} ({s.resultStatus})
                </option>
              ))}
            </select>
            <span className="text-xs text-muted-foreground">
              Calculated {formatDateTime(activeSnapshot.calculatedAt)}
              {activeSnapshot.publishedAt
                ? ` · Published ${formatDateTime(activeSnapshot.publishedAt)}`
                : " · Draft (Unpublished)"}
            </span>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
            <Card>
              <CardContent className="p-4">
                <div className="text-xs text-muted-foreground">Final KPI Score</div>
                <div className="mt-1 text-2xl font-bold tabular-nums">
                  {activeSnapshot.finalScore !== null
                    ? `${activeSnapshot.finalScore}%`
                    : "Insufficient Data"}
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <div className="text-xs text-muted-foreground">Eligible Leaf Tasks</div>
                <div className="mt-1 text-2xl font-bold tabular-nums">
                  {String(evidence.eligibleTaskCount ?? 0)}
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <div className="text-xs text-muted-foreground">Approved Deliverables</div>
                <div className="mt-1 text-2xl font-bold tabular-nums">
                  {String(evidence.approvedDeliverablesCount ?? 0)}
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <div className="text-xs text-muted-foreground">Dev-Caused Revisions</div>
                <div className="mt-1 text-2xl font-bold tabular-nums">
                  {String(evidence.developerCausedRevisions ?? 0)}
                  {Number(evidence.scopeExcludedRevisions ?? 0) > 0 ? (
                    <span className="ml-1.5 text-xs font-normal text-muted-foreground">
                      ({String(evidence.scopeExcludedRevisions)} scope-excluded)
                    </span>
                  ) : null}
                </div>
              </CardContent>
            </Card>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <CardHeader>
                <CardTitle className="text-base">Metric Breakdown &amp; Evidence</CardTitle>
                <CardDescription>
                  {activeSnapshot.formulaVersionName} v{activeSnapshot.formulaVersionNumber}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {activeSnapshot.metrics.map((metric) => (
                  <div key={metric.id} className="space-y-2 rounded-lg border p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-semibold">{metric.metricName}</span>
                      <div className="flex items-center gap-2">
                        <Badge variant="outline">
                          Weight {metric.weightSnapshot ?? 0}%
                        </Badge>
                        <span className="text-xs font-semibold tabular-nums">
                          Score: {metric.normalizedScore}%
                        </span>
                      </div>
                    </div>
                    <ProgressIndicator value={Number(metric.normalizedScore)} showPercent={false} />
                    <div className="flex flex-wrap justify-between gap-2 text-xs text-muted-foreground">
                      <span>Raw Value: {metric.rawValue ?? "n/a"}</span>
                      <span>
                        Weighted Contribution: {metric.weightedScore ?? "0"} pts
                      </span>
                    </div>
                    {metric.evidenceSummary ? (
                      <p className="rounded bg-muted/40 p-2 font-mono text-[11px] text-muted-foreground">
                        {JSON.stringify(metric.evidenceSummary)}
                      </p>
                    ) : null}
                  </div>
                ))}
              </CardContent>
            </Card>

            <div className="space-y-6">
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Approved Cancellation Attributions</CardTitle>
                </CardHeader>
                <CardContent className="space-y-2 text-xs">
                  {detail.approvedCancellationAttributions.length === 0 ? (
                    <p className="text-muted-foreground">
                      No approved cancellation responsibility attributions recorded.
                    </p>
                  ) : (
                    detail.approvedCancellationAttributions.map((att) => (
                      <Link
                        key={att.id}
                        href={`/cancellations/${att.cancellationId}`}
                        className="block rounded border p-2.5 hover:bg-muted/40"
                      >
                        <div className="flex justify-between font-semibold">
                          <span className="font-mono text-primary">{att.cancellationCode}</span>
                          <span>{att.responsibilityShare}% Share</span>
                        </div>
                        <div className="text-muted-foreground">{att.projectCode} — {att.projectTitle}</div>
                        <p className="mt-1 text-foreground">{att.justification}</p>
                      </Link>
                    ))
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Project Assignment History</CardTitle>
                </CardHeader>
                <CardContent className="space-y-2 text-xs">
                  {detail.projectAssignments.length === 0 ? (
                    <p className="text-muted-foreground">No project assignments recorded.</p>
                  ) : (
                    detail.projectAssignments.map((pa) => (
                      <Link
                        key={pa.id}
                        href={`/projects/${pa.projectId}`}
                        className="block rounded border p-2.5 hover:bg-muted/40"
                      >
                        <div className="flex justify-between font-semibold">
                          <span className="font-mono text-primary">{pa.projectCode}</span>
                          <StatusBadge status={pa.projectStatus} />
                        </div>
                        <div className="text-muted-foreground">
                          {pa.assignmentRole.replaceAll("_", " ")} · Assigned {formatDate(pa.assignedAt)}
                          {pa.endedAt ? ` → Ended ${formatDate(pa.endedAt)}` : " · Active"}
                        </div>
                      </Link>
                    ))
                  )}
                </CardContent>
              </Card>
            </div>
          </div>
        </>
      ) : null}
    </PageContainer>
  );
}

function EmployeePerformanceInner({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <EmployeePerformanceDetailContent employeeId={id} />;
}

export default function MemberPerformanceDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense
      fallback={
        <PageContainer>
          <LoadingSkeleton rows={6} />
        </PageContainer>
      }
    >
      <EmployeePerformanceInner params={params} />
    </Suspense>
  );
}
