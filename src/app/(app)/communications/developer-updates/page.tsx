"use client";

import Link from "next/link";
import { useState } from "react";
import { PlusIcon } from "lucide-react";
import { toast } from "sonner";
import { PageContainer } from "@/components/layout/page-container";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { UserAvatar } from "@/components/shared/user-avatar";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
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
  DEVELOPER_UPDATES,
  PROJECTS,
  getMemberById,
  getProjectById,
  type DeveloperUpdate,
} from "@/data";
import { formatDate } from "@/lib/utils";

export default function DeveloperUpdatesPage() {
  const [updates, setUpdates] = useState<DeveloperUpdate[]>(DEVELOPER_UPDATES);
  const [open, setOpen] = useState(false);
  const [projectId, setProjectId] = useState(PROJECTS[0].id);
  const [progress, setProgress] = useState("");
  const [completedWork, setCompletedWork] = useState("");
  const [blockers, setBlockers] = useState("");
  const [pendingWork, setPendingWork] = useState("");

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!progress.trim()) {
      toast.error("Technical progress summary is required.");
      return;
    }
    const created: DeveloperUpdate = {
      id: `du-${Date.now()}`,
      projectId,
      authorId: "emp-fahim",
      updateDate: "2026-12-08",
      technicalProgress: progress.trim(),
      completedWork: completedWork.trim() || "Sprint tasks progressed.",
      currentBlockers: blockers.trim() || "None.",
      pendingWork: pendingWork.trim() || "Continue milestone implementation.",
      supportRequired: blockers.trim() ? "PM review requested." : "None.",
      hasBlocker: Boolean(blockers.trim() && blockers.trim().toLowerCase() !== "none"),
    };
    setUpdates((prev) => [created, ...prev]);
    setProgress("");
    setCompletedWork("");
    setBlockers("");
    setPendingWork("");
    setOpen(false);
    toast.success("Developer update posted in temporary demo state.");
  };

  return (
    <PageContainer>
      <PageHeader
        title="Developer Technical Updates"
        description="Engineering progress reports, completed work, active blockers, and PM support requests."
        actions={
          <Button size="sm" onClick={() => setOpen(true)}>
            <PlusIcon className="mr-1.5 size-4" />
            Post Technical Update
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
                {upd.hasBlocker ? (
                  <StatusBadge status="Blocked" />
                ) : (
                  <StatusBadge status="In Progress" />
                )}
              </CardHeader>
              <CardContent className="space-y-2 text-xs">
                <p className="text-sm font-medium text-foreground">{upd.technicalProgress}</p>
                <div className="grid grid-cols-1 gap-3 rounded-md bg-muted/40 p-3 md:grid-cols-2 lg:grid-cols-4">
                  <div>
                    <span className="font-semibold text-foreground">Completed Work:</span>
                    <p className="mt-0.5 text-muted-foreground">{upd.completedWork}</p>
                  </div>
                  <div>
                    <span className="font-semibold text-foreground">Current Blockers:</span>
                    <p className="mt-0.5 text-muted-foreground">{upd.currentBlockers}</p>
                  </div>
                  <div>
                    <span className="font-semibold text-foreground">Pending Work:</span>
                    <p className="mt-0.5 text-muted-foreground">{upd.pendingWork}</p>
                  </div>
                  <div>
                    <span className="font-semibold text-foreground">Support Required:</span>
                    <p className="mt-0.5 text-muted-foreground">{upd.supportRequired}</p>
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
            <DialogTitle>Post Developer Technical Update</DialogTitle>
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
              <FieldLabel>Technical Progress Summary *</FieldLabel>
              <Textarea rows={2} value={progress} onChange={(e) => setProgress(e.target.value)} />
            </Field>
            <Field>
              <FieldLabel>Completed Work</FieldLabel>
              <Input value={completedWork} onChange={(e) => setCompletedWork(e.target.value)} />
            </Field>
            <Field>
              <FieldLabel>Current Blockers (leave blank if none)</FieldLabel>
              <Input value={blockers} onChange={(e) => setBlockers(e.target.value)} />
            </Field>
            <Field>
              <FieldLabel>Pending Work</FieldLabel>
              <Input value={pendingWork} onChange={(e) => setPendingWork(e.target.value)} />
            </Field>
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
