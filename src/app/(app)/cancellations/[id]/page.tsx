"use client";

import Link from "next/link";
import { use, useState } from "react";
import { ArrowLeftIcon, CheckCircle2Icon, ShieldCheckIcon } from "lucide-react";
import { toast } from "sonner";
import { PageContainer } from "@/components/layout/page-container";
import { useEffectiveCapabilities } from "@/hooks/use-effective-capabilities";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { UserAvatar } from "@/components/shared/user-avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  REFUNDS,
  getCancellationById,
  getClientById,
  getMemberById,
  getProjectById,
  type ResponsibilityAllocationItem,
} from "@/data";
import { formatCurrency, formatDate } from "@/lib/utils";

export default function CancellationDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const cancellation = getCancellationById(id);
  const capabilities = useEffectiveCapabilities();

  const [allocations, setAllocations] = useState<ResponsibilityAllocationItem[]>(
    cancellation?.allocations ?? [],
  );
  const [approvalStatus, setApprovalStatus] = useState(
    cancellation?.approvalStatus ?? "Pending Admin Approval",
  );

  if (!cancellation) {
    return (
      <PageContainer>
        <EmptyState
          title="Cancellation case not found"
          action={
            <Button variant="outline" render={<Link href="/cancellations" />}>
              Back to Cancellations
            </Button>
          }
        />
      </PageContainer>
    );
  }

  const project = getProjectById(cancellation.projectId);
  const client = project ? getClientById(project.clientId) : undefined;
  const refund = REFUNDS.find((r) => r.cancellationId === cancellation.id);

  const totalShare = allocations.reduce((sum, item) => sum + item.responsibilityShare, 0);
  const isTotalValid = totalShare === 100;

  const updateShare = (allocId: string, nextValue: number) => {
    const clamped = Math.max(0, Math.min(100, Number.isFinite(nextValue) ? nextValue : 0));
    setAllocations((prev) =>
      prev.map((item) => (item.id === allocId ? { ...item, responsibilityShare: clamped } : item)),
    );
  };

  const handleApprove = () => {
    if (!capabilities.canApproveCancellation) {
      toast.error("Admin / CEO approval is required for cancellation & responsibility allocation.");
      return;
    }
    if (!isTotalValid) {
      toast.error("Responsibility allocation percentages must total exactly 100% before approval.");
      return;
    }
    setApprovalStatus("Approved");
    setAllocations((prev) => prev.map((a) => ({ ...a, status: "Approved" })));
    toast.success(`Cancellation ${cancellation.cancellationCode} approved by Admin / CEO (demo state).`);
  };

  return (
    <PageContainer>
      <div className="mb-2">
        <Link
          href="/cancellations"
          className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeftIcon className="size-3.5" />
          Back to Cancellations
        </Link>
      </div>

      <PageHeader
        title={`${cancellation.cancellationCode} — ${project?.title ?? ""}`}
        description={`${client?.companyName ?? ""} · Requested ${formatDate(cancellation.requestedAt)} by ${getMemberById(cancellation.requestedById)?.name ?? ""}`}
        badge={<StatusBadge status={approvalStatus} />}
        actions={
          approvalStatus !== "Approved" ? (
            <Button
              size="sm"
              disabled={!capabilities.canApproveCancellation || !isTotalValid}
              onClick={handleApprove}
              title={
                !capabilities.canApproveCancellation
                  ? "Switch Role Preview to Admin / CEO to approve"
                  : !isTotalValid
                    ? "Total responsibility share must equal 100%"
                    : "Approve cancellation and KPI responsibility allocation"
              }
            >
              <CheckCircle2Icon className="mr-1.5 size-4" />
              Approve Cancellation (Admin / CEO)
            </Button>
          ) : null
        }
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Cancellation Reason &amp; Explanation</CardTitle>
              <CardDescription>{cancellation.reasonName}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <p className="leading-relaxed">{cancellation.cancellationDetails}</p>
              <div className="grid grid-cols-2 gap-4 rounded-md bg-muted/40 p-3 text-xs sm:grid-cols-3">
                <div>
                  <div className="text-muted-foreground">Original Project Value</div>
                  <div className="font-semibold">
                    {formatCurrency(cancellation.originalProjectValue, cancellation.currency)}
                  </div>
                </div>
                <div>
                  <div className="text-muted-foreground">Requested By</div>
                  <div className="font-medium">
                    {getMemberById(cancellation.requestedById)?.name}
                  </div>
                </div>
                <div>
                  <div className="text-muted-foreground">Admin / CEO Approver</div>
                  <div className="font-medium">
                    {cancellation.approvedById
                      ? getMemberById(cancellation.approvedById)?.name
                      : approvalStatus === "Approved"
                        ? "Anik Rahman (Demo)"
                        : "Pending Review"}
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Responsibility Allocation UI (100% validation) */}
          <Card>
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle className="text-base">
                  Responsibility Allocation &amp; KPI Attribution
                </CardTitle>
                <CardDescription>
                  Total employee responsibility percentages must validate to 100%. Impacts KPI
                  scoring only — never represented as salary deduction.
                </CardDescription>
              </div>
              <Badge variant={isTotalValid ? "default" : "destructive"} className="text-xs">
                Total: {totalShare}% {isTotalValid ? "✓ Valid" : "(Must equal 100%)"}
              </Badge>
            </CardHeader>
            <CardContent className="space-y-3">
              {allocations.map((alloc) => {
                const emp = getMemberById(alloc.employeeId);
                return (
                  <div key={alloc.id} className="space-y-2 rounded-lg border p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <UserAvatar member={emp} size="sm" />
                        <div>
                          <div className="text-sm font-semibold">{emp?.name}</div>
                          <div className="text-xs text-muted-foreground">{emp?.designation}</div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <Input
                          type="number"
                          min={0}
                          max={100}
                          value={alloc.responsibilityShare}
                          onChange={(e) => updateShare(alloc.id, Number(e.target.value))}
                          disabled={approvalStatus === "Approved"}
                          className="h-8 w-20 text-right text-xs font-semibold tabular-nums"
                          aria-label={`Responsibility percentage for ${emp?.name}`}
                        />
                        <span className="text-xs font-medium">%</span>
                        <StatusBadge status={alloc.status} />
                      </div>
                    </div>
                    <p className="text-xs text-muted-foreground">{alloc.justification}</p>
                  </div>
                );
              })}

              <div className="flex items-center gap-2 rounded-md bg-muted/40 p-2.5 text-xs text-muted-foreground">
                <ShieldCheckIcon className="size-4 shrink-0 text-primary" />
                <span>
                  Note: Cancellation responsibility allocation adjusts the 15% Developer KPI impact
                  metric and manager review records; it is never a financial or payroll deduction.
                </span>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Refund Summary */}
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Refund Summary</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              {!refund ? (
                <p className="text-muted-foreground">No refund record attached.</p>
              ) : (
                <>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Refund Code</span>
                    <span className="font-mono font-semibold">{refund.refundCode}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Refund Amount</span>
                    <span className="font-semibold">
                      {formatCurrency(refund.refundAmount, refund.currency)} (
                      {refund.refundPercentage}%)
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Reference</span>
                    <span className="font-mono">{refund.paymentReference}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Status</span>
                    <StatusBadge status={refund.status} />
                  </div>
                  <Button variant="outline" size="sm" className="w-full" render={<Link href="/refunds" />}>
                    Open Refund Tracking
                  </Button>
                </>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </PageContainer>
  );
}
