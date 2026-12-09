"use client";

import Link from "next/link";
import { useState } from "react";
import { PlusIcon } from "lucide-react";
import { toast } from "sonner";
import { PageContainer } from "@/components/layout/page-container";
import { PageHeader } from "@/components/shared/page-header";
import { UserAvatar } from "@/components/shared/user-avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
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
import { PROJECTS, SALES_UPDATES, getMemberById, getProjectById, type SalesUpdate } from "@/data";
import { formatDate } from "@/lib/utils";

export default function SalesUpdatesPage() {
  const [updates, setUpdates] = useState<SalesUpdate[]>(SALES_UPDATES);
  const [open, setOpen] = useState(false);
  const [projectId, setProjectId] = useState(PROJECTS[0].id);
  const [summary, setSummary] = useState("");
  const [newReq, setNewReq] = useState("");
  const [pendingActions, setPendingActions] = useState("");
  const [nextDate, setNextDate] = useState("2026-12-12");
  const [notifyTeam, setNotifyTeam] = useState(true);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!summary.trim()) {
      toast.error("Client communication summary is required.");
      return;
    }
    const prj = getProjectById(projectId);
    const pmName = prj ? getMemberById(prj.projectManagerId)?.name : "PM";
    const devName = prj ? getMemberById(prj.primaryDeveloperId)?.name : "Developer";
    const created: SalesUpdate = {
      id: `su-${Date.now()}`,
      projectId,
      authorId: "emp-sarah",
      updateDate: "2026-12-08",
      clientCommunicationSummary: summary.trim(),
      newClientRequirements: newReq.trim() || "None.",
      nextFollowUpDate: nextDate,
      pendingActions: pendingActions.trim() || "Monitor next client check-in.",
      visibility: "Internal",
    };
    setUpdates((prev) => [created, ...prev]);
    setSummary("");
    setNewReq("");
    setPendingActions("");
    setOpen(false);
    toast.success(
      notifyTeam
        ? `Sales update posted & shared with PM (${pmName}) and Dev (${devName}) in demo state.`
        : "Sales update posted in temporary demo state.",
    );
  };

  return (
    <PageContainer>
      <PageHeader
        title="Sales Project Updates"
        description="Structured sales communication summaries, emerging client requirements, and follow-up commitments."
        actions={
          <Button size="sm" onClick={() => setOpen(true)}>
            <PlusIcon className="mr-1.5 size-4" />
            Post Sales Update
          </Button>
        }
      />

      <div className="space-y-4">
        {updates.map((upd) => {
          const author = getMemberById(upd.authorId);
          const project = getProjectById(upd.projectId);
          return (
            <Card key={upd.id}>
              <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-2">
                <div className="flex items-center gap-2.5">
                  <UserAvatar member={author} size="sm" />
                  <div>
                    <div className="text-sm font-semibold">{author?.name}</div>
                    <div className="text-xs text-muted-foreground">
                      {formatDate(upd.updateDate)} ·{" "}
                      <Link
                        href={`/projects/${project?.id}`}
                        className="font-mono font-medium text-primary hover:underline"
                      >
                        {project?.projectCode} — {project?.title}
                      </Link>
                    </div>
                  </div>
                </div>
                <Badge variant="outline">{upd.visibility}</Badge>
              </CardHeader>
              <CardContent className="space-y-2 text-xs">
                <p className="text-sm text-foreground">{upd.clientCommunicationSummary}</p>
                <div className="grid grid-cols-1 gap-2 rounded-md bg-muted/40 p-3 md:grid-cols-3">
                  <div>
                    <span className="font-semibold text-foreground">New Requirements:</span>
                    <p className="mt-0.5 text-muted-foreground">{upd.newClientRequirements}</p>
                  </div>
                  <div>
                    <span className="font-semibold text-foreground">Pending Actions:</span>
                    <p className="mt-0.5 text-muted-foreground">{upd.pendingActions}</p>
                  </div>
                  <div>
                    <span className="font-semibold text-foreground">Next Follow-up:</span>
                    <p className="mt-0.5 text-muted-foreground">
                      {upd.nextFollowUpDate ? formatDate(upd.nextFollowUpDate) : "—"}
                    </p>
                  </div>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Post Sales Project Update</DialogTitle>
            <DialogDescription>Temporary demo entry — stored in local UI state.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-3">
            <Field>
              <FieldLabel>Project</FieldLabel>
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
              <FieldLabel>Client Communication Summary *</FieldLabel>
              <Textarea rows={3} value={summary} onChange={(e) => setSummary(e.target.value)} />
            </Field>
            <Field>
              <FieldLabel>New Client Requirements</FieldLabel>
              <Input value={newReq} onChange={(e) => setNewReq(e.target.value)} />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field>
                <FieldLabel>Pending Actions</FieldLabel>
                <Input
                  value={pendingActions}
                  onChange={(e) => setPendingActions(e.target.value)}
                />
              </Field>
              <Field>
                <FieldLabel>Next Follow-up Date</FieldLabel>
                <Input type="date" value={nextDate} onChange={(e) => setNextDate(e.target.value)} />
              </Field>
            </div>
            <label className="flex cursor-pointer items-center gap-2 text-xs">
              <Checkbox checked={notifyTeam} onCheckedChange={(v) => setNotifyTeam(Boolean(v))} />
              <span>Notify Project Manager &amp; assigned Developers of new requirements</span>
            </label>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="submit">Post Update</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </PageContainer>
  );
}
