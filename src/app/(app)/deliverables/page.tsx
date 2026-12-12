"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { PlusIcon } from "lucide-react";
import { toast } from "sonner";
import { PageContainer } from "@/components/layout/page-container";
import { useAuthorization } from "@/components/providers/auth-session-provider";
import { useRolePreview } from "@/components/providers/role-preview-provider";
import { useEffectiveCapabilities } from "@/hooks/use-effective-capabilities";
import { PERMISSION_CODES } from "@/modules/auth";
import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import { FilterToolbar } from "@/components/shared/filter-toolbar";
import { PageHeader } from "@/components/shared/page-header";
import { SearchInput } from "@/components/shared/search-input";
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
  DELIVERABLES,
  PROJECT_TASKS,
  PROJECTS,
  getMemberById,
  getProjectById,
  getTaskById,
  type Deliverable,
} from "@/data";
import { formatDate } from "@/lib/utils";

export default function DeliverablesPage() {
  const router = useRouter();
  const { currentMember } = useRolePreview();
  const { hasPermission } = useAuthorization();
  const capabilities = useEffectiveCapabilities();
  const [deliverables, setDeliverables] = useState<Deliverable[]>(DELIVERABLES);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [submitOpen, setSubmitOpen] = useState(false);

  const [projectId, setProjectId] = useState(PROJECTS[0].id);
  const [taskId, setTaskId] = useState(PROJECT_TASKS[0].id);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");

  const canSubmit =
    capabilities.canSubmitDeliverable ||
    (hasPermission(PERMISSION_CODES.DELIVERABLES_SUBMIT) && capabilities.role === "ADMIN_CEO");

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return deliverables.filter((d) => {
      if (statusFilter !== "All" && d.status !== statusFilter) return false;
      if (!q) return true;
      return d.deliverableCode.toLowerCase().includes(q) || d.title.toLowerCase().includes(q);
    });
  }, [deliverables, search, statusFilter]);

  const handleCreateDeliverable = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !description.trim()) {
      toast.error("Deliverable title and description are required.");
      return;
    }
    const project = getProjectById(projectId);
    const created: Deliverable = {
      id: `del-${Date.now()}`,
      deliverableCode: `DEL-2026-${Math.floor(100 + Math.random() * 899)}`,
      projectId,
      taskId,
      submittedById: currentMember.id,
      title: title.trim(),
      description: description.trim(),
      versionNumber: 1,
      submittedAt: new Date().toISOString(),
      status: "Submitted",
      reviewerId: project?.projectManagerId ?? "emp-tanvir",
      latestFeedback: "Submitted for PM internal review.",
      clientDeliveryConfirmed: false,
      attachments: [{ id: `att-${Date.now()}`, name: "Deliverable_Release_Notes.pdf", size: "320 KB" }],
      reviews: [],
    };
    setDeliverables((prev) => [created, ...prev]);
    setTitle("");
    setDescription("");
    setSubmitOpen(false);
    toast.success(`Submitted ${created.deliverableCode} in temporary demo state.`);
  };

  const columns: DataTableColumn<Deliverable>[] = [
    {
      key: "code",
      header: "Deliverable",
      cell: (row) => (
        <div>
          <Link
            href={`/deliverables/${row.id}`}
            onClick={(e) => e.stopPropagation()}
            className="font-mono text-xs font-semibold text-primary hover:underline"
          >
            {row.deliverableCode}
          </Link>
          <div className="font-medium">{row.title}</div>
        </div>
      ),
    },
    {
      key: "project",
      header: "Project & Task",
      cell: (row) => {
        const prj = getProjectById(row.projectId);
        const task = getTaskById(row.taskId);
        return (
          <div className="text-xs">
            <div className="font-mono font-medium">{prj?.projectCode}</div>
            <div className="text-muted-foreground">{task?.taskCode}</div>
          </div>
        );
      },
    },
    {
      key: "submittedBy",
      header: "Submitted By",
      cell: (row) => <span className="text-xs">{getMemberById(row.submittedById)?.name}</span>,
    },
    {
      key: "version",
      header: "Version",
      cell: (row) => <Badge variant="outline">v{row.versionNumber}</Badge>,
    },
    {
      key: "submittedAt",
      header: "Submitted",
      cell: (row) => <span className="text-xs text-muted-foreground">{formatDate(row.submittedAt)}</span>,
    },
    {
      key: "status",
      header: "Review Status",
      cell: (row) => <StatusBadge status={row.status} />,
    },
    {
      key: "reviewer",
      header: "Reviewer",
      cell: (row) => <span className="text-xs">{getMemberById(row.reviewerId)?.name}</span>,
    },
    {
      key: "clientSignoff",
      header: "Client Delivery",
      cell: (row) => (
        <Badge variant={row.clientDeliveryConfirmed ? "default" : "secondary"} className="text-[10px]">
          {row.clientDeliveryConfirmed ? "Confirmed" : "Pending Client"}
        </Badge>
      ),
    },
  ];

  return (
    <PageContainer>
      <PageHeader
        title="Deliverables & Reviews"
        description="Versioned deliverable submissions separating internal review approval from final client delivery confirmation."
        actions={
          canSubmit ? (
            <Button size="sm" onClick={() => setSubmitOpen(true)}>
              <PlusIcon className="mr-1.5 size-4" />
              Submit Deliverable
            </Button>
          ) : (
            <Button
              size="sm"
              variant="outline"
              disabled
              title="Switch Role Preview to Developer to submit deliverables"
            >
              Submit Deliverable (Developer Only)
            </Button>
          )
        }
      />

      <FilterToolbar>
        <SearchInput value={search} onChange={setSearch} placeholder="Search deliverable code or name..." />
        <Select value={statusFilter} onValueChange={(v) => v && setStatusFilter(v)}>
          <SelectTrigger className="w-48">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="All">All Review States</SelectItem>
            {["Submitted", "Under Review", "Revision Required", "Approved"].map((st) => (
              <SelectItem key={st} value={st}>
                {st}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </FilterToolbar>

      <DataTable
        data={filtered}
        columns={columns}
        getRowId={(row) => row.id}
        onRowClick={(row) => router.push(`/deliverables/${row.id}`)}
      />

      <Dialog open={submitOpen} onOpenChange={setSubmitOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Submit Engineering Deliverable</DialogTitle>
            <DialogDescription>
              Temporary demo submission — client delivery confirmation remains separate from
              submission &amp; internal approval.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateDeliverable} className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <Field>
                <FieldLabel>Project</FieldLabel>
                <Select value={projectId} onValueChange={(v) => v && setProjectId(v)}>
                  <SelectTrigger>
                    <SelectValue>{getProjectById(projectId)?.projectCode ?? projectId}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {PROJECTS.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.projectCode}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <Field>
                <FieldLabel>Related Task</FieldLabel>
                <Select value={taskId} onValueChange={(v) => v && setTaskId(v)}>
                  <SelectTrigger>
                    <SelectValue>{getTaskById(taskId)?.taskCode ?? taskId}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {PROJECT_TASKS.map((t) => (
                      <SelectItem key={t.id} value={t.id}>
                        {t.taskCode}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            </div>
            <Field>
              <FieldLabel>Deliverable Title *</FieldLabel>
              <Input value={title} onChange={(e) => setTitle(e.target.value)} />
            </Field>
            <Field>
              <FieldLabel>Release Summary *</FieldLabel>
              <Textarea
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </Field>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setSubmitOpen(false)}>
                Cancel
              </Button>
              <Button type="submit">Submit Deliverable</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </PageContainer>
  );
}
