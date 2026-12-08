import Link from "next/link";
import { ArrowLeftIcon, ArrowRightIcon, RocketIcon } from "lucide-react";
import { PageContainer } from "@/components/layout/page-container";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  PROPOSALS,
  getClientById,
  getDealById,
  getProjectById,
  getQueryById,
} from "@/data";
import { formatCurrency, formatDate } from "@/lib/utils";

export default async function DealDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const deal = getDealById(id);

  if (!deal) {
    return (
      <PageContainer>
        <EmptyState
          title="Deal not found"
          action={
            <Button variant="outline" render={<Link href="/sales/deals" />}>
              Back to Deals
            </Button>
          }
        />
      </PageContainer>
    );
  }

  const client = getClientById(deal.clientId);
  const query = getQueryById(deal.queryId);
  const proposal = PROPOSALS.find((p) => p.id === deal.acceptedProposalId);
  const project = deal.projectId ? getProjectById(deal.projectId) : undefined;

  return (
    <PageContainer>
      <div className="mb-2">
        <Link
          href="/sales/deals"
          className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeftIcon className="size-3.5" />
          Back to Deals
        </Link>
      </div>

      <PageHeader
        title={`${deal.dealCode} — ${client?.companyName ?? ""}`}
        description={`Confirmed ${formatDate(deal.confirmedAt)} · Budget ${formatCurrency(deal.confirmedBudget, deal.currency)}`}
        badge={<StatusBadge status={deal.status} />}
        actions={
          deal.status === "Confirmed" ? (
            <Button size="sm" render={<Link href={`/projects/launches?dealId=${deal.id}`} />}>
              <RocketIcon className="mr-1.5 size-3.5" />
              Proceed to Project Launch
            </Button>
          ) : project ? (
            <Button size="sm" variant="outline" render={<Link href={`/projects/${project.id}`} />}>
              Open Launched Project ({project.projectCode})
            </Button>
          ) : null
        }
      />

      {/* Transition Flow Card */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Conversion Lifecycle</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center gap-4 text-sm">
          <div className="rounded-md border px-3 py-2">
            <div className="text-[11px] text-muted-foreground">1. Won Query</div>
            {query ? (
              <Link href={`/sales/queries/${query.id}`} className="font-mono font-semibold text-primary">
                {query.queryCode}
              </Link>
            ) : (
              "—"
            )}
          </div>
          <ArrowRightIcon className="size-4 text-muted-foreground" />
          <div className="rounded-md border border-primary/40 bg-primary/5 px-3 py-2">
            <div className="text-[11px] text-muted-foreground">2. Confirmed Deal</div>
            <div className="font-mono font-semibold">{deal.dealCode}</div>
          </div>
          <ArrowRightIcon className="size-4 text-muted-foreground" />
          <div className="rounded-md border px-3 py-2">
            <div className="text-[11px] text-muted-foreground">3. Project Launch</div>
            {project ? (
              <Link href={`/projects/${project.id}`} className="font-mono font-semibold text-primary">
                {project.projectCode}
              </Link>
            ) : (
              <Link href={`/projects/launches?dealId=${deal.id}`} className="font-medium text-primary">
                Ready for Project Assigner →
              </Link>
            )}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            Agreed Services (From {proposal?.proposalCode ?? "Proposal"})
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {deal.serviceItems.map((item) => (
            <div key={item.id} className="flex items-start justify-between rounded-lg border p-3">
              <div>
                <div className="text-sm font-semibold">{item.service}</div>
                <p className="text-xs text-muted-foreground">{item.agreedScope}</p>
              </div>
              <div className="font-semibold tabular-nums">
                {formatCurrency(item.agreedAmount, deal.currency)}
              </div>
            </div>
          ))}
        </CardContent>
      </Card>
    </PageContainer>
  );
}
