"use client";

import Link from "next/link";
import { useState } from "react";
import { MessageSquareIcon } from "lucide-react";
import { PageContainer } from "@/components/layout/page-container";
import { FilterToolbar } from "@/components/shared/filter-toolbar";
import { PageHeader } from "@/components/shared/page-header";
import { SearchInput } from "@/components/shared/search-input";
import { StatusBadge } from "@/components/shared/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { CLIENT_INTERACTIONS, getClientById, getMemberById, getProjectById } from "@/data";
import { formatDate, formatDateTime } from "@/lib/utils";

export default function CommunicationsHubPage() {
  const [search, setSearch] = useState("");

  const filtered = CLIENT_INTERACTIONS.filter((item) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      item.subject.toLowerCase().includes(q) ||
      item.summary.toLowerCase().includes(q) ||
      item.clientContactName.toLowerCase().includes(q)
    );
  });

  return (
    <PageContainer>
      <PageHeader
        title="Client Interactions & Communication"
        description="Recorded client conversations across channels, linked with follow-up dates and responsible sales staff."
        actions={
          <>
            <Button variant="outline" size="sm" render={<Link href="/communications/sales-updates" />}>
              Sales Updates
            </Button>
            <Button
              variant="outline"
              size="sm"
              render={<Link href="/communications/developer-updates" />}
            >
              Developer Updates
            </Button>
            <Button size="sm" render={<Link href="/handovers" />}>
              Shift Handovers
            </Button>
          </>
        }
      />

      <FilterToolbar>
        <SearchInput value={search} onChange={setSearch} placeholder="Search interactions..." />
      </FilterToolbar>

      <div className="space-y-3">
        {filtered.map((item) => {
          const client = getClientById(item.clientId);
          const handler = getMemberById(item.handledById);
          const project = item.projectId ? getProjectById(item.projectId) : undefined;
          return (
            <Card key={item.id}>
              <CardContent className="space-y-2 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="outline" className="gap-1">
                      <MessageSquareIcon className="size-3" />
                      {item.channel}
                    </Badge>
                    <StatusBadge status={item.followUpStatus} />
                    {project ? (
                      <Link
                        href={`/projects/${project.id}`}
                        className="font-mono text-xs font-semibold text-primary hover:underline"
                      >
                        {project.projectCode}
                      </Link>
                    ) : null}
                  </div>
                  <span className="text-xs text-muted-foreground">
                    {formatDateTime(item.occurredAt)}
                  </span>
                </div>
                <Link
                  href={`/sales/activities/${item.id}`}
                  className="block text-sm font-semibold hover:text-primary"
                >
                  {item.subject}
                </Link>
                <p className="text-xs text-muted-foreground">{item.summary}</p>
                <div className="flex flex-wrap gap-4 pt-1 text-[11px] text-muted-foreground">
                  <span>
                    Client: {client?.companyName} ({item.clientContactName})
                  </span>
                  <span>Handled by: {handler?.name}</span>
                  {item.nextFollowUpAt ? (
                    <span>Next follow-up: {formatDate(item.nextFollowUpAt)}</span>
                  ) : null}
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </PageContainer>
  );
}
