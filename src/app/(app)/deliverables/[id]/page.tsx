"use client";

import Link from "next/link";
import { use, useState } from "react";
import { ArrowLeftIcon, CheckCircle2Icon, FileIcon, RotateCcwIcon } from "lucide-react";
import { toast } from "sonner";
import { PageContainer } from "@/components/layout/page-container";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  getDeliverableById,
  getMemberById,
  getProjectById,
  getTaskById,
  type DeliverableReviewStatus,
} from "@/data";
import { formatDateTime } from "@/lib/utils";

export default function DeliverableDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const deliverable = getDeliverableById(id);

  const [reviewStatus, setReviewStatus] = useState<DeliverableReviewStatus>(
    deliverable?.status ?? "Submitted",
  );
  const [clientConfirmed, setClientConfirmed] = useState(
    deliverable?.clientDeliveryConfirmed ?? false,
  );

  if (!deliverable) {
    return (
      <PageContainer>
        <EmptyState
          title="Deliverable not found"
          action={
            <Button variant="outline" render={<Link href="/deliverables" />}>
              Back to Deliverables
            </Button>
          }
        />
      </PageContainer>
    );
  }

  const project = getProjectById(deliverable.projectId);
  const task = getTaskById(deliverable.taskId);
  const submitter = getMemberById(deliverable.submittedById);
  const reviewer = getMemberById(deliverable.reviewerId);

  return (
    <PageContainer>
      <div className="mb-2">
        <Link
          href="/deliverables"
          className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeftIcon className="size-3.5" />
          Back to Deliverables
        </Link>
      </div>

      <PageHeader
        title={`${deliverable.deliverableCode} — ${deliverable.title}`}
        description={`${project?.projectCode ?? ""} · Task ${task?.taskCode ?? ""} · Version v${deliverable.versionNumber}`}
        badge={<StatusBadge status={reviewStatus} />}
        actions={
          <>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setReviewStatus("Revision Required");
                toast.warning("Deliverable marked Revision Required (demo state).");
              }}
            >
              <RotateCcwIcon className="mr-1.5 size-3.5" />
              Request Revision
            </Button>
            <Button
              size="sm"
              onClick={() => {
                setReviewStatus("Approved");
                toast.success("Internal Deliverable Review approved (demo state).");
              }}
            >
              <CheckCircle2Icon className="mr-1.5 size-3.5" />
              Approve Deliverable
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Deliverable Summary</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <p>{deliverable.description}</p>
              <div className="rounded-md bg-muted/40 p-3 text-xs">
                <strong>Latest Feedback:</strong> {deliverable.latestFeedback}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Attachment Placeholders</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {deliverable.attachments.map((att) => (
                <div
                  key={att.id}
                  className="flex items-center justify-between rounded-lg border p-3 text-sm"
                >
                  <div className="flex items-center gap-2">
                    <FileIcon className="size-4 text-muted-foreground" />
                    <span className="font-medium">{att.name}</span>
                  </div>
                  <span className="text-xs text-muted-foreground">{att.size}</span>
                </div>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Review &amp; Version History</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {deliverable.reviews.length === 0 ? (
                <p className="text-sm text-muted-foreground">Awaiting initial review entry.</p>
              ) : (
                deliverable.reviews.map((rev) => (
                  <div key={rev.id} className="rounded-lg border p-3 text-sm">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Badge variant="outline">{rev.reviewType}</Badge>
                        <StatusBadge status={rev.decision} />
                      </div>
                      <span className="text-xs text-muted-foreground">
                        {formatDateTime(rev.reviewedAt)}
                      </span>
                    </div>
                    <p className="mt-2 text-xs text-foreground">{rev.feedback}</p>
                    <p className="mt-1 text-[11px] text-muted-foreground">
                      Reviewer: {getMemberById(rev.reviewerId)?.name}
                    </p>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Submission &amp; Sign-Off</CardTitle>
              <CardDescription>
                Client approval &amp; final delivery are tracked separately from internal task
                completion.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Submitted By</span>
                <span className="font-medium">{submitter?.name}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Reviewer</span>
                <span className="font-medium">{reviewer?.name}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Internal Review</span>
                <StatusBadge status={reviewStatus} />
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Client Delivery Confirmation</span>
                <Badge variant={clientConfirmed ? "default" : "secondary"}>
                  {clientConfirmed ? "Client Confirmed" : "Pending Client"}
                </Badge>
              </div>
              <Button
                size="sm"
                variant="outline"
                className="w-full"
                disabled={reviewStatus !== "Approved" || clientConfirmed}
                onClick={() => {
                  setClientConfirmed(true);
                  toast.success("Client delivery confirmation recorded (demo state).");
                }}
              >
                {clientConfirmed
                  ? "Client Delivery Confirmed"
                  : "Confirm Final Client Delivery"}
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>
    </PageContainer>
  );
}
