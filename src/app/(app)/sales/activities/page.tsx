"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { MessageSquareIcon, PlusIcon } from "lucide-react";
import { toast } from "sonner";
import { PageContainer } from "@/components/layout/page-container";
import { EmptyState } from "@/components/shared/empty-state";
import { FilterToolbar } from "@/components/shared/filter-toolbar";
import { PageHeader } from "@/components/shared/page-header";
import { SearchInput } from "@/components/shared/search-input";
import { StatusBadge } from "@/components/shared/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  AGENCY_CLIENTS,
  AGENCY_MEMBERS,
  CLIENT_INTERACTIONS,
  PROJECTS,
  getClientById,
  getMemberById,
  getProjectById,
  type ClientInteraction,
  type CommunicationChannel,
} from "@/data";
import { formatDate, formatDateTime } from "@/lib/utils";

export default function SalesActivitiesPage() {
  const [activities, setActivities] = useState<ClientInteraction[]>(CLIENT_INTERACTIONS);
  const [search, setSearch] = useState("");
  const [memberFilter, setMemberFilter] = useState("All");
  const [clientFilter, setClientFilter] = useState("All");
  const [channelFilter, setChannelFilter] = useState("All");
  const [followUpFilter, setFollowUpFilter] = useState("All");
  const [dialogOpen, setDialogOpen] = useState(false);

  const [subject, setSubject] = useState("");
  const [clientId, setClientId] = useState(AGENCY_CLIENTS[0].id);
  const [channel, setChannel] = useState<CommunicationChannel>("Zoom");
  const [summary, setSummary] = useState("");

  const salesMembers = AGENCY_MEMBERS.filter(
    (m) => m.previewRole === "SALES_MEMBER" || m.previewRole === "SALES_MANAGER",
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activities.filter((item) => {
      if (memberFilter !== "All" && item.handledById !== memberFilter) return false;
      if (clientFilter !== "All" && item.clientId !== clientFilter) return false;
      if (channelFilter !== "All" && item.channel !== channelFilter) return false;
      if (followUpFilter !== "All" && item.followUpStatus !== followUpFilter) return false;
      if (!q) return true;
      return (
        item.subject.toLowerCase().includes(q) ||
        item.summary.toLowerCase().includes(q) ||
        item.clientContactName.toLowerCase().includes(q)
      );
    });
  }, [activities, search, memberFilter, clientFilter, channelFilter, followUpFilter]);

  const handleLogInteraction = (e: React.FormEvent) => {
    e.preventDefault();
    if (!subject.trim() || !summary.trim()) {
      toast.error("Please enter both a subject and interaction summary.");
      return;
    }
    const client = getClientById(clientId);
    const created: ClientInteraction = {
      id: `int-${Date.now()}`,
      projectId: PROJECTS.find((p) => p.clientId === clientId)?.id,
      clientId,
      clientContactName: client?.contacts[0]?.name ?? "Primary Contact",
      handledById: "emp-sarah",
      channel,
      direction: "Outbound",
      subject: subject.trim(),
      summary: summary.trim(),
      occurredAt: new Date().toISOString(),
      nextFollowUpAt: "2026-12-12",
      followUpStatus: "Scheduled",
    };
    setActivities((prev) => [created, ...prev]);
    setSubject("");
    setSummary("");
    setDialogOpen(false);
    toast.success("Logged client interaction in temporary demo state.");
  };

  return (
    <PageContainer>
      <PageHeader
        title="Sales Activities & Client Communication"
        description="Chronological client communication timeline across queries and launched projects."
        actions={
          <Button size="sm" onClick={() => setDialogOpen(true)}>
            <PlusIcon className="mr-1.5 size-4" />
            Log Interaction
          </Button>
        }
      />

      <FilterToolbar>
        <SearchInput value={search} onChange={setSearch} placeholder="Search subject, summary..." />
        <Select value={memberFilter} onValueChange={(v) => v && setMemberFilter(v)}>
          <SelectTrigger className="w-40">
            <SelectValue placeholder="Sales Member">
              {memberFilter === "All"
                ? "All Sales Staff"
                : getMemberById(memberFilter)?.name ?? memberFilter}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="All">All Sales Staff</SelectItem>
            {salesMembers.map((m) => (
              <SelectItem key={m.id} value={m.id}>
                {m.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={clientFilter} onValueChange={(v) => v && setClientFilter(v)}>
          <SelectTrigger className="w-44">
            <SelectValue placeholder="Client">
              {clientFilter === "All"
                ? "All Clients"
                : getClientById(clientFilter)?.companyName ?? clientFilter}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="All">All Clients</SelectItem>
            {AGENCY_CLIENTS.map((c) => (
              <SelectItem key={c.id} value={c.id}>
                {c.companyName}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={channelFilter} onValueChange={(v) => v && setChannelFilter(v)}>
          <SelectTrigger className="w-32">
            <SelectValue placeholder="Channel" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="All">All Channels</SelectItem>
            {["Email", "WhatsApp", "Slack", "Zoom", "Phone", "Upwork"].map((ch) => (
              <SelectItem key={ch} value={ch}>
                {ch}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={followUpFilter} onValueChange={(v) => v && setFollowUpFilter(v)}>
          <SelectTrigger className="w-36">
            <SelectValue placeholder="Follow-up" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="All">All Follow-ups</SelectItem>
            {["Scheduled", "Completed", "Overdue", "No Follow-up"].map((st) => (
              <SelectItem key={st} value={st}>
                {st}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </FilterToolbar>

      {filtered.length === 0 ? (
        <EmptyState title="No interactions match filters" />
      ) : (
        <div className="space-y-3">
          {filtered.map((item) => {
            const client = getClientById(item.clientId);
            const handler = getMemberById(item.handledById);
            const project = item.projectId ? getProjectById(item.projectId) : undefined;
            return (
              <Card key={item.id}>
                <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-start sm:justify-between">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="outline" className="gap-1">
                        <MessageSquareIcon className="size-3" />
                        {item.channel}
                      </Badge>
                      <Badge variant="secondary">{item.direction}</Badge>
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
                    <Link
                      href={`/sales/activities/${item.id}`}
                      className="block text-sm font-semibold hover:text-primary"
                    >
                      {item.subject}
                    </Link>
                    <p className="text-xs text-muted-foreground">{item.summary}</p>
                    <div className="flex flex-wrap gap-4 pt-1 text-[11px] text-muted-foreground">
                      <span>Client: {client?.companyName} ({item.clientContactName})</span>
                      <span>Handled by: {handler?.name}</span>
                      {item.nextFollowUpAt ? (
                        <span>Next follow-up: {formatDate(item.nextFollowUpAt)}</span>
                      ) : null}
                    </div>
                  </div>
                  <div className="shrink-0 text-right text-xs text-muted-foreground">
                    {formatDateTime(item.occurredAt)}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Log Client Interaction</DialogTitle>
            <DialogDescription>Temporary demo entry — adds to local timeline state.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleLogInteraction} className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <Field>
                <FieldLabel>Client</FieldLabel>
                <Select value={clientId} onValueChange={(v) => v && setClientId(v)}>
                  <SelectTrigger>
                    <SelectValue>{getClientById(clientId)?.companyName ?? clientId}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {AGENCY_CLIENTS.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.companyName}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <Field>
                <FieldLabel>Channel</FieldLabel>
                <Select
                  value={channel}
                  onValueChange={(v) => v && setChannel(v as CommunicationChannel)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {["Zoom", "Slack", "Email", "WhatsApp", "Phone", "Upwork"].map((ch) => (
                      <SelectItem key={ch} value={ch}>
                        {ch}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            </div>
            <Field>
              <FieldLabel>Subject *</FieldLabel>
              <Input value={subject} onChange={(e) => setSubject(e.target.value)} />
            </Field>
            <Field>
              <FieldLabel>Interaction Summary *</FieldLabel>
              <Textarea rows={3} value={summary} onChange={(e) => setSummary(e.target.value)} />
            </Field>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>
                Cancel
              </Button>
              <Button type="submit">Save Interaction</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </PageContainer>
  );
}
