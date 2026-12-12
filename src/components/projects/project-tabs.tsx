"use client";

import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { ActivityFeed } from "@/components/dashboard/activity-feed";
import { ProjectTeamSection } from "@/components/projects/project-team-section";
import { useEffectiveCapabilities } from "@/hooks/use-effective-capabilities";
import { EmptyState } from "@/components/shared/empty-state";
import { PriorityBadge } from "@/components/shared/priority-badge";
import { ProgressIndicator } from "@/components/shared/progress-indicator";
import { StatusBadge } from "@/components/shared/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  CLIENT_INTERACTIONS,
  DELIVERABLES,
  DEVELOPER_UPDATES,
  MILESTONES,
  PROJECT_ACTIVITIES,
  PROJECT_TASKS,
  SALES_UPDATES,
  SHIFT_HANDOVER_NOTES,
  getClientById,
  getMemberById,
  type Project,
} from "@/data";
import { formatCurrency, formatDate, formatDateTime } from "@/lib/utils";

export function ProjectTabs({ project }: { project: Project }) {
  const capabilities = useEffectiveCapabilities();
  const [salesBriefVerified, setSalesBriefVerified] = useState(true);
  const [clientDeliveryConfirmed, setClientDeliveryConfirmed] = useState(
    project.status === "Delivered",
  );
  const client = getClientById(project.clientId);
  const projectTasks = PROJECT_TASKS.filter((t) => t.projectId === project.id);
  const totalTaskWeight = projectTasks.reduce((sum, t) => sum + t.weight, 0);
  const weightedTaskProgress =
    totalTaskWeight > 0
      ? Math.round(
          projectTasks.reduce((sum, t) => sum + t.weight * t.progress, 0) / totalTaskWeight,
        )
      : project.progress;
  const completedTasksCount = projectTasks.filter((t) => t.status === "Approved / Completed").length;
  const projectMilestones = MILESTONES.filter((m) => m.projectId === project.id);
  const projectActivities = PROJECT_ACTIVITIES.filter((a) => a.projectId === project.id);
  const salesUpdates = SALES_UPDATES.filter((u) => u.projectId === project.id);
  const devUpdates = DEVELOPER_UPDATES.filter((u) => u.projectId === project.id);
  const interactions = CLIENT_INTERACTIONS.filter((c) => c.projectId === project.id);
  const handovers = SHIFT_HANDOVER_NOTES.filter((h) => h.projectId === project.id);
  const deliverables = DELIVERABLES.filter((d) => d.projectId === project.id);

  return (
    <Tabs defaultValue="overview" className="space-y-4">
      <TabsList className="!h-auto w-full flex-wrap justify-start gap-1 p-1">
        <TabsTrigger value="overview">Overview</TabsTrigger>
        <TabsTrigger value="team">Team</TabsTrigger>
        <TabsTrigger value="tasks">Tasks ({projectTasks.length})</TabsTrigger>
        <TabsTrigger value="milestones">Milestones ({projectMilestones.length})</TabsTrigger>
        <TabsTrigger value="activity">Activity</TabsTrigger>
        <TabsTrigger value="sales-updates">Sales Updates</TabsTrigger>
        <TabsTrigger value="dev-updates">Developer Updates</TabsTrigger>
        <TabsTrigger value="client-comms">Client Communication</TabsTrigger>
        <TabsTrigger value="handovers">Handover Notes</TabsTrigger>
        <TabsTrigger value="deliverables">Deliverables ({deliverables.length})</TabsTrigger>
        <TabsTrigger value="scope">Scope History</TabsTrigger>
        <TabsTrigger value="files">Files ({project.files.length})</TabsTrigger>
      </TabsList>

      {/* 1. Overview */}
      <TabsContent value="overview" className="space-y-4">
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle className="text-base">Project Summary &amp; Approved Scope</CardTitle>
              <CardDescription>{project.description}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4 text-sm">
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                <div>
                  <div className="text-xs text-muted-foreground">Budget</div>
                  <div className="font-semibold">
                    {formatCurrency(project.budget, project.currency)}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-muted-foreground">Launch Date</div>
                  <div className="font-medium">{formatDate(project.launchDate)}</div>
                </div>
                <div>
                  <div className="text-xs text-muted-foreground">Deadline</div>
                  <div className="font-medium">{formatDate(project.deadline)}</div>
                </div>
                <div>
                  <div className="text-xs text-muted-foreground">Client</div>
                  <Link
                    href={`/clients/${project.clientId}`}
                    className="font-medium text-primary hover:underline"
                  >
                    {client?.companyName}
                  </Link>
                </div>
              </div>

              <ProgressIndicator value={project.progress} label="Overall Execution Progress" />
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-muted/20 px-3 py-2 text-xs text-muted-foreground">
                <span>
                  Task-weight calculation:{" "}
                  <strong className="text-foreground">{weightedTaskProgress}%</strong> weighted
                  across {totalTaskWeight} task weight pts ({completedTasksCount}/
                  {projectTasks.length} tasks completed — task completion does not auto-mark
                  Delivered)
                </span>
                <div className="flex items-center gap-2">
                  <Badge variant={clientDeliveryConfirmed ? "default" : "outline"}>
                    {clientDeliveryConfirmed
                      ? "Client Delivery Confirmed"
                      : "Client Delivery Pending Sign-off"}
                  </Badge>
                  {(capabilities.role === "ADMIN_CEO" || capabilities.role === "PROJECT_MANAGER") &&
                  !clientDeliveryConfirmed ? (
                    <Button
                      size="xs"
                      variant="outline"
                      onClick={() => {
                        setClientDeliveryConfirmed(true);
                        toast.success("Separate Client Delivery Confirmation recorded (demo).");
                      }}
                    >
                      Confirm Client Delivery
                    </Button>
                  ) : null}
                </div>
              </div>

              <div className="rounded-lg border bg-muted/30 p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold">
                      Initial Client Sales Brief (v{project.salesBrief.versionNumber})
                    </span>
                    <Badge variant={salesBriefVerified ? "default" : "secondary"} className="text-[10px]">
                      {salesBriefVerified
                        ? "Sales Manager Verified · Dev Ready"
                        : "Required Before Dev Starts"}
                    </Badge>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] text-muted-foreground">
                      By {getMemberById(project.salesBrief.createdById)?.name}
                    </span>
                    {capabilities.canAssignSalesMember ? (
                      <Button
                        size="xs"
                        variant="outline"
                        onClick={() => {
                          setSalesBriefVerified((prev) => !prev);
                          toast.success("Updated Initial Client Sales Brief review status (demo).");
                        }}
                      >
                        {salesBriefVerified ? "Mark Needs Update" : "Verify Sales Brief"}
                      </Button>
                    ) : null}
                  </div>
                </div>
                <p className="text-xs text-foreground">
                  <strong>Requirements:</strong> {project.salesBrief.clientRequirements}
                </p>
                <p className="text-xs text-muted-foreground">
                  <strong>Agreed Scope:</strong> {project.salesBrief.agreedScope}
                </p>
                <p className="text-xs text-muted-foreground">
                  <strong>Important Notes:</strong> {project.salesBrief.importantNotes}
                </p>
              </div>
            </CardContent>
          </Card>

          <div className="space-y-4">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base">Upcoming Milestones</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2.5">
                {projectMilestones.length === 0 ? (
                  <p className="text-xs text-muted-foreground">No milestones configured.</p>
                ) : (
                  projectMilestones.map((ms) => (
                    <Link
                      key={ms.id}
                      href={`/milestones/${ms.id}`}
                      className="block rounded-md border p-2.5 hover:bg-muted/40"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-xs font-semibold">{ms.title}</span>
                        <StatusBadge status={ms.status} />
                      </div>
                      <div className="mt-1 text-[11px] text-muted-foreground">
                        Due {formatDate(ms.deadline)} · {ms.progress}%
                      </div>
                    </Link>
                  ))
                )}
              </CardContent>
            </Card>

            <ActivityFeed
              activities={projectActivities}
              title="Recent Project Activity"
              description="Latest logged milestones & updates"
              limit={3}
            />
          </div>
        </div>
      </TabsContent>

      {/* 2. Team */}
      <TabsContent value="team">
        <ProjectTeamSection project={project} />
      </TabsContent>

      {/* 3. Tasks */}
      <TabsContent value="tasks">
        {projectTasks.length === 0 ? (
          <EmptyState title="No tasks assigned to this project yet" />
        ) : (
          <Card>
            <CardContent className="space-y-2.5 pt-6">
              {projectTasks.map((task) => (
                <Link
                  key={task.id}
                  href={`/tasks/${task.id}`}
                  className="flex flex-col gap-2 rounded-lg border p-3 hover:bg-muted/40 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-primary">
                        {task.taskCode}
                      </span>
                      <PriorityBadge priority={task.priority} />
                      <StatusBadge status={task.status} />
                    </div>
                    <div className="mt-1 text-sm font-medium">{task.title}</div>
                  </div>
                  <div className="flex items-center gap-4 text-xs text-muted-foreground">
                    <span>Weight: {task.weight}</span>
                    <span>Due {formatDate(task.deadline)}</span>
                  </div>
                </Link>
              ))}
            </CardContent>
          </Card>
        )}
      </TabsContent>

      {/* 4. Milestones */}
      <TabsContent value="milestones">
        {projectMilestones.length === 0 ? (
          <EmptyState title="No milestones defined" />
        ) : (
          <div className="space-y-3">
            {projectMilestones.map((ms) => (
              <Card key={ms.id}>
                <CardContent className="space-y-2 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Link
                      href={`/milestones/${ms.id}`}
                      className="text-sm font-semibold hover:text-primary"
                    >
                      {ms.title}
                    </Link>
                    <StatusBadge status={ms.status} />
                  </div>
                  <p className="text-xs text-muted-foreground">{ms.description}</p>
                  <div className="flex flex-wrap justify-between gap-2 text-xs text-muted-foreground">
                    <span>
                      {formatDate(ms.startDate)} → {formatDate(ms.deadline)}
                    </span>
                    <span>PM: {getMemberById(ms.responsiblePmId)?.name}</span>
                  </div>
                  <ProgressIndicator value={ms.progress} />
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </TabsContent>

      {/* 5. Activity */}
      <TabsContent value="activity">
        {projectActivities.length === 0 ? (
          <EmptyState title="No timeline events recorded yet" />
        ) : (
          <ActivityFeed
            activities={projectActivities}
            title="Project Activity Timeline"
            description="Chronological audit trail of assignments, updates, and reviews"
            limit={20}
          />
        )}
      </TabsContent>

      {/* 6. Sales Updates */}
      <TabsContent value="sales-updates">
        {salesUpdates.length === 0 ? (
          <EmptyState title="No sales updates posted yet" />
        ) : (
          <div className="space-y-3">
            {salesUpdates.map((upd) => (
              <Card key={upd.id}>
                <CardContent className="space-y-2 p-4 text-sm">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold">{getMemberById(upd.authorId)?.name}</span>
                    <Badge variant="outline">{upd.visibility}</Badge>
                  </div>
                  <p className="text-foreground">{upd.clientCommunicationSummary}</p>
                  <p className="text-xs text-muted-foreground">
                    <strong>New Requirements:</strong> {upd.newClientRequirements}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    <strong>Pending Actions:</strong> {upd.pendingActions}
                  </p>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </TabsContent>

      {/* 7. Developer Updates */}
      <TabsContent value="dev-updates">
        {devUpdates.length === 0 ? (
          <EmptyState title="No developer updates posted yet" />
        ) : (
          <div className="space-y-3">
            {devUpdates.map((upd) => (
              <Card key={upd.id}>
                <CardContent className="space-y-2 p-4 text-sm">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold">{getMemberById(upd.authorId)?.name}</span>
                    <div className="flex items-center gap-2">
                      {upd.hasBlocker ? <StatusBadge status="Blocked" /> : null}
                      <span className="text-xs text-muted-foreground">
                        {formatDate(upd.updateDate)}
                      </span>
                    </div>
                  </div>
                  <p className="font-medium text-foreground">{upd.technicalProgress}</p>
                  <p className="text-xs text-muted-foreground">
                    <strong>Completed:</strong> {upd.completedWork}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    <strong>Blockers:</strong> {upd.currentBlockers}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    <strong>Next:</strong> {upd.pendingWork}
                  </p>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </TabsContent>

      {/* 8. Client Communication */}
      <TabsContent value="client-comms">
        {interactions.length === 0 ? (
          <EmptyState title="No client communication logged yet" />
        ) : (
          <div className="space-y-3">
            {interactions.map((item) => (
              <Card key={item.id}>
                <CardContent className="space-y-1.5 p-4 text-sm">
                  <div className="flex items-center justify-between">
                    <Badge variant="outline">{item.channel}</Badge>
                    <span className="text-xs text-muted-foreground">
                      {formatDateTime(item.occurredAt)}
                    </span>
                  </div>
                  <div className="font-semibold">{item.subject}</div>
                  <p className="text-xs text-muted-foreground">{item.summary}</p>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </TabsContent>

      {/* 9. Handover Notes */}
      <TabsContent value="handovers">
        {handovers.length === 0 ? (
          <EmptyState title="No shift handover notes for this project" />
        ) : (
          <div className="space-y-3">
            {handovers.map((hnd) => (
              <Link key={hnd.id} href={`/handovers/${hnd.id}`} className="block">
                <Card className="hover:border-primary/40">
                  <CardContent className="space-y-2 p-4 text-sm">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-xs font-semibold text-primary">
                        {hnd.handoverCode}
                      </span>
                      <StatusBadge status={hnd.acknowledgementStatus} />
                    </div>
                    <p className="text-xs text-foreground">{hnd.pendingActions}</p>
                    <p className="text-[11px] text-muted-foreground">
                      {getMemberById(hnd.outgoingEmployeeId)?.name} →{" "}
                      {getMemberById(hnd.incomingEmployeeId)?.name}
                    </p>
                  </CardContent>
                </Card>
              </Link>
            ))}
          </div>
        )}
      </TabsContent>

      {/* 10. Deliverables */}
      <TabsContent value="deliverables">
        {deliverables.length === 0 ? (
          <EmptyState title="No deliverables submitted yet" />
        ) : (
          <div className="space-y-3">
            {deliverables.map((del) => (
              <Link key={del.id} href={`/deliverables/${del.id}`} className="block">
                <Card className="hover:border-primary/40">
                  <CardContent className="flex items-center justify-between p-4 text-sm">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-primary">
                          {del.deliverableCode} (v{del.versionNumber})
                        </span>
                        <StatusBadge status={del.status} />
                      </div>
                      <div className="mt-1 font-medium">{del.title}</div>
                      <div className="text-xs text-muted-foreground">{del.latestFeedback}</div>
                    </div>
                    <span className="text-xs text-muted-foreground">
                      {formatDate(del.submittedAt)}
                    </span>
                  </CardContent>
                </Card>
              </Link>
            ))}
          </div>
        )}
      </TabsContent>

      {/* 11. Scope History */}
      <TabsContent value="scope" className="space-y-3">
        <div className="rounded-lg border bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
          <strong>Scope Governance:</strong> Scope changes require explicit PM/Admin approval and
          create a new scope version without silently modifying existing approved tasks.
        </div>
        {project.scopeHistory.length === 0 ? (
          <EmptyState title="No scope change requests recorded" />
        ) : (
          <div className="space-y-3">
            {project.scopeHistory.map((sc) => (
              <Card key={sc.id}>
                <CardContent className="space-y-1.5 p-4 text-sm">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold">
                      Version {sc.versionNumber} — {sc.changeType}
                    </span>
                    <StatusBadge status={sc.status} />
                  </div>
                  <p className="text-xs text-muted-foreground">{sc.changeReason}</p>
                  <div className="grid grid-cols-1 gap-2 rounded bg-muted/40 p-2 text-xs sm:grid-cols-2">
                    <div>
                      <strong>Previous:</strong> {sc.oldValue}
                    </div>
                    <div>
                      <strong>Proposed:</strong> {sc.proposedValue}
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </TabsContent>

      {/* 12. Files */}
      <TabsContent value="files">
        {project.files.length === 0 ? (
          <EmptyState title="No project attachments uploaded" />
        ) : (
          <Card>
            <CardContent className="space-y-2 pt-6">
              {project.files.map((file) => (
                <div
                  key={file.id}
                  className="flex items-center justify-between rounded-lg border p-3 text-sm"
                >
                  <div>
                    <div className="font-medium">{file.name}</div>
                    <div className="text-xs text-muted-foreground">
                      {file.purpose} · {file.size} · Uploaded by{" "}
                      {getMemberById(file.uploadedById)?.name}
                    </div>
                  </div>
                  <span className="text-xs text-muted-foreground">
                    {formatDate(file.uploadedAt)}
                  </span>
                </div>
              ))}
            </CardContent>
          </Card>
        )}
      </TabsContent>
    </Tabs>
  );
}
