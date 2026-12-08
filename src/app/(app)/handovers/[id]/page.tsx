"use client";

import Link from "next/link";
import { use, useState } from "react";
import { ArrowLeftIcon, CheckCircle2Icon } from "lucide-react";
import { toast } from "sonner";
import { PageContainer } from "@/components/layout/page-container";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { UserAvatar } from "@/components/shared/user-avatar";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getHandoverById, getMemberById, getProjectById } from "@/data";
import { formatDate, formatDateTime } from "@/lib/utils";

export default function HandoverDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const handover = getHandoverById(id);

  const [ackStatus, setAckStatus] = useState<"Pending" | "Acknowledged">(
    handover?.acknowledgementStatus ?? "Pending",
  );
  const [ackTime, setAckTime] = useState<string | undefined>(handover?.acknowledgedAt);

  if (!handover) {
    return (
      <PageContainer>
        <EmptyState
          title="Handover note not found"
          action={
            <Button variant="outline" render={<Link href="/handovers" />}>
              Back to Shift Handovers
            </Button>
          }
        />
      </PageContainer>
    );
  }

  const project = getProjectById(handover.projectId);
  const outgoing = getMemberById(handover.outgoingEmployeeId);
  const incoming = getMemberById(handover.incomingEmployeeId);

  const handleAcknowledge = () => {
    setAckStatus("Acknowledged");
    setAckTime(new Date().toISOString());
    toast.success(`Shift handover ${handover.handoverCode} acknowledged in demo state.`);
  };

  return (
    <PageContainer>
      <div className="mb-2">
        <Link
          href="/handovers"
          className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeftIcon className="size-3.5" />
          Back to Shift Handovers
        </Link>
      </div>

      <PageHeader
        title={`${handover.handoverCode} — ${project?.title ?? ""}`}
        description={`Handed over on ${formatDateTime(handover.handoverAt)} · Next Follow-up: ${formatDate(handover.nextFollowUpAt)}`}
        badge={<StatusBadge status={ackStatus} />}
        actions={
          ackStatus === "Pending" ? (
            <Button size="sm" onClick={handleAcknowledge}>
              <CheckCircle2Icon className="mr-1.5 size-4" />
              Acknowledge Incoming Handover
            </Button>
          ) : (
            <Button size="sm" variant="outline" disabled>
              Acknowledged {ackTime ? formatDateTime(ackTime) : ""}
            </Button>
          )
        }
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-base">Mandatory Shift Handover Summary</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 text-sm">
            <div>
              <div className="text-xs font-semibold text-muted-foreground">
                Last Client Communication
              </div>
              <p className="mt-1">{handover.lastCommunication}</p>
            </div>
            <div>
              <div className="text-xs font-semibold text-muted-foreground">
                Current Conversation Status
              </div>
              <p className="mt-1">{handover.conversationStatus}</p>
            </div>
            <div>
              <div className="text-xs font-semibold text-muted-foreground">
                Latest Client Requirements
              </div>
              <p className="mt-1">{handover.latestRequirements}</p>
            </div>
            <div className="rounded-lg border border-amber-200 bg-amber-50/50 p-3 dark:border-amber-900 dark:bg-amber-950/30">
              <div className="text-xs font-semibold text-amber-800 dark:text-amber-300">
                Pending Actions
              </div>
              <p className="mt-1 text-foreground">{handover.pendingActions}</p>
            </div>
            <div>
              <div className="text-xs font-semibold text-muted-foreground">Important Notes</div>
              <p className="mt-1 text-muted-foreground">{handover.importantNotes}</p>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Handover Parties</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 text-sm">
            <div className="space-y-1.5">
              <div className="text-xs text-muted-foreground">Outgoing Sales Member</div>
              <div className="flex items-center gap-2.5">
                <UserAvatar member={outgoing} size="sm" />
                <div>
                  <div className="font-medium">{outgoing?.name}</div>
                  <div className="text-xs text-muted-foreground">{outgoing?.designation}</div>
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="text-xs text-muted-foreground">Incoming Sales Member</div>
              <div className="flex items-center gap-2.5">
                <UserAvatar member={incoming} size="sm" />
                <div>
                  <div className="font-medium">{incoming?.name}</div>
                  <div className="text-xs text-muted-foreground">{incoming?.designation}</div>
                </div>
              </div>
            </div>

            <div className="border-t pt-3 text-xs space-y-1.5">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Next Follow-up</span>
                <span className="font-semibold">{formatDate(handover.nextFollowUpAt)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Status</span>
                <StatusBadge status={ackStatus} />
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </PageContainer>
  );
}
