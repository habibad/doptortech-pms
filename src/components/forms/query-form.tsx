"use client";

import { useState } from "react";
import { toast } from "sonner";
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
import { AGENCY_CLIENTS, AGENCY_MEMBERS, type ClientQuery, type QueryStatus } from "@/data";

interface QueryFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialQuery?: ClientQuery;
  onSave: (query: ClientQuery) => void;
}

const QUERY_STATUS_OPTIONS: QueryStatus[] = [
  "New",
  "Assigned",
  "Contacted",
  "Qualified",
  "Proposal Sent",
  "Negotiation",
  "Won",
  "Lost",
];

export function QueryFormDialog({
  open,
  onOpenChange,
  initialQuery,
  onSave,
}: QueryFormDialogProps) {
  const salesMembers = AGENCY_MEMBERS.filter(
    (m) => m.previewRole === "SALES_MEMBER" || m.previewRole === "SALES_MANAGER",
  );

  const [subject, setSubject] = useState(initialQuery?.subject ?? "");
  const [clientId, setClientId] = useState(initialQuery?.clientId ?? AGENCY_CLIENTS[0].id);
  const [contactName, setContactName] = useState(initialQuery?.contactName ?? "");
  const [leadSource, setLeadSource] = useState<ClientQuery["leadSource"]>(
    initialQuery?.leadSource ?? "Inbound Web",
  );
  const [estimatedBudget, setEstimatedBudget] = useState(
    String(initialQuery?.estimatedBudget ?? 20000),
  );
  const [status, setStatus] = useState<QueryStatus>(initialQuery?.status ?? "New");
  const [assignedSalesMemberId, setAssignedSalesMemberId] = useState(
    initialQuery?.assignedSalesMemberId ?? salesMembers[0]?.id ?? "",
  );
  const [requirements, setRequirements] = useState(initialQuery?.requirements ?? "");
  const [errorMsg, setErrorMsg] = useState("");

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!subject.trim() || !requirements.trim()) {
      setErrorMsg("Subject and client requirements are required.");
      return;
    }

    const client = AGENCY_CLIENTS.find((c) => c.id === clientId);
    const resolvedContact =
      contactName.trim() || client?.contacts.find((c) => c.isPrimary)?.name || "Primary Contact";

    const updated: ClientQuery = initialQuery
      ? {
          ...initialQuery,
          subject: subject.trim(),
          clientId,
          contactName: resolvedContact,
          leadSource,
          estimatedBudget: Math.max(0, Number(estimatedBudget) || 0),
          status,
          assignedSalesMemberId: assignedSalesMemberId || undefined,
          requirements: requirements.trim(),
          lastActivityAt: "2026-12-08",
        }
      : {
          id: `qry-${Date.now()}`,
          queryCode: `QRY-2026-${Math.floor(200 + Math.random() * 700)}`,
          clientId,
          contactName: resolvedContact,
          subject: subject.trim(),
          requirements: requirements.trim(),
          services: ["Web Application"],
          leadSource,
          estimatedBudget: Math.max(0, Number(estimatedBudget) || 0),
          currency: "USD",
          assignedSalesMemberId: assignedSalesMemberId || undefined,
          receivedAt: "2026-12-08",
          lastActivityAt: "2026-12-08",
          status,
          activities: [],
          assignmentHistory: [],
        };

    onSave(updated);
    toast.success(
      initialQuery
        ? `Updated ${updated.queryCode} in temporary demo state.`
        : `Created ${updated.queryCode} in temporary demo state.`,
    );
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{initialQuery ? `Edit ${initialQuery.queryCode}` : "Create Client Query"}</DialogTitle>
          <DialogDescription>
            Temporary local demo form — changes update UI state only without database persistence.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          {errorMsg ? (
            <p className="rounded-md bg-destructive/10 px-3 py-2 text-xs text-destructive">{errorMsg}</p>
          ) : null}

          <Field>
            <FieldLabel>Query Subject *</FieldLabel>
            <Input
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="e.g., Custom B2B Logistics Portal"
            />
          </Field>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field>
              <FieldLabel>Client</FieldLabel>
              <Select value={clientId} onValueChange={(v) => v && setClientId(v)}>
                <SelectTrigger>
                  <SelectValue>
                    {AGENCY_CLIENTS.find((c) => c.id === clientId)?.companyName ?? clientId}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {AGENCY_CLIENTS.map((client) => (
                    <SelectItem key={client.id} value={client.id}>
                      {client.companyName}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>

            <Field>
              <FieldLabel>Contact Person</FieldLabel>
              <Input
                value={contactName}
                onChange={(e) => setContactName(e.target.value)}
                placeholder="Primary contact name"
              />
            </Field>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Field>
              <FieldLabel>Lead Source</FieldLabel>
              <Select
                value={leadSource}
                onValueChange={(v) => v && setLeadSource(v as ClientQuery["leadSource"])}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {["Inbound Web", "Clutch", "Referral", "LinkedIn", "Upwork"].map((src) => (
                    <SelectItem key={src} value={src}>
                      {src}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>

            <Field>
              <FieldLabel>Est. Budget (USD)</FieldLabel>
              <Input
                type="number"
                value={estimatedBudget}
                onChange={(e) => setEstimatedBudget(e.target.value)}
              />
            </Field>

            <Field>
              <FieldLabel>Status</FieldLabel>
              <Select value={status} onValueChange={(v) => v && setStatus(v as QueryStatus)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {QUERY_STATUS_OPTIONS.map((st) => (
                    <SelectItem key={st} value={st}>
                      {st}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          </div>

          <Field>
            <FieldLabel>Assigned Sales Member</FieldLabel>
            <Select
              value={assignedSalesMemberId}
              onValueChange={(v) => v && setAssignedSalesMemberId(v)}
            >
              <SelectTrigger>
                <SelectValue placeholder="Unassigned">
                  {(() => {
                    const m = salesMembers.find((item) => item.id === assignedSalesMemberId);
                    return m ? `${m.name} (${m.designation})` : "Unassigned";
                  })()}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {salesMembers.map((m) => (
                  <SelectItem key={m.id} value={m.id}>
                    {m.name} ({m.designation})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>

          <Field>
            <FieldLabel>Client Requirements *</FieldLabel>
            <Textarea
              rows={3}
              value={requirements}
              onChange={(e) => setRequirements(e.target.value)}
              placeholder="Summarize technical and business scope..."
            />
          </Field>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit">{initialQuery ? "Save Changes" : "Create Query"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
