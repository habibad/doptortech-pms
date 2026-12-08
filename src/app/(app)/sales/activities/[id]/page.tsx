import Link from "next/link";
import { ArrowLeftIcon } from "lucide-react";
import { PageContainer } from "@/components/layout/page-container";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getClientById, getInteractionById, getMemberById, getProjectById } from "@/data";
import { formatDate, formatDateTime } from "@/lib/utils";

export default async function SalesActivityDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const activity = getInteractionById(id);

  if (!activity) {
    return (
      <PageContainer>
        <EmptyState
          title="Interaction record not found"
          action={
            <Button variant="outline" render={<Link href="/sales/activities" />}>
              Back to Sales Activities
            </Button>
          }
        />
      </PageContainer>
    );
  }

  const client = getClientById(activity.clientId);
  const handler = getMemberById(activity.handledById);
  const project = activity.projectId ? getProjectById(activity.projectId) : undefined;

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
        description={`${client?.companyName ?? ""} · Handled by ${handler?.name ?? ""}`}
        badge={<StatusBadge status={activity.followUpStatus} />}
      />

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Interaction Details</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 text-sm">
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <div>
              <div className="text-xs text-muted-foreground">Channel</div>
              <Badge variant="outline" className="mt-1">
                {activity.channel} ({activity.direction})
              </Badge>
            </div>
            <div>
              <div className="text-xs text-muted-foreground">Contact Person</div>
              <div className="font-medium">{activity.clientContactName}</div>
            </div>
            <div>
              <div className="text-xs text-muted-foreground">Interaction Date</div>
              <div className="font-medium">{formatDateTime(activity.occurredAt)}</div>
            </div>
            <div>
              <div className="text-xs text-muted-foreground">Next Follow-up</div>
              <div className="font-medium">
                {activity.nextFollowUpAt ? formatDate(activity.nextFollowUpAt) : "None"}
              </div>
            </div>
          </div>

          <div>
            <div className="text-xs text-muted-foreground">Summary</div>
            <p className="mt-1 leading-relaxed text-foreground">{activity.summary}</p>
          </div>

          {project ? (
            <div>
              <div className="text-xs text-muted-foreground">Related Project</div>
              <Link
                href={`/projects/${project.id}`}
                className="mt-1 inline-block text-sm font-medium text-primary hover:underline"
              >
                {project.projectCode} — {project.title}
              </Link>
            </div>
          ) : null}
        </CardContent>
      </Card>
    </PageContainer>
  );
}
