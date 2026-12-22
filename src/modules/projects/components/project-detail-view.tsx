"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangleIcon,
  ArrowLeftIcon,
  CheckCircle2Icon,
  Edit3Icon,
  FileTextIcon,
  ShieldCheckIcon,
  TruckIcon,
  UserPlusIcon,
} from "lucide-react";
import { toast } from "sonner";
import { PageContainer } from "@/components/layout/page-container";
import { useAuthorization } from "@/components/providers/auth-session-provider";
import { EmptyState } from "@/components/shared/empty-state";
import { LoadingSkeleton } from "@/components/shared/loading-skeleton";
import { PageHeader } from "@/components/shared/page-header";
import { PriorityBadge } from "@/components/shared/priority-badge";
import { ProgressIndicator } from "@/components/shared/progress-indicator";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import type { PriorityLevel, ProjectAssignmentRole, ProjectStatus } from "@/generated/prisma/enums";
import { useEffectiveCapabilities } from "@/hooks/use-effective-capabilities";
import { PERMISSION_CODES } from "@/modules/auth";
import {
  PRIORITY_LABELS,
  PRIORITY_LEVELS,
  PROJECT_ASSIGNMENT_ROLE_LABELS,
  PROJECT_STATUSES,
  PROJECT_STATUS_LABELS,
  type AssignableEmployeeOptionDto,
  type ProjectDetailDto,
} from "@/modules/projects";
import { formatCurrency, formatDate, formatDateTime } from "@/lib/utils";
import { ProjectExecutionTabs } from "./project-execution-tabs";

const SELECT_CLS =
  "h-9 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground shadow-xs outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30";

export function ProjectDetailView({ projectId }: { projectId: string }) {
  const { user, hasPermission } = useAuthorization();
  const capabilities = useEffectiveCapabilities();

  const [project, setProject] = useState<ProjectDetailDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Edit project settings modal
  const [editOpen, setEditOpen] = useState(false);
  const [editTitle, setEditTitle] = useState("");
  const [editDesc, setEditDesc] = useState("");
  const [editPriority, setEditPriority] = useState<PriorityLevel>("MEDIUM");
  const [editPriorityReason, setEditPriorityReason] = useState("");
  const [editStatus, setEditStatus] = useState<ProjectStatus>("LAUNCHED");
  const [editDeadline, setEditDeadline] = useState("");

  // High Priority Escalation / Acknowledgement / Resolution modals
  const [escalateOpen, setEscalateOpen] = useState(false);
  const [escalateReason, setEscalateReason] = useState("");
  const [ackOpen, setAckOpen] = useState(false);
  const [ackNote, setAckNote] = useState("");
  const [resolveOpen, setResolveOpen] = useState(false);
  const [resolveSolverId, setResolveSolverId] = useState("");
  const [resolveSummary, setResolveSummary] = useState("");
  const [resolveNextPriority, setResolveNextPriority] = useState<"MEDIUM" | "LOW">("MEDIUM");

  // Team assignment modal
  const [assignOpen, setAssignOpen] = useState(false);
  const [assignRole, setAssignRole] = useState<ProjectAssignmentRole>("PRIMARY_DEVELOPER");
  const [assignEmployeeId, setAssignEmployeeId] = useState("");
  const [assignReason, setAssignReason] = useState("");

  // Sales Brief modal
  const [briefOpen, setBriefOpen] = useState(false);
  const [briefReqs, setBriefReqs] = useState("");
  const [briefScope, setBriefScope] = useState("");
  const [briefDeliverables, setBriefDeliverables] = useState("");
  const [briefBudget, setBriefBudget] = useState("");
  const [briefCommitments, setBriefCommitments] = useState("");
  const [briefDiscussions, setBriefDiscussions] = useState("");
  const [briefDeadlines, setBriefDeadlines] = useState("");
  const [briefRefs, setBriefRefs] = useState("");
  const [briefNotes, setBriefNotes] = useState("");

  // Client approval modal
  const [clientApprovalOpen, setClientApprovalOpen] = useState(false);
  const [approvalContactId, setApprovalContactId] = useState("");
  const [approvalStatus, setApprovalStatus] = useState<"APPROVED" | "REVISION_REQUESTED">("APPROVED");
  const [approvalRef, setApprovalRef] = useState("");
  const [approvalNotes, setApprovalNotes] = useState("");

  // Final delivery modal
  const [deliveryOpen, setDeliveryOpen] = useState(false);
  const [deliveryNotes, setDeliveryNotes] = useState("");

  const refresh = useCallback(() => {
    setErrorMessage(null);
    setReloadNonce((n) => n + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const res = await fetch(`/api/projects/${projectId}`, { cache: "no-store" });
        const payload = (await res.json()) as {
          success: boolean;
          data?: ProjectDetailDto;
          error?: { message?: string };
        };
        if (!res.ok || !payload.success || !payload.data) {
          throw new Error(payload.error?.message ?? "Project not found.");
        }
        if (!cancelled) {
          setProject(payload.data);
          setErrorMessage(null);
        }
      } catch (err) {
        if (!cancelled) {
          setErrorMessage(err instanceof Error ? err.message : "Failed to load project.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [projectId, reloadNonce]);

  if (loading && !project) {
    return (
      <PageContainer>
        <LoadingSkeleton rows={6} />
      </PageContainer>
    );
  }

  if (errorMessage || !project) {
    return (
      <PageContainer>
        <EmptyState
          title="Project unavailable"
          description={errorMessage ?? "The requested project could not be loaded."}
          action={
            <Button variant="outline" render={<Link href="/projects/my-projects" />}>
              Back to My Projects
            </Button>
          }
        />
      </PageContainer>
    );
  }

  const currentEmpId = user?.employeeId ?? null;
  const activeAssignments = project.assignments.filter((a) => a.endedAt === null);
  const pastAssignments = project.assignments.filter((a) => a.endedAt !== null);

  const isSystemAdmin = hasPermission(PERMISSION_CODES.SYSTEM_MANAGE);
  const isProjectPm =
    Boolean(currentEmpId) &&
    activeAssignments.some(
      (a) => a.assignmentRole === "PROJECT_MANAGER" && a.employee.id === currentEmpId,
    );
  const isProjectSm =
    Boolean(currentEmpId) &&
    activeAssignments.some(
      (a) => a.assignmentRole === "SALES_MANAGER" && a.employee.id === currentEmpId,
    );
  const isProjectSalesMember =
    Boolean(currentEmpId) &&
    activeAssignments.some(
      (a) => a.assignmentRole === "SALES_MEMBER" && a.employee.id === currentEmpId,
    );
  const isProjectDev =
    Boolean(currentEmpId) &&
    activeAssignments.some(
      (a) =>
        (a.assignmentRole === "PRIMARY_DEVELOPER" ||
          a.assignmentRole === "SECONDARY_DEVELOPER" ||
          a.assignmentRole === "ADDITIONAL_DEVELOPER") &&
        a.employee.id === currentEmpId,
    );

  const canManageExecution =
    capabilities.canManageMilestonesTasks && (isSystemAdmin || isProjectPm);
  const canAssignManagers = capabilities.canAssignPmSm;
  const canAssignDevelopers =
    capabilities.canAssignDevelopers && (isSystemAdmin || isProjectPm);
  const canAssignSalesMember =
    capabilities.canAssignSalesMember && (isSystemAdmin || isProjectSm);
  const canVerifyBrief =
    hasPermission(PERMISSION_CODES.PROJECTS_VERIFY_SALES_BRIEF) &&
    (isSystemAdmin || isProjectSm);
  const canAuthorBrief = isSystemAdmin || isProjectSalesMember || isProjectSm;
  const canSubmitDeliverable =
    capabilities.canSubmitDeliverable && (isSystemAdmin || isProjectDev);
  const canReviewDeliverable =
    hasPermission(PERMISSION_CODES.DELIVERABLES_REVIEW) && (isSystemAdmin || isProjectPm);
  const canConfirmDelivery =
    hasPermission(PERMISSION_CODES.PROJECTS_CONFIRM_DELIVERY) && (isSystemAdmin || isProjectPm);
  const canRecordClientApproval =
    isSystemAdmin ||
    ((hasPermission(PERMISSION_CODES.PROJECTS_CONFIRM_DELIVERY) ||
      hasPermission(PERMISSION_CODES.PROJECTS_VERIFY_SALES_BRIEF) ||
      hasPermission(PERMISSION_CODES.HANDOVERS_SUBMIT)) &&
      (isProjectPm || isProjectSm || isProjectSalesMember));
  const canPostDevUpdate = isSystemAdmin || isProjectPm || isProjectDev;
  const canPostSalesUpdate = isSystemAdmin || isProjectSm || isProjectSalesMember;
  const canRequestScopeChange =
    isSystemAdmin || isProjectPm || isProjectSm || isProjectSalesMember;

  const isLocked = project.status === "DELIVERED" || project.status === "CANCELLED";
  const latestBrief = project.salesBriefs[0] ?? null;
  const activeHighPriority = project.activeHighPriority;
  const myHighPriorityAck = activeHighPriority?.developerAcknowledgements.find(
    (d) => d.employeeId === currentEmpId,
  );
  const hasSalesOrAdminRole = Boolean(
    user?.roles.some(
      (r) => r === "SALES_MEMBER" || r === "SALES_MANAGER" || r === "ADMIN_CEO",
    ),
  );
  const canEscalateHighPriority =
    !isLocked &&
    !activeHighPriority &&
    (isSystemAdmin ||
      isProjectPm ||
      isProjectSm ||
      isProjectSalesMember ||
      ((Boolean(user?.roles.includes("SALES_MEMBER")) ||
        Boolean(user?.roles.includes("SALES_MANAGER"))) &&
        hasPermission(PERMISSION_CODES.PROJECTS_READ_ALL)));
  const canAcknowledgeHighPriority =
    !isLocked && Boolean(activeHighPriority) && isProjectDev && !myHighPriorityAck?.acknowledged;
  const canResolveHighPriority =
    !isLocked && Boolean(activeHighPriority) && hasSalesOrAdminRole;

  const activeProjectDevelopers = activeAssignments.filter(
    (a) =>
      a.assignmentRole === "PRIMARY_DEVELOPER" ||
      a.assignmentRole === "SECONDARY_DEVELOPER" ||
      a.assignmentRole === "ADDITIONAL_DEVELOPER",
  );
  const solverOptions =
    activeProjectDevelopers.length > 0
      ? activeProjectDevelopers.map((a) => ({
          employeeId: a.employee.id,
          name: a.employee.name,
          designation: `${a.employee.designation} (${PROJECT_ASSIGNMENT_ROLE_LABELS[a.assignmentRole]})`,
        }))
      : project.candidates.developers.map((d) => ({
          employeeId: d.employeeId,
          name: d.name,
          designation: d.designation,
        }));

  function candidatesForRole(role: ProjectAssignmentRole): AssignableEmployeeOptionDto[] {
    if (!project) return [];
    if (role === "PROJECT_MANAGER") return project.candidates.projectManagers;
    if (role === "SALES_MANAGER") return project.candidates.salesManagers;
    if (role === "SALES_MEMBER") return project.candidates.salesMembers;
    return project.candidates.developers;
  }

  function openAssignDialog(role: ProjectAssignmentRole) {
    setFormError(null);
    setAssignRole(role);
    const list = candidatesForRole(role);
    setAssignEmployeeId(list[0]?.employeeId ?? "");
    setAssignReason("");
    setAssignOpen(true);
  }

  async function handleAssignMember(e: React.FormEvent) {
    e.preventDefault();
    if (!project || !assignEmployeeId) return;
    setSubmitting(true);
    setFormError(null);
    try {
      const res = await fetch(`/api/projects/${project.id}/assignments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          employeeId: assignEmployeeId,
          assignmentRole: assignRole,
          assignmentReason: assignReason || null,
        }),
      });
      const payload = (await res.json()) as {
        success: boolean;
        data?: ProjectDetailDto;
        error?: { message?: string };
      };
      if (!res.ok || !payload.success || !payload.data) {
        setFormError(payload.error?.message ?? "Failed to assign team member.");
        return;
      }
      toast.success(`Assigned ${PROJECT_ASSIGNMENT_ROLE_LABELS[assignRole]}.`);
      setAssignOpen(false);
      setProject(payload.data);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Network error assigning team member.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleEndAssignment(assignmentId: string) {
    if (!project) return;
    try {
      const res = await fetch(`/api/projects/${project.id}/assignments/${assignmentId}`, {
        method: "DELETE",
      });
      const payload = (await res.json()) as {
        success: boolean;
        data?: ProjectDetailDto;
        error?: { message?: string };
      };
      if (!res.ok || !payload.success || !payload.data) {
        toast.error(payload.error?.message ?? "Unable to end assignment.");
        return;
      }
      toast.success("Assignment ended (history preserved).");
      setProject(payload.data);
    } catch {
      toast.error("Network error ending assignment.");
    }
  }

  function openBriefDialog() {
    if (!project) return;
    setFormError(null);
    setBriefReqs(latestBrief?.clientRequirements ?? project.description);
    setBriefScope(latestBrief?.agreedScope ?? project.description);
    setBriefDeliverables(latestBrief?.expectedDeliverables ?? "");
    setBriefBudget(
      latestBrief?.agreedBudget ?? `${project.budget} ${project.currency}`,
    );
    setBriefCommitments(latestBrief?.clientCommitments ?? "");
    setBriefDiscussions(latestBrief?.previousDiscussions ?? "");
    setBriefDeadlines(latestBrief?.importantDeadlines ?? `Target deadline: ${project.deadline}`);
    setBriefRefs(latestBrief?.referenceLinks ?? "");
    setBriefNotes(latestBrief?.importantNotes ?? "");
    setBriefOpen(true);
  }

  async function handleSaveBrief(e: React.FormEvent) {
    e.preventDefault();
    if (!project) return;
    setSubmitting(true);
    setFormError(null);
    try {
      const res = await fetch(`/api/projects/${project.id}/sales-briefs`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clientRequirements: briefReqs,
          agreedScope: briefScope,
          expectedDeliverables: briefDeliverables || null,
          agreedBudget: briefBudget,
          clientCommitments: briefCommitments,
          previousDiscussions: briefDiscussions || null,
          importantDeadlines: briefDeadlines || null,
          referenceLinks: briefRefs || null,
          importantNotes: briefNotes || null,
        }),
      });
      const payload = (await res.json()) as {
        success: boolean;
        data?: ProjectDetailDto;
        error?: { message?: string };
      };
      if (!res.ok || !payload.success || !payload.data) {
        setFormError(payload.error?.message ?? "Failed to create Sales Brief.");
        return;
      }
      toast.success("New Initial Client Sales Brief version saved (verification required).");
      setBriefOpen(false);
      setProject(payload.data);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Network error creating Sales Brief.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleVerifyBrief(briefId: string) {
    if (!project) return;
    try {
      const res = await fetch(`/api/projects/${project.id}/sales-briefs/${briefId}/verify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const payload = (await res.json()) as {
        success: boolean;
        data?: ProjectDetailDto;
        error?: { message?: string };
      };
      if (!res.ok || !payload.success || !payload.data) {
        toast.error(payload.error?.message ?? "Unable to verify Sales Brief.");
        return;
      }
      toast.success("Sales Brief version verified.");
      setProject(payload.data);
    } catch {
      toast.error("Network error verifying Sales Brief.");
    }
  }

  async function handleSaveProjectSettings(e: React.FormEvent) {
    e.preventDefault();
    if (!project) return;
    if (
      editPriority === "HIGH" &&
      project.priority !== "HIGH" &&
      editPriorityReason.trim().length < 5
    ) {
      setFormError("Please enter a High Priority escalation reason (at least 5 characters).");
      return;
    }
    setSubmitting(true);
    setFormError(null);
    try {
      const res = await fetch(`/api/projects/${project.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: editTitle,
          description: editDesc,
          priority: editPriority,
          status: editStatus,
          deadline: editDeadline,
          ...(editPriorityReason.trim().length > 0 ? { reason: editPriorityReason.trim() } : {}),
        }),
      });
      const payload = (await res.json()) as {
        success: boolean;
        data?: ProjectDetailDto;
        error?: { message?: string };
      };
      if (!res.ok || !payload.success || !payload.data) {
        setFormError(payload.error?.message ?? "Failed to update project.");
        return;
      }
      toast.success("Project updated.");
      setEditOpen(false);
      setProject(payload.data);
      window.dispatchEvent(new CustomEvent("doptortech:notifications-changed"));
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Network error updating project.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleEscalateHighPriority(e: React.FormEvent) {
    e.preventDefault();
    if (!project) return;
    setSubmitting(true);
    setFormError(null);
    try {
      const res = await fetch(`/api/projects/${project.id}/high-priority/escalate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: escalateReason }),
      });
      const payload = (await res.json()) as {
        success: boolean;
        data?: ProjectDetailDto;
        error?: { message?: string };
      };
      if (!res.ok || !payload.success || !payload.data) {
        setFormError(payload.error?.message ?? "Failed to escalate project to High Priority.");
        return;
      }
      toast.success("Project escalated to High Priority. Assigned developers have been notified.");
      setEscalateOpen(false);
      setEscalateReason("");
      setProject(payload.data);
      window.dispatchEvent(new CustomEvent("doptortech:notifications-changed"));
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Network error escalating priority.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleAcknowledgeHighPriority(e: React.FormEvent) {
    e.preventDefault();
    if (!project) return;
    setSubmitting(true);
    setFormError(null);
    try {
      const res = await fetch(`/api/projects/${project.id}/high-priority/acknowledge`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ note: ackNote || null }),
      });
      const payload = (await res.json()) as {
        success: boolean;
        data?: ProjectDetailDto;
        error?: { message?: string };
      };
      if (!res.ok || !payload.success || !payload.data) {
        setFormError(payload.error?.message ?? "Failed to acknowledge High Priority.");
        return;
      }
      toast.success("High Priority escalation acknowledged.");
      setAckOpen(false);
      setAckNote("");
      setProject(payload.data);
      window.dispatchEvent(new CustomEvent("doptortech:notifications-changed"));
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Network error submitting acknowledgement.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleResolveHighPriority(e: React.FormEvent) {
    e.preventDefault();
    if (!project || !resolveSolverId) return;
    setSubmitting(true);
    setFormError(null);
    try {
      const res = await fetch(`/api/projects/${project.id}/high-priority/resolve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          solvedByDeveloperId: resolveSolverId,
          resolutionSummary: resolveSummary,
          postResolutionPriority: resolveNextPriority,
        }),
      });
      const payload = (await res.json()) as {
        success: boolean;
        data?: ProjectDetailDto;
        error?: { message?: string };
      };
      if (!res.ok || !payload.success || !payload.data) {
        setFormError(payload.error?.message ?? "Failed to resolve High Priority.");
        return;
      }
      toast.success("High Priority resolved and removed from active dashboard alerts.");
      setResolveOpen(false);
      setResolveSummary("");
      setProject(payload.data);
      window.dispatchEvent(new CustomEvent("doptortech:notifications-changed"));
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Network error resolving High Priority.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRecordClientApproval(e: React.FormEvent) {
    e.preventDefault();
    if (!project) return;
    setSubmitting(true);
    setFormError(null);
    try {
      const res = await fetch(`/api/projects/${project.id}/client-approval`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clientContactId: approvalContactId,
          approvalStatus: approvalStatus,
          approvalReference: approvalRef || null,
          approvalNotes: approvalNotes || null,
        }),
      });
      const payload = (await res.json()) as {
        success: boolean;
        data?: ProjectDetailDto;
        error?: { message?: string };
      };
      if (!res.ok || !payload.success || !payload.data) {
        setFormError(payload.error?.message ?? "Failed to record client approval.");
        return;
      }
      toast.success("Client approval recorded internally. Confirm final delivery when ready.");
      setClientApprovalOpen(false);
      setProject(payload.data);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Network error recording approval.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleConfirmDelivery(e: React.FormEvent) {
    e.preventDefault();
    if (!project) return;
    setSubmitting(true);
    setFormError(null);
    try {
      const res = await fetch(`/api/projects/${project.id}/confirm-delivery`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ deliveryNotes: deliveryNotes || null }),
      });
      const payload = (await res.json()) as {
        success: boolean;
        data?: ProjectDetailDto;
        error?: { message?: string };
      };
      if (!res.ok || !payload.success || !payload.data) {
        setFormError(payload.error?.message ?? "Failed to confirm final delivery.");
        return;
      }
      toast.success(`Project ${project.projectCode} officially delivered.`);
      setDeliveryOpen(false);
      setProject(payload.data);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Network error confirming delivery.");
    } finally {
      setSubmitting(false);
    }
  }

  const progress = Math.round(Number(project.progressPercent));
  const assignableEditStatuses = PROJECT_STATUSES.filter(
    (st) => st !== "DELIVERED" && st !== "CANCELLED" && st !== "DRAFT",
  );

  return (
    <PageContainer>
      <div className="mb-2">
        <Link
          href={hasPermission(PERMISSION_CODES.PROJECTS_READ_ALL) ? "/projects" : "/projects/my-projects"}
          className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeftIcon className="size-3.5" />
          Back to Projects
        </Link>
      </div>

      <PageHeader
        title={`${project.projectCode} — ${project.title}`}
        description={`${project.client.companyName} · Deal ${project.dealDetail.dealCode} · Launch ${formatDate(project.launchDate)} · Deadline ${formatDate(project.deadline)}`}
        badge={
          <div className="flex flex-wrap items-center gap-1.5">
            <PriorityBadge priority={PRIORITY_LABELS[project.priority] as never} />
            <StatusBadge status={PROJECT_STATUS_LABELS[project.status]} />
          </div>
        }
        actions={
          <div className="flex flex-wrap gap-2">
            {canEscalateHighPriority ? (
              <Button
                variant="outline"
                size="sm"
                className="border-amber-500/60 text-amber-700 hover:bg-amber-500/10 dark:text-amber-300"
                onClick={() => {
                  setFormError(null);
                  setEscalateReason("");
                  setEscalateOpen(true);
                }}
              >
                <AlertTriangleIcon className="mr-1.5 size-3.5" />
                Escalate to High Priority
              </Button>
            ) : null}
            {canAcknowledgeHighPriority ? (
              <Button
                size="sm"
                variant="default"
                onClick={() => {
                  setFormError(null);
                  setAckNote("");
                  setAckOpen(true);
                }}
              >
                <CheckCircle2Icon className="mr-1.5 size-3.5" />
                Acknowledge High Priority
              </Button>
            ) : null}
            {canResolveHighPriority ? (
              <Button
                size="sm"
                variant="default"
                onClick={() => {
                  setFormError(null);
                  setResolveSolverId(solverOptions[0]?.employeeId ?? "");
                  setResolveSummary("");
                  setResolveNextPriority(
                    activeHighPriority?.previousPriority === "LOW" ? "LOW" : "MEDIUM",
                  );
                  setResolveOpen(true);
                }}
              >
                <ShieldCheckIcon className="mr-1.5 size-3.5" />
                Resolve High Priority
              </Button>
            ) : null}
            {canManageExecution && !isLocked ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setFormError(null);
                  setEditTitle(project.title);
                  setEditDesc(project.description);
                  setEditPriority(project.priority);
                  setEditPriorityReason("");
                  setEditStatus(project.status);
                  setEditDeadline(project.deadline);
                  setEditOpen(true);
                }}
              >
                <Edit3Icon className="mr-1.5 size-3.5" />
                Edit Project
              </Button>
            ) : null}
            {canRecordClientApproval && !isLocked ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setFormError(null);
                  setApprovalContactId(project.clientContacts[0]?.id ?? "");
                  setApprovalStatus("APPROVED");
                  setApprovalRef("");
                  setApprovalNotes("");
                  setClientApprovalOpen(true);
                }}
              >
                Record Client Approval
              </Button>
            ) : null}
            {canConfirmDelivery && !isLocked && project.clientApprovalStatus === "APPROVED" ? (
              <Button
                size="sm"
                onClick={() => {
                  setFormError(null);
                  setDeliveryNotes("");
                  setDeliveryOpen(true);
                }}
              >
                <TruckIcon className="mr-1.5 size-3.5" />
                Confirm Final Delivery
              </Button>
            ) : null}
          </div>
        }
      />

      {activeHighPriority ? (
        <Card className="mb-4 border-amber-500/60 bg-amber-500/5">
          <CardContent className="space-y-3 p-4">
            <div className="flex flex-col justify-between gap-3 md:flex-row md:items-start">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <AlertTriangleIcon className="size-4 text-amber-600 dark:text-amber-400" />
                  <span className="text-sm font-semibold">Active High Priority Escalation</span>
                  <Badge variant="destructive" className="text-[11px]">
                    UNRESOLVED
                  </Badge>
                  <Badge variant="outline" className="text-[11px]">
                    {activeHighPriority.daysElapsed === 0
                      ? "Escalated today"
                      : activeHighPriority.daysElapsed === 1
                        ? "1 day passed"
                        : `${activeHighPriority.daysElapsed} days passed`}
                  </Badge>
                </div>
                <p className="text-xs text-foreground">
                  <span className="font-medium text-muted-foreground">Escalation Reason:</span>{" "}
                  {activeHighPriority.reason}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  Escalated by {activeHighPriority.escalatedByName} on{" "}
                  {formatDateTime(activeHighPriority.escalatedAt)} · Daily reminders sent through
                  Day {activeHighPriority.lastReminderDaySent}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {canAcknowledgeHighPriority ? (
                  <Button
                    size="sm"
                    onClick={() => {
                      setFormError(null);
                      setAckNote("");
                      setAckOpen(true);
                    }}
                  >
                    Acknowledge High Priority
                  </Button>
                ) : null}
                {canResolveHighPriority ? (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setFormError(null);
                      setResolveSolverId(solverOptions[0]?.employeeId ?? "");
                      setResolveSummary("");
                      setResolveNextPriority(
                        activeHighPriority.previousPriority === "LOW" ? "LOW" : "MEDIUM",
                      );
                      setResolveOpen(true);
                    }}
                  >
                    Resolve High Priority
                  </Button>
                ) : null}
              </div>
            </div>

            <div className="space-y-1.5 border-t pt-2.5">
              <div className="text-xs font-medium text-muted-foreground">
                Developer Acknowledgements ({activeHighPriority.acknowledgedCount}/
                {activeHighPriority.requiredDeveloperCount})
              </div>
              {activeHighPriority.developerAcknowledgements.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  No developers are currently assigned to this project.
                </p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {activeHighPriority.developerAcknowledgements.map((ack) => (
                    <div
                      key={ack.id}
                      className="flex items-center gap-1.5 rounded-md border bg-background px-2.5 py-1 text-xs"
                    >
                      <span className="font-medium">{ack.employeeName}</span>
                      <Badge variant={ack.acknowledged ? "secondary" : "outline"} className="text-[10px]">
                        {ack.acknowledged
                          ? `Acknowledged ${ack.acknowledgedAt ? formatDate(ack.acknowledgedAt) : ""}`
                          : "Pending Ack"}
                      </Badge>
                      {ack.note ? (
                        <span className="text-[11px] text-muted-foreground">({ack.note})</span>
                      ) : null}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      ) : null}

      <Tabs defaultValue="overview" className="space-y-4">
        <TabsList className="flex h-auto flex-wrap justify-start">
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="team">Team ({activeAssignments.length})</TabsTrigger>
          <TabsTrigger value="brief">Sales Brief ({project.salesBriefs.length})</TabsTrigger>
          <TabsTrigger value="milestones">Milestones ({project.milestones.length})</TabsTrigger>
          <TabsTrigger value="tasks">Tasks ({project.tasks.length})</TabsTrigger>
          <TabsTrigger value="deliverables">Deliverables ({project.deliverables.length})</TabsTrigger>
          <TabsTrigger value="scope">Scope Changes ({project.scopeChanges.length})</TabsTrigger>
          <TabsTrigger value="updates">Updates &amp; Timeline</TabsTrigger>
        </TabsList>

        {/* OVERVIEW TAB */}
        <TabsContent value="overview" className="space-y-4">
          <div className="grid gap-4 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <CardHeader>
                <CardTitle className="text-base">Execution Overview & Weighted Progress</CardTitle>
                <CardDescription>
                  Server-calculated from leaf-level task weights (parent tasks are never
                  double-counted).
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4 text-sm">
                <ProgressIndicator value={progress} />
                <p className="whitespace-pre-wrap text-xs leading-relaxed text-muted-foreground">
                  {project.description}
                </p>
                <div className="grid grid-cols-2 gap-3 border-t pt-3 sm:grid-cols-4">
                  <div>
                    <div className="text-xs text-muted-foreground">Contract Budget</div>
                    <div className="font-semibold tabular-nums">
                      {formatCurrency(Number(project.budget), project.currency)}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-muted-foreground">Origin Deal</div>
                    <Link
                      href={`/sales/deals/${project.dealDetail.id}`}
                      className="font-mono text-xs font-semibold text-primary hover:underline"
                    >
                      {project.dealDetail.dealCode}
                    </Link>
                  </div>
                  <div>
                    <div className="text-xs text-muted-foreground">Launched By</div>
                    <div className="text-xs font-medium">{project.launchedByName}</div>
                  </div>
                  <div>
                    <div className="text-xs text-muted-foreground">Target Deadline</div>
                    <div className="text-xs font-medium">{formatDate(project.deadline)}</div>
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5 border-t pt-3">
                  {project.services.map((s) => (
                    <Badge key={s.id} variant="secondary" className="text-xs">
                      {s.serviceName}
                    </Badge>
                  ))}
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">Governance & Completion Gates</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                <div className="rounded-md border p-2.5">
                  <div className="font-semibold">1. Initial Client Sales Brief</div>
                  {project.verifiedSalesBriefId ? (
                    <div className="mt-1 text-emerald-700">
                      ✓ Version v{project.verifiedBriefVersion} verified by{" "}
                      {project.salesBriefVerifiedByName}
                      {project.salesBriefVerifiedAt
                        ? ` (${formatDate(project.salesBriefVerifiedAt)})`
                        : ""}
                    </div>
                  ) : (
                    <div className="mt-1 text-amber-700">
                      Pending Sales Manager verification (development execution gated)
                    </div>
                  )}
                </div>

                <div className="rounded-md border p-2.5">
                  <div className="font-semibold">2. Client Approval (Internal Record)</div>
                  {project.clientApprovalStatus ? (
                    <div className="mt-1 space-y-0.5">
                      <div>
                        Status: <strong>{project.clientApprovalStatus}</strong>
                      </div>
                      {project.clientApprovedBy ? (
                        <div className="text-muted-foreground">
                          Contact: {project.clientApprovedBy.name} ({project.clientApprovedBy.email})
                        </div>
                      ) : null}
                      {project.clientApprovalReference ? (
                        <div className="text-muted-foreground">
                          Ref: {project.clientApprovalReference}
                        </div>
                      ) : null}
                    </div>
                  ) : (
                    <div className="mt-1 text-muted-foreground">
                      Not recorded yet (recorded internally against ClientContact)
                    </div>
                  )}
                </div>

                <div className="rounded-md border p-2.5">
                  <div className="font-semibold">3. Final Delivery Confirmation</div>
                  {project.deliveryConfirmedAt ? (
                    <div className="mt-1 text-emerald-700">
                      ✓ Confirmed by {project.deliveryConfirmedByName} on{" "}
                      {formatDateTime(project.deliveryConfirmedAt)}
                    </div>
                  ) : (
                    <div className="mt-1 text-muted-foreground">
                      Separate final sign-off required by authorized PM/Admin after Client Approval.
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>
          </div>

          {project.highPriorityCases.length > 0 ? (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">High Priority Escalation &amp; Resolution History</CardTitle>
                <CardDescription>
                  Complete audit trail of high-priority reasons, developer acknowledgements, solver
                  attribution, and resolution notes.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                {project.highPriorityCases.map((hp) => (
                  <div key={hp.id} className="space-y-1.5 rounded-md border p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Badge variant={hp.status === "ACTIVE" ? "destructive" : "secondary"}>
                          {hp.status}
                        </Badge>
                        <span className="font-semibold">Escalated by {hp.escalatedByName}</span>
                      </div>
                      <span className="text-muted-foreground">{formatDateTime(hp.escalatedAt)}</span>
                    </div>
                    <div>
                      <span className="font-medium text-muted-foreground">Reason:</span> {hp.reason}
                    </div>
                    <div className="text-muted-foreground">
                      Acknowledgements: {hp.acknowledgedCount}/{hp.requiredDeveloperCount}
                    </div>
                    {hp.status === "RESOLVED" ? (
                      <div className="mt-1.5 rounded bg-emerald-500/10 p-2 text-emerald-900 dark:text-emerald-200">
                        <div>
                          <strong>Solved By:</strong> {hp.solvedByDeveloperName ?? "N/A"}{" "}
                          {hp.solvedByDeveloperDesignation ? `(${hp.solvedByDeveloperDesignation})` : ""}
                          {" · "}
                          <strong>Verified By:</strong> {hp.resolvedByName ?? "N/A"} on{" "}
                          {hp.resolvedAt ? formatDateTime(hp.resolvedAt) : ""}
                        </div>
                        <div className="mt-0.5">
                          <strong>How It Was Solved:</strong> {hp.resolutionSummary}
                        </div>
                      </div>
                    ) : null}
                  </div>
                ))}
              </CardContent>
            </Card>
          ) : null}
        </TabsContent>

        {/* TEAM & ASSIGNMENTS TAB */}
        <TabsContent value="team" className="space-y-4">
          <Card className="border-blue-200/80 bg-blue-50/40 dark:border-blue-900 dark:bg-blue-950/20">
            <CardContent className="flex items-start gap-2.5 p-3.5 text-xs">
              <ShieldCheckIcon className="mt-0.5 size-4 shrink-0 text-blue-600" />
              <div>
                <strong>Assignment Governance:</strong> Project Assigner assigns Project Manager
                and Sales Manager. Only the Project Manager (never Developers or Project Assigner)
                assigns Primary, Secondary, and Additional Developers. Sales Manager assigns the
                dedicated Sales Member. All historical assignments remain preserved.
              </div>
            </CardContent>
          </Card>

          <div className="flex flex-wrap gap-2">
            {canAssignManagers && !isLocked ? (
              <>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => openAssignDialog("PROJECT_MANAGER")}
                >
                  <UserPlusIcon className="mr-1.5 size-3.5" />
                  Assign Project Manager
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => openAssignDialog("SALES_MANAGER")}
                >
                  <UserPlusIcon className="mr-1.5 size-3.5" />
                  Assign Sales Manager
                </Button>
              </>
            ) : null}
            <Button
              size="sm"
              disabled={!canAssignDevelopers || isLocked}
              onClick={() => openAssignDialog("PRIMARY_DEVELOPER")}
            >
              <UserPlusIcon className="mr-1.5 size-3.5" />
              Manage Developers (PM Authority)
            </Button>
            {canAssignSalesMember && !isLocked ? (
              <Button
                size="sm"
                variant="outline"
                onClick={() => openAssignDialog("SALES_MEMBER")}
              >
                <UserPlusIcon className="mr-1.5 size-3.5" />
                Assign Sales Member
              </Button>
            ) : null}
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Active Project Team</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {activeAssignments.length === 0 ? (
                <p className="text-sm text-muted-foreground">No active assignments.</p>
              ) : (
                activeAssignments.map((a) => {
                  const canEndThis =
                    !isLocked &&
                    ((a.assignmentRole === "PROJECT_MANAGER" ||
                      a.assignmentRole === "SALES_MANAGER")
                      ? canAssignManagers
                      : a.assignmentRole === "SALES_MEMBER"
                        ? canAssignSalesMember
                        : canAssignDevelopers);
                  return (
                    <div
                      key={a.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3 text-xs"
                    >
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2">
                          <Badge variant="secondary">
                            {PROJECT_ASSIGNMENT_ROLE_LABELS[a.assignmentRole]}
                          </Badge>
                          <span className="font-semibold text-foreground">{a.employee.name}</span>
                          <span className="text-muted-foreground">({a.employee.designation})</span>
                        </div>
                        <div className="text-muted-foreground">
                          Assigned {formatDateTime(a.assignedAt)}
                          {a.assignedByName ? ` by ${a.assignedByName}` : ""}
                          {a.assignmentReason ? ` · ${a.assignmentReason}` : ""}
                        </div>
                      </div>
                      {canEndThis ? (
                        <Button
                          size="xs"
                          variant="outline"
                          onClick={() => void handleEndAssignment(a.id)}
                        >
                          End Assignment
                        </Button>
                      ) : null}
                    </div>
                  );
                })
              )}
            </CardContent>
          </Card>

          {pastAssignments.length > 0 ? (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Historical Assignments</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-xs text-muted-foreground">
                {pastAssignments.map((a) => (
                  <div key={a.id} className="flex flex-wrap justify-between rounded border p-2.5">
                    <span>
                      <strong>{PROJECT_ASSIGNMENT_ROLE_LABELS[a.assignmentRole]}</strong> —{" "}
                      {a.employee.name}
                    </span>
                    <span>
                      {formatDate(a.assignedAt)} → {a.endedAt ? formatDate(a.endedAt) : ""}
                    </span>
                  </div>
                ))}
              </CardContent>
            </Card>
          ) : null}
        </TabsContent>

        {/* SALES BRIEF TAB */}
        <TabsContent value="brief" className="space-y-4">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle className="text-base">Initial Client Sales Brief</CardTitle>
                <CardDescription>
                  Any edit creates a new version and invalidates prior verification until the Sales
                  Manager verifies the new version.
                </CardDescription>
              </div>
              {canAuthorBrief && !isLocked ? (
                <Button size="sm" onClick={openBriefDialog}>
                  <FileTextIcon className="mr-1.5 size-3.5" />
                  {latestBrief ? `Create Brief v${latestBrief.versionNumber + 1}` : "Prepare Brief v1"}
                </Button>
              ) : null}
            </CardHeader>
            <CardContent className="space-y-4">
              {project.salesBriefs.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No Initial Client Sales Brief prepared yet. Assigned Sales Member should prepare
                  the brief from confirmed deal scope and commitments.
                </p>
              ) : (
                project.salesBriefs.map((b, idx) => (
                  <div
                    key={b.id}
                    className={`space-y-2.5 rounded-md border p-4 text-xs ${
                      b.isCurrentVerified
                        ? "border-emerald-300 bg-emerald-50/40 dark:border-emerald-900 dark:bg-emerald-950/20"
                        : ""
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Badge variant="outline">Version v{b.versionNumber}</Badge>
                        {b.isCurrentVerified ? (
                          <Badge className="gap-1 bg-emerald-600 text-white">
                            <CheckCircle2Icon className="size-3" />
                            Verified by {project.salesBriefVerifiedByName}
                          </Badge>
                        ) : idx === 0 ? (
                          <Badge variant="secondary">Pending Sales Manager Verification</Badge>
                        ) : (
                          <Badge variant="outline">Superseded Historical Version</Badge>
                        )}
                      </div>
                      {idx === 0 && !b.isCurrentVerified && canVerifyBrief && !isLocked ? (
                        <Button size="xs" onClick={() => void handleVerifyBrief(b.id)}>
                          Verify Sales Brief v{b.versionNumber}
                        </Button>
                      ) : null}
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <div className="font-semibold text-foreground">Client Requirements</div>
                        <p className="mt-0.5 whitespace-pre-wrap text-muted-foreground">
                          {b.clientRequirements}
                        </p>
                      </div>
                      <div>
                        <div className="font-semibold text-foreground">Confirmed Project Scope</div>
                        <p className="mt-0.5 whitespace-pre-wrap text-muted-foreground">
                          {b.agreedScope}
                        </p>
                      </div>
                      <div>
                        <div className="font-semibold text-foreground">
                          Client Expectations & Commitments
                        </div>
                        <p className="mt-0.5 whitespace-pre-wrap text-muted-foreground">
                          {b.clientCommitments}
                        </p>
                      </div>
                      <div>
                        <div className="font-semibold text-foreground">Agreed Budget Reference</div>
                        <p className="mt-0.5 text-muted-foreground">{b.agreedBudget}</p>
                      </div>
                      {b.expectedDeliverables ? (
                        <div>
                          <div className="font-semibold text-foreground">Expected Deliverables</div>
                          <p className="mt-0.5 whitespace-pre-wrap text-muted-foreground">
                            {b.expectedDeliverables}
                          </p>
                        </div>
                      ) : null}
                      {b.importantDeadlines ? (
                        <div>
                          <div className="font-semibold text-foreground">Important Deadlines</div>
                          <p className="mt-0.5 whitespace-pre-wrap text-muted-foreground">
                            {b.importantDeadlines}
                          </p>
                        </div>
                      ) : null}
                    </div>
                    {b.referenceLinks ? (
                      <div>
                        <span className="font-semibold">Reference Links: </span>
                        <span className="text-muted-foreground">{b.referenceLinks}</span>
                      </div>
                    ) : null}
                    <div className="text-[11px] text-muted-foreground">
                      Prepared by {b.createdByName} · {formatDateTime(b.createdAt)}
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <ProjectExecutionTabs
          project={project}
          currentEmployeeId={currentEmpId}
          canManageExecution={canManageExecution}
          canSubmitDeliverable={canSubmitDeliverable}
          canReviewDeliverable={canReviewDeliverable}
          canPostDevUpdate={canPostDevUpdate}
          canPostSalesUpdate={canPostSalesUpdate}
          canRequestScopeChange={canRequestScopeChange}
          onRefresh={refresh}
        />
      </Tabs>

      {/* ASSIGN TEAM MEMBER MODAL */}
      <Dialog open={assignOpen} onOpenChange={setAssignOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Assign Project Team Member</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleAssignMember} className="space-y-3">
            {formError ? (
              <div className="rounded border border-destructive/30 bg-destructive/10 p-2 text-xs text-destructive">
                {formError}
              </div>
            ) : null}
            <div className="space-y-1">
              <Label>Project Role *</Label>
              <select
                value={assignRole}
                onChange={(e) => {
                  const nextRole = e.target.value as ProjectAssignmentRole;
                  setAssignRole(nextRole);
                  setAssignEmployeeId(candidatesForRole(nextRole)[0]?.employeeId ?? "");
                }}
                className={SELECT_CLS}
              >
                {canAssignManagers ? (
                  <>
                    <option value="PROJECT_MANAGER">Project Manager</option>
                    <option value="SALES_MANAGER">Sales Manager</option>
                  </>
                ) : null}
                {canAssignDevelopers ? (
                  <>
                    <option value="PRIMARY_DEVELOPER">Primary Developer</option>
                    <option value="SECONDARY_DEVELOPER">Secondary Developer</option>
                    <option value="ADDITIONAL_DEVELOPER">Additional Developer</option>
                  </>
                ) : null}
                {canAssignSalesMember ? (
                  <option value="SALES_MEMBER">Sales Member</option>
                ) : null}
              </select>
            </div>
            <div className="space-y-1">
              <Label>Eligible Active Employee *</Label>
              <select
                required
                value={assignEmployeeId}
                onChange={(e) => setAssignEmployeeId(e.target.value)}
                className={SELECT_CLS}
              >
                {candidatesForRole(assignRole).map((emp) => (
                  <option key={emp.employeeId} value={emp.employeeId}>
                    {emp.name} ({emp.designation})
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <Label>Assignment Notes (Optional)</Label>
              <Input
                value={assignReason}
                onChange={(e) => setAssignReason(e.target.value)}
                placeholder="Context or responsibility notes..."
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setAssignOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={submitting || !assignEmployeeId}>
                {submitting ? "Assigning..." : "Confirm Assignment"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* PREPARE SALES BRIEF MODAL */}
      <Dialog open={briefOpen} onOpenChange={setBriefOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>
              Prepare Initial Client Sales Brief (v{(latestBrief?.versionNumber ?? 0) + 1})
            </DialogTitle>
            <DialogDescription>
              Any new version invalidates previous verifications and notifies the assigned Sales
              Manager for exact version verification.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveBrief} className="space-y-3">
            {formError ? (
              <div className="rounded border border-destructive/30 bg-destructive/10 p-2 text-xs text-destructive">
                {formError}
              </div>
            ) : null}
            <div className="space-y-1">
              <Label>Client Requirements *</Label>
              <Textarea required rows={3} value={briefReqs} onChange={(e) => setBriefReqs(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label>Confirmed Project Scope *</Label>
              <Textarea required rows={3} value={briefScope} onChange={(e) => setBriefScope(e.target.value)} />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label>Agreed Budget Reference *</Label>
                <Input required value={briefBudget} onChange={(e) => setBriefBudget(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label>Important Deadlines</Label>
                <Input value={briefDeadlines} onChange={(e) => setBriefDeadlines(e.target.value)} />
              </div>
            </div>
            <div className="space-y-1">
              <Label>Expected Deliverables</Label>
              <Textarea rows={2} value={briefDeliverables} onChange={(e) => setBriefDeliverables(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label>Client Expectations & Commitments *</Label>
              <Textarea
                required
                rows={2}
                value={briefCommitments}
                onChange={(e) => setBriefCommitments(e.target.value)}
                placeholder="Weekly sprint demo on Fridays, staging URL sign-off..."
              />
            </div>
            <div className="space-y-1">
              <Label>Reference URLs / Documentation Links</Label>
              <Input value={briefRefs} onChange={(e) => setBriefRefs(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label>Communication Notes & Previous Discussions</Label>
              <Textarea rows={2} value={briefDiscussions} onChange={(e) => setBriefDiscussions(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label>Special Instructions / Notes</Label>
              <Textarea rows={2} value={briefNotes} onChange={(e) => setBriefNotes(e.target.value)} />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setBriefOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? "Saving..." : "Submit Brief Version"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* EDIT PROJECT MODAL */}
      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Edit Project {project.projectCode}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSaveProjectSettings} className="space-y-3">
            {formError ? (
              <div className="rounded border border-destructive/30 bg-destructive/10 p-2 text-xs text-destructive">
                {formError}
              </div>
            ) : null}
            <div className="space-y-1">
              <Label>Project Title *</Label>
              <Input required value={editTitle} onChange={(e) => setEditTitle(e.target.value)} />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label>Status</Label>
                <select
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value as ProjectStatus)}
                  className={SELECT_CLS}
                >
                  {assignableEditStatuses.map((s) => (
                    <option key={s} value={s}>
                      {PROJECT_STATUS_LABELS[s]}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <Label>Priority</Label>
                <select
                  value={editPriority}
                  disabled={Boolean(activeHighPriority)}
                  onChange={(e) => setEditPriority(e.target.value as PriorityLevel)}
                  className={SELECT_CLS}
                >
                  {PRIORITY_LEVELS.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            {activeHighPriority ? (
              <p className="text-[11px] text-amber-700 dark:text-amber-300">
                Priority is locked while an active High Priority escalation is open. Use Resolve
                High Priority (Sales / Sales Manager / CEO) to close it.
              </p>
            ) : editPriority === "HIGH" && project.priority !== "HIGH" ? (
              <div className="space-y-1">
                <Label>High Priority Escalation Reason *</Label>
                <Textarea
                  required
                  rows={2}
                  value={editPriorityReason}
                  onChange={(e) => setEditPriorityReason(e.target.value)}
                  placeholder="Explain why this project is being escalated to High Priority..."
                />
              </div>
            ) : null}
            <div className="space-y-1">
              <Label>Target Deadline *</Label>
              <Input type="date" required value={editDeadline} onChange={(e) => setEditDeadline(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label>Scope Description *</Label>
              <Textarea required rows={3} value={editDesc} onChange={(e) => setEditDesc(e.target.value)} />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setEditOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? "Saving..." : "Save Changes"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* RECORD CLIENT APPROVAL MODAL */}
      <Dialog open={clientApprovalOpen} onOpenChange={setClientApprovalOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Record Client Approval Internally</DialogTitle>
            <DialogDescription>
              Logs client sign-off against a registered ClientContact. Does NOT mark the project
              Delivered — Final Delivery Confirmation remains a separate internal action.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleRecordClientApproval} className="space-y-3">
            {formError ? (
              <div className="rounded border border-destructive/30 bg-destructive/10 p-2 text-xs text-destructive">
                {formError}
              </div>
            ) : null}
            <div className="space-y-1">
              <Label>Approving Client Contact *</Label>
              <select
                required
                value={approvalContactId}
                onChange={(e) => setApprovalContactId(e.target.value)}
                className={SELECT_CLS}
              >
                {project.clientContacts.length === 0 ? (
                  <option value="">No client contacts registered yet</option>
                ) : (
                  project.clientContacts.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.email})
                    </option>
                  ))
                )}
              </select>
            </div>
            <div className="space-y-1">
              <Label>Client Decision *</Label>
              <select
                value={approvalStatus}
                onChange={(e) =>
                  setApprovalStatus(e.target.value as "APPROVED" | "REVISION_REQUESTED")
                }
                className={SELECT_CLS}
              >
                <option value="APPROVED">Client Approved</option>
                <option value="REVISION_REQUESTED">Client Requested Revision</option>
              </select>
            </div>
            <div className="space-y-1">
              <Label>Approval Reference / Email Subject / Evidence</Label>
              <Input
                value={approvalRef}
                onChange={(e) => setApprovalRef(e.target.value)}
                placeholder="Email sign-off thread #482 or UAT sheet link"
              />
            </div>
            <div className="space-y-1">
              <Label>Client Feedback Notes</Label>
              <Textarea rows={3} value={approvalNotes} onChange={(e) => setApprovalNotes(e.target.value)} />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setClientApprovalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={submitting || !approvalContactId}>
                {submitting ? "Recording..." : "Record Client Decision"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* FINAL DELIVERY CONFIRMATION MODAL */}
      <Dialog open={deliveryOpen} onOpenChange={setDeliveryOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Confirm Final Project Delivery</DialogTitle>
            <DialogDescription>
              Officially marks {project.projectCode} as Delivered. Requires prior internal Client
              Approval and authorized delivery confirmation permission.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleConfirmDelivery} className="space-y-3">
            {formError ? (
              <div className="rounded border border-destructive/30 bg-destructive/10 p-2 text-xs text-destructive">
                {formError}
              </div>
            ) : null}
            <div className="space-y-1">
              <Label>Final Delivery Notes</Label>
              <Textarea
                rows={3}
                value={deliveryNotes}
                onChange={(e) => setDeliveryNotes(e.target.value)}
                placeholder="Production handover credentials, final deployment archive summary..."
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDeliveryOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? "Confirming..." : "Confirm Final Delivery"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* ESCALATE TO HIGH PRIORITY MODAL */}
      <Dialog open={escalateOpen} onOpenChange={setEscalateOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Escalate {project.projectCode} to High Priority</DialogTitle>
            <DialogDescription>
              Requires a clear reason. Assigned developers will be notified to acknowledge and the
              project will appear on the Dashboard High Priority block until resolved by Sales /
              Sales Manager / CEO.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleEscalateHighPriority} className="space-y-3">
            {formError ? (
              <div className="rounded border border-destructive/30 bg-destructive/10 p-2 text-xs text-destructive">
                {formError}
              </div>
            ) : null}
            <div className="space-y-1">
              <Label>Escalation Reason *</Label>
              <Textarea
                required
                rows={3}
                value={escalateReason}
                onChange={(e) => setEscalateReason(e.target.value)}
                placeholder="e.g., Production API outage blocking client UAT sign-off..."
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setEscalateOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? "Escalating..." : "Confirm High Priority"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* DEVELOPER ACKNOWLEDGE HIGH PRIORITY MODAL */}
      <Dialog open={ackOpen} onOpenChange={setAckOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Acknowledge High Priority Escalation</DialogTitle>
            <DialogDescription>
              Confirm you have reviewed the high-priority escalation reason on {project.projectCode}.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleAcknowledgeHighPriority} className="space-y-3">
            {formError ? (
              <div className="rounded border border-destructive/30 bg-destructive/10 p-2 text-xs text-destructive">
                {formError}
              </div>
            ) : null}
            <div className="space-y-1">
              <Label>Acknowledgement Note (Optional)</Label>
              <Textarea
                rows={2}
                value={ackNote}
                onChange={(e) => setAckNote(e.target.value)}
                placeholder="Investigating immediately, ETA update to follow..."
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setAckOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? "Submitting..." : "Acknowledge"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* RESOLVE HIGH PRIORITY MODAL (Sales Member / Sales Manager / CEO) */}
      <Dialog open={resolveOpen} onOpenChange={setResolveOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Resolve High Priority — {project.projectCode}</DialogTitle>
            <DialogDescription>
              Assign the developer who solved this issue and explain how it was resolved. Once
              resolved, the project will leave the Dashboard High Priority list.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleResolveHighPriority} className="space-y-3">
            {formError ? (
              <div className="rounded border border-destructive/30 bg-destructive/10 p-2 text-xs text-destructive">
                {formError}
              </div>
            ) : null}
            <div className="space-y-1">
              <Label>Solved By (Developer) *</Label>
              <select
                required
                value={resolveSolverId}
                onChange={(e) => setResolveSolverId(e.target.value)}
                className={SELECT_CLS}
              >
                {solverOptions.length === 0 ? (
                  <option value="">No active developers available</option>
                ) : (
                  solverOptions.map((opt) => (
                    <option key={opt.employeeId} value={opt.employeeId}>
                      {opt.name} — {opt.designation}
                    </option>
                  ))
                )}
              </select>
            </div>
            <div className="space-y-1">
              <Label>How It Was Solved (Resolution Summary) *</Label>
              <Textarea
                required
                rows={3}
                value={resolveSummary}
                onChange={(e) => setResolveSummary(e.target.value)}
                placeholder="Describe root cause and how the high-priority issue was resolved..."
              />
            </div>
            <div className="space-y-1">
              <Label>Priority After Resolution</Label>
              <select
                value={resolveNextPriority}
                onChange={(e) => setResolveNextPriority(e.target.value as "MEDIUM" | "LOW")}
                className={SELECT_CLS}
              >
                <option value="MEDIUM">MEDIUM (Normal)</option>
                <option value="LOW">LOW</option>
              </select>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setResolveOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={submitting || !resolveSolverId}>
                {submitting ? "Resolving..." : "Mark Resolved"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </PageContainer>
  );
}
