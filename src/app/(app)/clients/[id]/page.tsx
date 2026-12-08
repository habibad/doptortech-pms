import Link from "next/link";
import { ArrowLeftIcon } from "lucide-react";
import { PageContainer } from "@/components/layout/page-container";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  CLIENT_INTERACTIONS,
  CLIENT_QUERIES,
  PROJECTS,
  getClientById,
  getMemberById,
} from "@/data";
import { formatCurrency, formatDate, formatDateTime } from "@/lib/utils";

export default async function ClientDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const client = getClientById(id);

  if (!client) {
    return (
      <PageContainer>
        <EmptyState
          title="Client not found"
          description="This client record does not exist in the demo workspace."
          action={
            <Button variant="outline" render={<Link href="/clients" />}>
              Back to Clients
            </Button>
          }
        />
      </PageContainer>
    );
  }

  const clientQueries = CLIENT_QUERIES.filter((q) => q.clientId === client.id);
  const clientProjects = PROJECTS.filter((p) => p.clientId === client.id);
  const interactions = CLIENT_INTERACTIONS.filter((i) => i.clientId === client.id);

  return (
    <PageContainer>
      <div className="mb-2">
        <Link
          href="/clients"
          className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeftIcon className="size-3.5" />
          Back to Clients
        </Link>
      </div>

      <PageHeader
        title={client.companyName}
        description={`${client.industry} · ${client.clientType} · ${client.country}`}
        badge={<StatusBadge status={client.status} />}
      />

      <Tabs defaultValue="overview" className="space-y-4">
        <TabsList className="flex h-auto flex-wrap justify-start">
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="contacts">Contacts ({client.contacts.length})</TabsTrigger>
          <TabsTrigger value="queries">Queries ({clientQueries.length})</TabsTrigger>
          <TabsTrigger value="projects">Projects ({clientProjects.length})</TabsTrigger>
          <TabsTrigger value="communications">Communication History</TabsTrigger>
          <TabsTrigger value="documents">Documents ({client.documents.length})</TabsTrigger>
        </TabsList>

        <TabsContent value="overview">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Account Summary</CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-1 gap-4 text-sm sm:grid-cols-3">
              <div>
                <div className="text-xs text-muted-foreground">Account Created</div>
                <div className="font-medium">{formatDate(client.createdAt)}</div>
              </div>
              <div>
                <div className="text-xs text-muted-foreground">Website</div>
                <div className="font-medium">{client.website}</div>
              </div>
              <div>
                <div className="text-xs text-muted-foreground">Engagement Counts</div>
                <div className="font-medium">
                  {clientQueries.length} queries · {clientProjects.length} projects
                </div>
              </div>
              <div className="sm:col-span-3">
                <div className="text-xs text-muted-foreground">Account Notes</div>
                <p className="mt-1 text-foreground">{client.notes}</p>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="contacts">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {client.contacts.map((contact) => (
              <Card key={contact.id}>
                <CardHeader className="flex flex-row items-center justify-between pb-2">
                  <CardTitle className="text-base">{contact.name}</CardTitle>
                  {contact.isPrimary ? <Badge>Primary</Badge> : null}
                </CardHeader>
                <CardContent className="space-y-1 text-xs text-muted-foreground">
                  <p className="font-medium text-foreground">{contact.designation}</p>
                  <p>{contact.email}</p>
                  <p>{contact.phone}</p>
                </CardContent>
              </Card>
            ))}
          </div>
        </TabsContent>

        <TabsContent value="queries">
          <Card>
            <CardContent className="space-y-2.5 pt-6">
              {clientQueries.map((q) => (
                <Link
                  key={q.id}
                  href={`/sales/queries/${q.id}`}
                  className="flex items-center justify-between rounded-lg border p-3 hover:bg-muted/40"
                >
                  <div>
                    <div className="font-mono text-xs font-semibold text-primary">{q.queryCode}</div>
                    <div className="text-sm font-medium">{q.subject}</div>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-xs font-medium">
                      {formatCurrency(q.estimatedBudget, q.currency)}
                    </span>
                    <StatusBadge status={q.status} />
                  </div>
                </Link>
              ))}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="projects">
          <Card>
            <CardContent className="space-y-2.5 pt-6">
              {clientProjects.length === 0 ? (
                <p className="text-sm text-muted-foreground">No projects launched for this client yet.</p>
              ) : (
                clientProjects.map((p) => (
                  <Link
                    key={p.id}
                    href={`/projects/${p.id}`}
                    className="flex items-center justify-between rounded-lg border p-3 hover:bg-muted/40"
                  >
                    <div>
                      <div className="font-mono text-xs font-semibold text-primary">
                        {p.projectCode}
                      </div>
                      <div className="text-sm font-medium">{p.title}</div>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="text-xs text-muted-foreground">
                        Due {formatDate(p.deadline)}
                      </span>
                      <StatusBadge status={p.status} />
                    </div>
                  </Link>
                ))
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="communications">
          <Card>
            <CardContent className="space-y-3 pt-6">
              {interactions.length === 0 ? (
                <p className="text-sm text-muted-foreground">No recorded client interactions.</p>
              ) : (
                interactions.map((item) => {
                  const handler = getMemberById(item.handledById);
                  return (
                    <Link
                      key={item.id}
                      href={`/sales/activities/${item.id}`}
                      className="block rounded-lg border p-3 hover:bg-muted/40"
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <Badge variant="outline">{item.channel}</Badge>
                          <span className="text-sm font-medium">{item.subject}</span>
                        </div>
                        <span className="text-xs text-muted-foreground">
                          {formatDateTime(item.occurredAt)}
                        </span>
                      </div>
                      <p className="mt-1.5 text-xs text-muted-foreground">{item.summary}</p>
                      <p className="mt-1 text-[11px] text-foreground">Handled by {handler?.name}</p>
                    </Link>
                  );
                })
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="documents">
          <Card>
            <CardContent className="space-y-2 pt-6">
              {client.documents.length === 0 ? (
                <p className="text-sm text-muted-foreground">No client documents uploaded.</p>
              ) : (
                client.documents.map((doc) => (
                  <div
                    key={doc.id}
                    className="flex items-center justify-between rounded-lg border p-3 text-sm"
                  >
                    <div>
                      <div className="font-medium">{doc.name}</div>
                      <div className="text-xs text-muted-foreground">
                        {doc.type} · {doc.size}
                      </div>
                    </div>
                    <span className="text-xs text-muted-foreground">
                      {formatDate(doc.uploadedAt)}
                    </span>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </PageContainer>
  );
}
