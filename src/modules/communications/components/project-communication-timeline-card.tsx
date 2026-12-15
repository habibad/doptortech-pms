"use client";

import { useCallback, useEffect, useState } from "react";
import { LockIcon, MessageSquarePlusIcon, RefreshCwIcon, UsersIcon } from "lucide-react";
import { toast } from "sonner";
import { StatusBadge } from "@/components/shared/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { CommunicationChannel, CommunicationDirection } from "@/generated/prisma/enums";
import {
  ALL_COMMUNICATION_CHANNELS,
  COMMUNICATION_CHANNEL_LABELS,
  type ProjectCommunicationTimelineItemDto,
} from "@/modules/communications";
import { HANDOVER_STATUS_LABELS } from "@/modules/handovers";
import { formatDate, formatDateTime } from "@/lib/utils";

const SELECT_CLS =
  "h-9 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground shadow-xs outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30";

interface ProjectCommunicationTimelineCardProps {
  projectId: string;
  contacts: Array<{ id: string; name: string; email: string }>;
  canRecordClientInteraction: boolean;
  isLocked: boolean;
  onParentRefresh: () => void;
}

export function ProjectCommunicationTimelineCard({
  projectId,
  contacts,
  canRecordClientInteraction,
  isLocked,
  onParentRefresh,
}: ProjectCommunicationTimelineCardProps) {
  const [items, setItems] = useState<ProjectCommunicationTimelineItemDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [reloadNonce, setReloadNonce] = useState(0);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [contactId, setContactId] = useState(contacts[0]?.id ?? "");
  const [channel, setChannel] = useState<CommunicationChannel>("EMAIL");
  const [direction, setDirection] = useState<CommunicationDirection>("OUTBOUND");
  const [subject, setSubject] = useState("");
  const [summary, setSummary] = useState("");
  const [outcome, setOutcome] = useState("");
  const [nextFollowUpAt, setNextFollowUpAt] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const refresh = useCallback(() => {
    setReloadNonce((n) => n + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function loadTimeline() {
      try {
        const res = await fetch(`/api/projects/${projectId}/communications`, {
          cache: "no-store",
        });
        const json = (await res.json()) as {
          success: boolean;
          data?: { items: ProjectCommunicationTimelineItemDto[] };
        };
        if (!cancelled && res.ok && json.success && json.data) {
          setItems(json.data.items);
        }
      } catch {
        // Ignore transient network errors
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void loadTimeline();
    return () => {
      cancelled = true;
    };
  }, [projectId, reloadNonce]);

  async function handleLogInteraction(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setFormError(null);
    try {
      const res = await fetch("/api/communications/interactions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId,
          clientContactId: contactId || null,
          channel,
          direction,
          subject: subject.trim(),
          summary: summary.trim(),
          outcome: outcome.trim() || null,
          nextFollowUpAt: nextFollowUpAt || null,
        }),
      });
      const json = (await res.json()) as {
        success: boolean;
        error?: { message?: string };
      };
      if (!res.ok || !json.success) {
        setFormError(json.error?.message ?? "Failed to log client interaction.");
        return;
      }
      toast.success("Manual client interaction logged to communication timeline.");
      setDialogOpen(false);
      setSubject("");
      setSummary("");
      setOutcome("");
      setNextFollowUpAt("");
      window.dispatchEvent(new CustomEvent("doptortech:notifications-changed"));
      refresh();
      onParentRefresh();
    } catch {
      setFormError("Network error recording client interaction.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
        <div>
          <CardTitle className="text-base">Centralized Project Communication Timeline</CardTitle>
          <CardDescription>
            Chronological client-facing interactions (manually logged) clearly separated from internal
            sales notes, developer updates, and shift handovers.
          </CardDescription>
        </div>
        <div className="flex items-center gap-1.5">
          <Button size="xs" variant="outline" onClick={refresh}>
            <RefreshCwIcon className="mr-1 size-3" />
            Refresh
          </Button>
          {canRecordClientInteraction && !isLocked ? (
            <Button
              size="xs"
              onClick={() => {
                setFormError(null);
                setContactId(contacts[0]?.id ?? "");
                setDialogOpen(true);
              }}
            >
              <MessageSquarePlusIcon className="mr-1 size-3" />
              Log Client Interaction
            </Button>
          ) : null}
        </div>
      </CardHeader>
      <CardContent className="space-y-2.5">
        {loading ? (
          <p className="text-xs text-muted-foreground">Loading communication timeline...</p>
        ) : items.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            No client interactions, internal notes, or handover records logged for this project yet.
          </p>
        ) : (
          items.map((item) => (
            <div
              key={item.id}
              className={`rounded-md border p-3 text-xs ${
                item.isInternalOnly
                  ? "border-slate-200 bg-muted/30 dark:border-slate-800"
                  : "border-blue-200 bg-blue-50/40 dark:border-blue-900 dark:bg-blue-950/20"
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  {item.isInternalOnly ? (
                    <Badge variant="secondary" className="gap-1 text-[10px]">
                      <LockIcon className="size-2.5" />
                      Internal Only
                    </Badge>
                  ) : (
                    <Badge className="gap-1 bg-blue-600 text-[10px] text-white">
                      <UsersIcon className="size-2.5" />
                      Client-Facing ({item.directionLabel})
                    </Badge>
                  )}
                  <Badge variant="outline" className="text-[10px]">
                    {item.channelOrType}
                  </Badge>
                  {item.handoverStatus ? (
                    <StatusBadge status={HANDOVER_STATUS_LABELS[item.handoverStatus]} />
                  ) : null}
                  {item.relatedCode ? (
                    <span className="font-mono text-[10px] text-muted-foreground">
                      {item.relatedCode}
                    </span>
                  ) : null}
                </div>
                <span className="text-[11px] text-muted-foreground">
                  {formatDateTime(item.occurredAt)}
                </span>
              </div>
              <div className="mt-1.5 font-semibold text-foreground">{item.title}</div>
              <p className="mt-0.5 whitespace-pre-wrap text-muted-foreground">{item.body}</p>
              <div className="mt-1.5 flex flex-wrap gap-3 text-[11px] text-muted-foreground">
                <span>
                  By {item.actorName} ({item.actorDesignation})
                </span>
                {item.contactName ? <span>Contact: {item.contactName}</span> : null}
                {item.outcome ? <span>Outcome: {item.outcome}</span> : null}
                {item.nextFollowUpAt ? (
                  <span>Next Follow-Up: {formatDate(item.nextFollowUpAt)}</span>
                ) : null}
              </div>
            </div>
          ))
        )}
      </CardContent>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Log Manual Client Interaction</DialogTitle>
            <DialogDescription>
              Records an external client email, call, or meeting on this project timeline.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleLogInteraction} className="space-y-3">
            {formError ? (
              <div className="rounded border border-destructive/30 bg-destructive/10 p-2 text-xs text-destructive">
                {formError}
              </div>
            ) : null}
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label>Channel *</Label>
                <select
                  value={channel}
                  onChange={(e) => setChannel(e.target.value as CommunicationChannel)}
                  className={SELECT_CLS}
                >
                  {ALL_COMMUNICATION_CHANNELS.map((ch) => (
                    <option key={ch} value={ch}>
                      {COMMUNICATION_CHANNEL_LABELS[ch]}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <Label>Direction *</Label>
                <select
                  value={direction}
                  onChange={(e) => setDirection(e.target.value as CommunicationDirection)}
                  className={SELECT_CLS}
                >
                  <option value="OUTBOUND">Outbound</option>
                  <option value="INBOUND">Inbound</option>
                </select>
              </div>
            </div>
            {contacts.length > 0 ? (
              <div className="space-y-1">
                <Label>Client Contact</Label>
                <select
                  value={contactId}
                  onChange={(e) => setContactId(e.target.value)}
                  className={SELECT_CLS}
                >
                  {contacts.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.email})
                    </option>
                  ))}
                </select>
              </div>
            ) : null}
            <div className="space-y-1">
              <Label>Subject *</Label>
              <Input required value={subject} onChange={(e) => setSubject(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label>Summary *</Label>
              <Textarea required rows={3} value={summary} onChange={(e) => setSummary(e.target.value)} />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label>Outcome</Label>
                <Input value={outcome} onChange={(e) => setOutcome(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label>Next Follow-up Date</Label>
                <Input type="date" value={nextFollowUpAt} onChange={(e) => setNextFollowUpAt(e.target.value)} />
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? "Logging..." : "Log Interaction"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
