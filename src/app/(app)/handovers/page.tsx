"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowLeftRightIcon, PlusIcon } from "lucide-react";
import { toast } from "sonner";
import { PageContainer } from "@/components/layout/page-container";
import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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
  AGENCY_MEMBERS,
  PROJECTS,
  SHIFT_HANDOVER_NOTES,
  getClientById,
  getMemberById,
  getProjectById,
  type ShiftHandoverNote,
} from "@/data";
import { formatDateTime } from "@/lib/utils";

export default function HandoversPage() {
  const router = useRouter();
  const [handovers, setHandovers] = useState<ShiftHandoverNote[]>(SHIFT_HANDOVER_NOTES);
  const [dialogOpen, setDialogOpen] = useState(false);

  const salesMembers = AGENCY_MEMBERS.filter(
    (m) => m.previewRole === "SALES_MEMBER" || m.previewRole === "SALES_MANAGER",
  );

  const [projectId, setProjectId] = useState(PROJECTS[0].id);
  const [incomingId, setIncomingId] = useState(salesMembers[0]?.id ?? "");
  const [lastCommunication, setLastCommunication] = useState("");
  const [conversationStatus, setConversationStatus] = useState("");
  const [latestRequirements, setLatestRequirements] = useState("");
  const [pendingActions, setPendingActions] = useState("");
  const [importantNotes, setImportantNotes] = useState("");
  const [nextFollowUpAt, setNextFollowUpAt] = useState("2026-12-10");

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (
      !lastCommunication.trim() ||
      !conversationStatus.trim() ||
      !latestRequirements.trim() ||
      !pendingActions.trim() ||
      !nextFollowUpAt
    ) {
      toast.error("All mandatory shift handover fields (*) must be completed.");
      return;
    }

    const created: ShiftHandoverNote = {
      id: `hnd-${Date.now()}`,
      handoverCode: `HND-2026-${Math.floor(100 + Math.random() * 899)}`,
      projectId,
      outgoingEmployeeId: "emp-sarah",
      incomingEmployeeId: incomingId,
      lastCommunication: lastCommunication.trim(),
      conversationStatus: conversationStatus.trim(),
      latestRequirements: latestRequirements.trim(),
      pendingActions: pendingActions.trim(),
      importantNotes: importantNotes.trim() || "None.",
      nextFollowUpAt,
      handoverAt: new Date().toISOString(),
      acknowledgementStatus: "Pending",
    };

    setHandovers((prev) => [created, ...prev]);
    setLastCommunication("");
    setConversationStatus("");
    setLatestRequirements("");
    setPendingActions("");
    setImportantNotes("");
    setDialogOpen(false);
    toast.success(`Created mandatory shift handover ${created.handoverCode} (demo state).`);
  };

  const columns: DataTableColumn<ShiftHandoverNote>[] = [
    {
      key: "code",
      header: "Handover ID",
      cell: (row) => (
        <Link
          href={`/handovers/${row.id}`}
          onClick={(e) => e.stopPropagation()}
          className="font-mono text-xs font-semibold text-primary hover:underline"
        >
          {row.handoverCode}
        </Link>
      ),
    },
    {
      key: "project",
      header: "Project & Client",
      cell: (row) => {
        const prj = getProjectById(row.projectId);
        const client = prj ? getClientById(prj.clientId) : undefined;
        return (
          <div>
            <div className="font-medium">{prj?.title}</div>
            <div className="text-xs text-muted-foreground">
              {prj?.projectCode} · {client?.companyName}
            </div>
          </div>
        );
      },
    },
    {
      key: "outgoing",
      header: "Outgoing Sales",
      cell: (row) => <span className="text-xs">{getMemberById(row.outgoingEmployeeId)?.name}</span>,
    },
    {
      key: "incoming",
      header: "Incoming Sales",
      cell: (row) => <span className="text-xs font-medium">{getMemberById(row.incomingEmployeeId)?.name}</span>,
    },
    {
      key: "date",
      header: "Handover Date",
      sortValue: (row) => row.handoverAt,
      cell: (row) => <span className="text-xs text-muted-foreground">{formatDateTime(row.handoverAt)}</span>,
    },
    {
      key: "status",
      header: "Acknowledgement",
      cell: (row) => <StatusBadge status={row.acknowledgementStatus} />,
    },
  ];

  return (
    <PageContainer>
      <PageHeader
        title="Sales Shift Handovers"
        description="Structured shift continuity records ensuring zero missed client context across outgoing and incoming Sales Members."
        badge={
          <Badge variant="outline" className="gap-1">
            <ArrowLeftRightIcon className="size-3" />
            Mandatory Shift Protocol
          </Badge>
        }
        actions={
          <Button size="sm" onClick={() => setDialogOpen(true)}>
            <PlusIcon className="mr-1.5 size-4" />
            Create Shift Handover
          </Button>
        }
      />

      <DataTable
        data={handovers}
        columns={columns}
        getRowId={(row) => row.id}
        onRowClick={(row) => router.push(`/handovers/${row.id}`)}
      />

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>Mandatory Sales Shift Handover Form</DialogTitle>
            <DialogDescription>
              All fields marked with * are mandatory before handing over client responsibility.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field>
                <FieldLabel>Project *</FieldLabel>
                <Select value={projectId} onValueChange={(v) => v && setProjectId(v)}>
                  <SelectTrigger>
                    <SelectValue>
                      {(() => {
                        const p = getProjectById(projectId);
                        return p ? `${p.projectCode} — ${p.title}` : projectId;
                      })()}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {PROJECTS.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.projectCode} — {p.title}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <Field>
                <FieldLabel>Incoming Sales Member *</FieldLabel>
                <Select value={incomingId} onValueChange={(v) => v && setIncomingId(v)}>
                  <SelectTrigger>
                    <SelectValue>{getMemberById(incomingId)?.name ?? incomingId}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {salesMembers.map((m) => (
                      <SelectItem key={m.id} value={m.id}>
                        {m.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            </div>

            <Field>
              <FieldLabel>Last Client Communication *</FieldLabel>
              <Input
                value={lastCommunication}
                onChange={(e) => setLastCommunication(e.target.value)}
                placeholder="Channel, date, and key participant"
              />
            </Field>
            <Field>
              <FieldLabel>Current Conversation Status *</FieldLabel>
              <Input
                value={conversationStatus}
                onChange={(e) => setConversationStatus(e.target.value)}
                placeholder="e.g., Waiting on client IT credentials"
              />
            </Field>
            <Field>
              <FieldLabel>Latest Client Requirements *</FieldLabel>
              <Textarea
                rows={2}
                value={latestRequirements}
                onChange={(e) => setLatestRequirements(e.target.value)}
              />
            </Field>
            <Field>
              <FieldLabel>Pending Actions *</FieldLabel>
              <Textarea
                rows={2}
                value={pendingActions}
                onChange={(e) => setPendingActions(e.target.value)}
              />
            </Field>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field>
                <FieldLabel>Next Follow-up Date *</FieldLabel>
                <Input
                  type="date"
                  value={nextFollowUpAt}
                  onChange={(e) => setNextFollowUpAt(e.target.value)}
                />
              </Field>
              <Field>
                <FieldLabel>Important Notes</FieldLabel>
                <Input
                  value={importantNotes}
                  onChange={(e) => setImportantNotes(e.target.value)}
                  placeholder="Optional escalation context"
                />
              </Field>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>
                Cancel
              </Button>
              <Button type="submit">Submit Shift Handover</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </PageContainer>
  );
}
