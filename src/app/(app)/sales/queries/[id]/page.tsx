"use client";

import Link from "next/link";
import { use, useState } from "react";
import { ArrowLeftIcon, Edit3Icon } from "lucide-react";
import { QueryFormDialog } from "@/components/forms/query-form";
import { PageContainer } from "@/components/layout/page-container";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  DEALS,
  PROPOSALS,
  getClientById,
  getMemberById,
  getQueryById,
  type ClientQuery,
} from "@/data";
import { formatCurrency, formatDate, formatDateTime } from "@/lib/utils";

export default function QueryDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const initialQuery = getQueryById(id);
  const [query, setQuery] = useState<ClientQuery | undefined>(initialQuery);
  const [editOpen, setEditOpen] = useState(false);

  if (!query) {
    return (
      <PageContainer>
        <EmptyState
          title="Client query not found"
          description="The requested query record does not exist in the demo dataset."
          action={
            <Button variant="outline" render={<Link href="/sales/queries" />}>
              Back to Client Queries
            </Button>
          }
        />
      </PageContainer>
    );
  }

  const client = getClientById(query.clientId);
  const salesMember = query.assignedSalesMemberId
    ? getMemberById(query.assignedSalesMemberId)
    : undefined;
  const relatedProposals = PROPOSALS.filter((p) => p.queryId === query.id);
  const relatedDeal = DEALS.find((d) => d.queryId === query.id);

  return (
    <PageContainer>
      <div className="mb-2">
        <Link
          href="/sales/queries"
          className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeftIcon className="size-3.5" />
          Back to Client Queries
        </Link>
      </div>

      <PageHeader
        title={`${query.queryCode} — ${query.subject}`}
        description={`Client: ${client?.companyName ?? "Unknown"} · Lead Source: ${query.leadSource}`}
        badge={<StatusBadge status={query.status} />}
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => setEditOpen(true)}>
              <Edit3Icon className="mr-1.5 size-3.5" />
              Edit Query
            </Button>
            {relatedDeal ? (
              <Button size="sm" render={<Link href={`/sales/deals/${relatedDeal.id}`} />}>
                View Deal ({relatedDeal.dealCode})
              </Button>
            ) : null}
          </>
        }
      />

      <Tabs defaultValue="overview" className="space-y-4">
        <TabsList className="flex h-auto flex-wrap justify-start">
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="client">Client Information</TabsTrigger>
          <TabsTrigger value="requirements">Requirements</TabsTrigger>
          <TabsTrigger value="activities">Sales Activities</TabsTrigger>
          <TabsTrigger value="proposals">Proposals</TabsTrigger>
          <TabsTrigger value="assignments">Assignment History</TabsTrigger>
        </TabsList>

        <TabsContent value="overview">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <Card className="md:col-span-2">
              <CardHeader>
                <CardTitle className="text-base">Query Summary</CardTitle>
              </CardHeader>
              <CardContent className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-3">
                <div>
                  <div className="text-xs text-muted-foreground">Estimated Budget</div>
                  <div className="font-semibold">
                    {formatCurrency(query.estimatedBudget, query.currency)}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-muted-foreground">Assigned Sales Member</div>
                  <div className="font-medium">{salesMember?.name ?? "Unassigned"}</div>
                </div>
                <div>
                  <div className="text-xs text-muted-foreground">Received Date</div>
                  <div className="font-medium">{formatDate(query.receivedAt)}</div>
                </div>
                <div>
                  <div className="text-xs text-muted-foreground">Next Follow-up</div>
                  <div className="font-medium">
                    {query.nextFollowUpAt ? formatDate(query.nextFollowUpAt) : "Not scheduled"}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-muted-foreground">Deal Status</div>
                  <div className="mt-1">
                    {relatedDeal ? (
                      <StatusBadge status={relatedDeal.status} />
                    ) : (
                      <Badge variant="outline">No Deal Yet</Badge>
                    )}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-muted-foreground">Services Requested</div>
                  <div className="mt-1 flex flex-wrap gap-1">
                    {query.services.map((s) => (
                      <Badge key={s} variant="secondary" className="text-[11px]">
                        {s}
                      </Badge>
                    ))}
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">Pipeline Stage</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Query Status</span>
                  <StatusBadge status={query.status} />
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Proposals Sent</span>
                  <span className="font-semibold">{relatedProposals.length}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Last Activity</span>
                  <span>{formatDate(query.lastActivityAt)}</span>
                </div>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="client">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">{client?.companyName}</CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-1 gap-4 text-sm sm:grid-cols-2">
              <div>
                <div className="text-xs text-muted-foreground">Industry & Type</div>
                <div className="font-medium">
                  {client?.industry} · {client?.clientType}
                </div>
              </div>
              <div>
                <div className="text-xs text-muted-foreground">Country</div>
                <div className="font-medium">{client?.country}</div>
              </div>
              <div className="sm:col-span-2">
                <div className="text-xs text-muted-foreground">Client Notes</div>
                <p className="mt-1 text-sm text-foreground">{client?.notes}</p>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="requirements">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Captured Client Requirements</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <p className="leading-relaxed text-foreground">{query.requirements}</p>
              <div className="flex flex-wrap gap-2">
                {query.services.map((srv) => (
                  <Badge key={srv} variant="outline">
                    {srv}
                  </Badge>
                ))}
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="activities">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Sales Activity Log</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {query.activities.length === 0 ? (
                <p className="text-sm text-muted-foreground">No sales activities recorded yet.</p>
              ) : (
                query.activities.map((act) => {
                  const emp = getMemberById(act.employeeId);
                  return (
                    <div key={act.id} className="rounded-lg border p-3 text-sm">
                      <div className="flex items-center justify-between">
                        <Badge variant="outline">{act.activityType}</Badge>
                        <span className="text-xs text-muted-foreground">
                          {formatDateTime(act.activityAt)}
                        </span>
                      </div>
                      <p className="mt-2 text-foreground">{act.description}</p>
                      <p className="mt-1 text-xs text-muted-foreground">Logged by {emp?.name}</p>
                    </div>
                  );
                })
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="proposals">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Proposal History</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {relatedProposals.length === 0 ? (
                <p className="text-sm text-muted-foreground">No proposals generated yet.</p>
              ) : (
                relatedProposals.map((prp) => (
                  <div key={prp.id} className="flex flex-col gap-2 rounded-lg border p-3 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-primary">
                          {prp.proposalCode}
                        </span>
                        <StatusBadge status={prp.status} />
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">{prp.scopeSummary}</p>
                    </div>
                    <div className="text-right">
                      <div className="font-semibold">
                        {formatCurrency(prp.totalAmount, prp.currency)}
                      </div>
                      <div className="text-[11px] text-muted-foreground">
                        Sent {prp.sentAt ? formatDate(prp.sentAt) : "Draft"}
                      </div>
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="assignments">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Sales Assignment History</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {query.assignmentHistory.length === 0 ? (
                <p className="text-sm text-muted-foreground">No sales member assigned yet.</p>
              ) : (
                query.assignmentHistory.map((hist) => {
                  const emp = getMemberById(hist.employeeId);
                  const by = getMemberById(hist.assignedById);
                  return (
                    <div key={hist.id} className="flex items-center justify-between rounded-lg border p-3 text-sm">
                      <div>
                        <div className="font-medium">{emp?.name}</div>
                        <div className="text-xs text-muted-foreground">
                          Assigned by {by?.name} on {formatDate(hist.assignedAt)}
                        </div>
                      </div>
                      <StatusBadge status={hist.status} />
                    </div>
                  );
                })
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      <QueryFormDialog
        open={editOpen}
        onOpenChange={setEditOpen}
        initialQuery={query}
        onSave={(updated) => setQuery(updated)}
      />
    </PageContainer>
  );
}
