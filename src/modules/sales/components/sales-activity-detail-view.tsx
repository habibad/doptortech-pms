"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowLeftIcon } from "lucide-react";
import { PageContainer } from "@/components/layout/page-container";
import { EmptyState } from "@/components/shared/empty-state";
import { LoadingSkeleton } from "@/components/shared/loading-skeleton";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { SalesActivityDto } from "@/modules/sales";
import { formatDate, formatDateTime } from "@/lib/utils";

export function SalesActivityDetailView({ activityId }: { activityId: string }) {
  const [activity, setActivity] = useState<SalesActivityDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/sales/activities/${activityId}`, { cache: "no-store" })
      .then((res) => res.json())
      .then((payload: { success: boolean; data?: SalesActivityDto; error?: { message?: string } }) => {
        if (cancelled) return;
        if (!payload.success || !payload.data) {
          setErrorMessage(payload.error?.message ?? "Interaction record not found.");
        } else {
          setActivity(payload.data);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setErrorMessage(err instanceof Error ? err.message : "Failed to load interaction.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activityId]);

  if (loading) {
    return (
      <PageContainer>
        <LoadingSkeleton rows={4} />
      </PageContainer>
    );
  }

  if (errorMessage || !activity) {
    return (
      <PageContainer>
        <EmptyState
          title="Interaction record not found"
          description={errorMessage ?? undefined}
          action={
            <Button variant="outline" render={<Link href="/sales/activities" />}>
              Back to Sales Activities
            </Button>
          }
        />
      </PageContainer>
    );
  }

  return (
    <PageContainer>
      <div className="mb-2">
        <Link
          href="/sales/activities"
          className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeftIcon className="size-3.5" />
          Back to Sales Activities
        </Link>
      </div>

      <PageHeader
        title={activity.subject}
        description={`${activity.clientName} · Handled by ${activity.handledByName}`}
        badge={
          <Badge variant="outline">
            {activity.channel} ({activity.direction})
          </Badge>
        }
      />

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Interaction Details</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 text-sm">
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <div>
              <div className="text-xs text-muted-foreground">Channel</div>
              <div className="font-medium">
                {activity.channel} ({activity.direction})
              </div>
            </div>
            <div>
              <div className="text-xs text-muted-foreground">Contact Person</div>
              <div className="font-medium">{activity.contactName ?? "—"}</div>
            </div>
            <div>
              <div className="text-xs text-muted-foreground">Occurred At</div>
              <div className="font-medium">{formatDateTime(activity.occurredAt)}</div>
            </div>
            <div>
              <div className="text-xs text-muted-foreground">Next Follow-Up</div>
              <div className="font-medium">
                {activity.nextFollowUpAt ? formatDate(activity.nextFollowUpAt) : "Not scheduled"}
              </div>
            </div>
          </div>

          <div className="border-t pt-3">
            <div className="text-xs text-muted-foreground">Summary</div>
            <p className="mt-1 whitespace-pre-wrap text-foreground">{activity.summary}</p>
          </div>

          {activity.queryId && activity.queryCode ? (
            <div className="border-t pt-3 text-xs">
              Linked Query:{" "}
              <Link
                href={`/sales/queries/${activity.queryId}`}
                className="font-mono font-semibold text-primary hover:underline"
              >
                {activity.queryCode} — {activity.querySubject}
              </Link>
            </div>
          ) : null}
        </CardContent>
      </Card>
    </PageContainer>
  );
}
