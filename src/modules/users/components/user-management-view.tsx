"use client";

import { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2Icon,
  CopyIcon,
  EditIcon,
  EyeIcon,
  EyeOffIcon,
  KeyRoundIcon,
  PlusIcon,
  RefreshCwIcon,
  ShieldCheckIcon,
  UserCheckIcon,
  UserMinusIcon,
  UsersIcon,
} from "lucide-react";
import { toast } from "sonner";
import { ConfirmationDialog } from "@/components/shared/confirmation-dialog";
import { EmptyState } from "@/components/shared/empty-state";
import { LoadingSkeleton } from "@/components/shared/loading-skeleton";
import { PageContainer } from "@/components/shared/page-container";
import { PageHeader } from "@/components/shared/page-header";
import { SearchInput } from "@/components/shared/search-input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { EmploymentType, RoleCode } from "@/generated/prisma/enums";
import { useEffectiveCapabilities } from "@/hooks/use-effective-capabilities";
import type {
  EmployeeDirectoryItemDto,
  EmployeeManagementMetadataDto,
  OnboardEmployeeResultDto,
  OnboardingCredentialMode,
} from "@/modules/users";

interface ApiEnvelope<T> {
  success: boolean;
  data?: T;
  error?: {
    code?: string;
    message?: string;
    details?: unknown;
  };
}

interface EmployeeListPayload {
  items: EmployeeDirectoryItemDto[];
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
}

interface UserManagementViewProps {
  currentUserId: string;
}

const ROLE_LABELS: Record<RoleCode, string> = {
  ADMIN_CEO: "Admin / CEO",
  PROJECT_ASSIGNER: "Project Assigner",
  PROJECT_MANAGER: "Project Manager",
  SALES_MANAGER: "Sales Manager",
  SALES_MEMBER: "Sales Member",
  DEVELOPER: "Developer",
};

const ROLE_BADGE_VARIANT: Record<RoleCode, string> = {
  ADMIN_CEO: "border-purple-200 bg-purple-50 text-purple-700",
  PROJECT_ASSIGNER: "border-amber-200 bg-amber-50 text-amber-700",
  PROJECT_MANAGER: "border-blue-200 bg-blue-50 text-blue-700",
  SALES_MANAGER: "border-emerald-200 bg-emerald-50 text-emerald-700",
  SALES_MEMBER: "border-teal-200 bg-teal-50 text-teal-700",
  DEVELOPER: "border-slate-200 bg-slate-100 text-slate-700",
};

function formatDateDisplay(iso: string | null): string {
  if (!iso) return "Never";
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return "—";
  return parsed.toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function toDateInputValue(iso?: string): string {
  if (!iso) return new Date().toISOString().slice(0, 10);
  return iso.slice(0, 10);
}

const NATIVE_SELECT_CLASS =
  "h-9 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground shadow-xs outline-none transition-colors focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30";

export function UserManagementView({ currentUserId }: UserManagementViewProps) {
  const effectiveCapabilities = useEffectiveCapabilities();
  const canManage = effectiveCapabilities.canManageSystem;

  const [metadata, setMetadata] = useState<EmployeeManagementMetadataDto | null>(null);
  const [employees, setEmployees] = useState<EmployeeDirectoryItemDto[]>([]);
  const [pagination, setPagination] = useState({
    page: 1,
    pageSize: 20,
    total: 0,
    totalPages: 1,
  });

  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<string>("");
  const [departmentFilter, setDepartmentFilter] = useState<string>("");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "inactive">("all");
  const [page, setPage] = useState(1);

  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  // Onboarding modal state
  const [addOpen, setAddOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [createdResult, setCreatedResult] = useState<OnboardEmployeeResultDto | null>(null);

  const [newName, setNewName] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newDepartmentId, setNewDepartmentId] = useState("");
  const [newDesignation, setNewDesignation] = useState("");
  const [newEmploymentType, setNewEmploymentType] = useState<EmploymentType>("FULL_TIME");
  const [newBio, setNewBio] = useState("");
  const [newJoinedAt, setNewJoinedAt] = useState(toDateInputValue());
  const [newRoleCodes, setNewRoleCodes] = useState<RoleCode[]>(["DEVELOPER"]);
  const [credentialMode, setCredentialMode] =
    useState<OnboardingCredentialMode>("INITIAL_PASSWORD");
  const [initialPassword, setInitialPassword] = useState("");

  // Edit profile modal state
  const [editingEmployee, setEditingEmployee] = useState<EmployeeDirectoryItemDto | null>(null);
  const [editName, setEditName] = useState("");
  const [editDepartmentId, setEditDepartmentId] = useState("");
  const [editDesignation, setEditDesignation] = useState("");
  const [editEmploymentType, setEditEmploymentType] = useState<EmploymentType>("FULL_TIME");
  const [editBio, setEditBio] = useState("");
  const [editJoinedAt, setEditJoinedAt] = useState("");
  const [editReason, setEditReason] = useState("");

  // Manage roles modal state
  const [rolesEmployee, setRolesEmployee] = useState<EmployeeDirectoryItemDto | null>(null);
  const [selectedRoleCodes, setSelectedRoleCodes] = useState<RoleCode[]>([]);
  const [roleReason, setRoleReason] = useState("");

  // Activation/deactivation confirmation state
  const [statusTarget, setStatusTarget] = useState<{
    employee: EmployeeDirectoryItemDto;
    nextIsActive: boolean;
  } | null>(null);

  const fetchMetadata = useCallback(async () => {
    const res = await fetch("/api/employees/metadata", { cache: "no-store" });
    const payload = (await res.json()) as ApiEnvelope<EmployeeManagementMetadataDto>;
    if (!res.ok || !payload.success || !payload.data) {
      throw new Error(payload.error?.message ?? "Failed to load user management metadata.");
    }
    return payload.data;
  }, []);

  const fetchEmployeesList = useCallback(async () => {
    const params = new URLSearchParams({
      page: String(page),
      pageSize: "20",
      status: statusFilter,
    });
    if (search.trim()) params.set("search", search.trim());
    if (roleFilter) params.set("role", roleFilter);
    if (departmentFilter) params.set("departmentId", departmentFilter);

    const res = await fetch(`/api/employees?${params.toString()}`, { cache: "no-store" });
    const payload = (await res.json()) as ApiEnvelope<EmployeeListPayload>;
    if (!res.ok || !payload.success || !payload.data) {
      throw new Error(payload.error?.message ?? "Failed to fetch employee directory.");
    }
    return payload.data;
  }, [page, statusFilter, search, roleFilter, departmentFilter]);

  const refreshDirectory = useCallback(() => {
    setLoading(true);
    setErrorMessage(null);
    setReloadNonce((n) => n + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    void fetchMetadata()
      .then((data) => {
        if (cancelled) return;
        setMetadata(data);
        setNewDepartmentId((prev) => prev || data.departments[0]?.id || "");
      })
      .catch((err) => {
        if (cancelled) return;
        setErrorMessage(err instanceof Error ? err.message : "Unable to load metadata.");
      });
    return () => {
      cancelled = true;
    };
  }, [fetchMetadata, reloadNonce]);

  useEffect(() => {
    let cancelled = false;
    void fetchEmployeesList()
      .then((data) => {
        if (cancelled) return;
        setEmployees(data.items);
        setPagination(data.pagination);
        setErrorMessage(null);
      })
      .catch((err) => {
        if (cancelled) return;
        setErrorMessage(err instanceof Error ? err.message : "Failed to load employees.");
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [fetchEmployeesList, reloadNonce]);

  function resetAddDialog() {
    setFormError(null);
    setCreatedResult(null);
    setNewName("");
    setNewEmail("");
    setNewDesignation("");
    setNewEmploymentType("FULL_TIME");
    setNewBio("");
    setNewJoinedAt(toDateInputValue());
    setNewRoleCodes(["DEVELOPER"]);
    setCredentialMode("INITIAL_PASSWORD");
    setInitialPassword("");
    setShowPassword(false);
    if (metadata?.departments[0]) {
      setNewDepartmentId(metadata.departments[0].id);
    }
  }

  function toggleRoleSelection(
    code: RoleCode,
    list: RoleCode[],
    setter: (next: RoleCode[]) => void,
  ) {
    if (list.includes(code)) {
      if (list.length === 1) return; // Require at least one role
      setter(list.filter((c) => c !== code));
    } else {
      setter([...list, code]);
    }
  }

  async function handleOnboardSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setFormError(null);
    try {
      const res = await fetch("/api/employees", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newName,
          email: newEmail,
          departmentId: newDepartmentId,
          designation: newDesignation,
          employmentType: newEmploymentType,
          bio: newBio || null,
          joinedAt: newJoinedAt,
          roleCodes: newRoleCodes,
          credentialMode,
          ...(credentialMode === "INITIAL_PASSWORD" ? { initialPassword } : {}),
        }),
      });
      const payload = (await res.json()) as ApiEnvelope<OnboardEmployeeResultDto>;
      if (!res.ok || !payload.success || !payload.data) {
        setFormError(payload.error?.message ?? "Failed to onboard employee.");
        return;
      }

      toast.success(`Onboarded ${payload.data.employee.name} (${payload.data.employee.email})`);
      setCreatedResult(payload.data);
      refreshDirectory();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Network error while onboarding employee.");
    } finally {
      setSubmitting(false);
    }
  }

  function openEditDialog(employee: EmployeeDirectoryItemDto) {
    setFormError(null);
    setEditingEmployee(employee);
    setEditName(employee.name);
    setEditDepartmentId(employee.department.id);
    setEditDesignation(employee.designation);
    setEditEmploymentType(employee.employmentType);
    setEditBio(employee.bio ?? "");
    setEditJoinedAt(toDateInputValue(employee.joinedAt));
    setEditReason("");
  }

  async function handleEditProfileSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingEmployee) return;
    setSubmitting(true);
    setFormError(null);
    try {
      const res = await fetch(`/api/employees/${editingEmployee.employeeId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: editName,
          departmentId: editDepartmentId,
          designation: editDesignation,
          employmentType: editEmploymentType,
          bio: editBio || null,
          joinedAt: editJoinedAt,
          reason: editReason || undefined,
        }),
      });
      const payload = (await res.json()) as ApiEnvelope<EmployeeDirectoryItemDto>;
      if (!res.ok || !payload.success) {
        setFormError(payload.error?.message ?? "Failed to update employee profile.");
        return;
      }

      toast.success("Employee profile updated.");
      setEditingEmployee(null);
      refreshDirectory();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Failed to update employee profile.");
    } finally {
      setSubmitting(false);
    }
  }

  function openRolesDialog(employee: EmployeeDirectoryItemDto) {
    setFormError(null);
    setRolesEmployee(employee);
    setSelectedRoleCodes(employee.roles.map((r) => r.code));
    setRoleReason("");
  }

  async function handleUpdateRolesSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!rolesEmployee) return;
    setSubmitting(true);
    setFormError(null);
    try {
      const res = await fetch(`/api/employees/${rolesEmployee.employeeId}/roles`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          roleCodes: selectedRoleCodes,
          reason: roleReason || undefined,
        }),
      });
      const payload = (await res.json()) as ApiEnvelope<unknown>;
      if (!res.ok || !payload.success) {
        setFormError(payload.error?.message ?? "Failed to update role assignments.");
        return;
      }

      toast.success(`Updated roles for ${rolesEmployee.name}. Audit entry recorded.`);
      setRolesEmployee(null);
      refreshDirectory();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Failed to update roles.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleConfirmStatusChange() {
    if (!statusTarget) return;
    try {
      const res = await fetch(`/api/employees/${statusTarget.employee.employeeId}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          isActive: statusTarget.nextIsActive,
          reason: statusTarget.nextIsActive
            ? "Account reactivated by administrator"
            : "Account deactivated by administrator",
        }),
      });
      const payload = (await res.json()) as ApiEnvelope<{
        revokedSessionsCount: number;
      }>;
      if (!res.ok || !payload.success) {
        toast.error(payload.error?.message ?? "Failed to update account status.");
        return;
      }

      if (statusTarget.nextIsActive) {
        toast.success(`Reactivated ${statusTarget.employee.name}.`);
      } else {
        const revoked = payload.data?.revokedSessionsCount ?? 0;
        toast.success(
          `Deactivated ${statusTarget.employee.name} and revoked ${revoked} active session(s).`,
        );
      }
      refreshDirectory();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Unable to update status.");
    } finally {
      setStatusTarget(null);
    }
  }

  const activeCount = employees.filter((e) => e.isActive).length;

  return (
    <PageContainer>
      <PageHeader
        title="Employee & User Management"
        description="Onboard agency employees, assign canonical RBAC roles, update organizational profiles, and manage account access backed by live PostgreSQL sessions."
        badge={
          <Badge variant="outline" className="gap-1">
            <UsersIcon className="size-3" />
            {pagination.total} Accounts
          </Badge>
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={refreshDirectory}
              disabled={loading}
            >
              <RefreshCwIcon className="mr-1.5 size-3.5" />
              Refresh
            </Button>
            {canManage ? (
              <Button
                size="sm"
                onClick={() => {
                  resetAddDialog();
                  setAddOpen(true);
                }}
              >
                <PlusIcon className="mr-1.5 size-4" />
                Add Employee
              </Button>
            ) : null}
          </div>
        }
      />

      {!canManage ? (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800">
          Role Preview is currently simulating a non-administrative view, so management action
          buttons are hidden. Your actual database session remains strictly enforced on the server.
        </div>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Total Directory Records</CardDescription>
            <CardTitle className="text-2xl">{pagination.total}</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Live PostgreSQL User + Employee directory
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Active on Current Page</CardDescription>
            <CardTitle className="text-2xl text-emerald-600">{activeCount}</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Verified active login & employee status
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Canonical RBAC Roles</CardDescription>
            <CardTitle className="text-2xl">{metadata?.roles.length ?? 6}</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Seeded agency roles synced with PostgreSQL
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="w-full lg:max-w-sm">
              <SearchInput
                value={search}
                onChange={(val) => {
                  setSearch(val);
                  setPage(1);
                }}
                placeholder="Search name, email, designation, department..."
              />
            </div>
            <div className="grid gap-2 sm:grid-cols-3">
              <select
                aria-label="Filter by role"
                value={roleFilter}
                onChange={(e) => {
                  setRoleFilter(e.target.value);
                  setPage(1);
                }}
                className={NATIVE_SELECT_CLASS}
              >
                <option value="">All Roles</option>
                {(metadata?.roles ?? []).map((role) => (
                  <option key={role.code} value={role.code}>
                    {ROLE_LABELS[role.code] ?? role.name}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter by department"
                value={departmentFilter}
                onChange={(e) => {
                  setDepartmentFilter(e.target.value);
                  setPage(1);
                }}
                className={NATIVE_SELECT_CLASS}
              >
                <option value="">All Departments</option>
                {(metadata?.departments ?? []).map((dept) => (
                  <option key={dept.id} value={dept.id}>
                    {dept.name}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter by status"
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value as "all" | "active" | "inactive");
                  setPage(1);
                }}
                className={NATIVE_SELECT_CLASS}
              >
                <option value="all">All Statuses</option>
                <option value="active">Active Only</option>
                <option value="inactive">Inactive Only</option>
              </select>
            </div>
          </div>
        </CardHeader>

        <CardContent>
          {errorMessage ? (
            <div className="mb-4 flex items-center justify-between rounded-md border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
              <span>{errorMessage}</span>
              <Button variant="outline" size="sm" onClick={refreshDirectory}>
                Retry
              </Button>
            </div>
          ) : null}

          {loading ? (
            <LoadingSkeleton rows={6} />
          ) : employees.length === 0 ? (
            <EmptyState
              title="No employees match your filters"
              description="Try clearing your search or status filter, or onboard a new employee."
            />
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Employee</TableHead>
                    <TableHead>Department & Title</TableHead>
                    <TableHead>Canonical Roles</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Sessions / Last Login</TableHead>
                    {canManage ? <TableHead className="text-right">Actions</TableHead> : null}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {employees.map((emp) => {
                    const isSelf = emp.userId === currentUserId;
                    return (
                      <TableRow key={emp.employeeId}>
                        <TableCell>
                          <div className="font-medium text-foreground">
                            {emp.name}
                            {isSelf ? (
                              <Badge variant="outline" className="ml-2 text-[10px]">
                                You
                              </Badge>
                            ) : null}
                          </div>
                          <div className="text-xs text-muted-foreground">{emp.email}</div>
                        </TableCell>
                        <TableCell>
                          <div className="text-sm font-medium">{emp.designation}</div>
                          <div className="text-xs text-muted-foreground">{emp.department.name}</div>
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-wrap gap-1">
                            {emp.roles.map((r) => (
                              <Badge
                                key={r.code}
                                variant="outline"
                                className={ROLE_BADGE_VARIANT[r.code] ?? ""}
                              >
                                {ROLE_LABELS[r.code] ?? r.code}
                              </Badge>
                            ))}
                          </div>
                        </TableCell>
                        <TableCell>
                          {emp.isActive ? (
                            <Badge
                              variant="outline"
                              className="border-emerald-200 bg-emerald-50 text-emerald-700"
                            >
                              Active
                            </Badge>
                          ) : (
                            <Badge
                              variant="outline"
                              className="border-rose-200 bg-rose-50 text-rose-700"
                            >
                              Inactive
                            </Badge>
                          )}
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          <div>{emp.activeSessionsCount} active session(s)</div>
                          <div>Last login: {formatDateDisplay(emp.lastLoginAt)}</div>
                        </TableCell>
                        {canManage ? (
                          <TableCell className="text-right">
                            <div className="flex justify-end gap-1">
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => openEditDialog(emp)}
                                title="Edit profile"
                              >
                                <EditIcon className="mr-1 size-3.5" />
                                Edit
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => openRolesDialog(emp)}
                                title="Manage RBAC roles"
                              >
                                <ShieldCheckIcon className="mr-1 size-3.5" />
                                Roles
                              </Button>
                              {emp.isActive ? (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  className="text-destructive hover:text-destructive"
                                  disabled={isSelf}
                                  title={
                                    isSelf
                                      ? "You cannot deactivate your own account"
                                      : "Deactivate employee"
                                  }
                                  onClick={() =>
                                    setStatusTarget({ employee: emp, nextIsActive: false })
                                  }
                                >
                                  <UserMinusIcon className="mr-1 size-3.5" />
                                  Deactivate
                                </Button>
                              ) : (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  className="text-emerald-700 hover:text-emerald-800"
                                  onClick={() =>
                                    setStatusTarget({ employee: emp, nextIsActive: true })
                                  }
                                >
                                  <UserCheckIcon className="mr-1 size-3.5" />
                                  Activate
                                </Button>
                              )}
                            </div>
                          </TableCell>
                        ) : null}
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}

          {pagination.totalPages > 1 ? (
            <div className="mt-4 flex items-center justify-between border-t pt-3 text-xs text-muted-foreground">
              <span>
                Page {pagination.page} of {pagination.totalPages} ({pagination.total} total)
              </span>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={page <= 1 || loading}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  Previous
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={page >= pagination.totalPages || loading}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next
                </Button>
              </div>
            </div>
          ) : null}
        </CardContent>
      </Card>

      {/* Add / Onboard Employee Dialog */}
      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Onboard Agency Employee</DialogTitle>
            <DialogDescription>
              Create a linked User, Employee, and canonical Role assignment. Passwords are hashed
              with Argon2id and never returned after creation.
            </DialogDescription>
          </DialogHeader>

          {createdResult ? (
            <div className="space-y-4">
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
                <div className="flex items-center gap-2 font-medium">
                  <CheckCircle2Icon className="size-4" />
                  Account created for {createdResult.employee.name} ({createdResult.employee.email})
                </div>
                <p className="mt-1 text-xs text-emerald-800">
                  {createdResult.credentialMode === "INITIAL_PASSWORD"
                    ? "Share the temporary password directly with the employee via a secure channel. They should change it after signing in."
                    : "A single-use SHA-256 hashed password setup token was generated. Outbound SMTP email delivery is not configured yet in this stage."}
                </p>
              </div>

              {createdResult.devInviteResetToken ? (
                <div className="space-y-2 rounded-md border bg-muted/40 p-3">
                  <Label className="text-xs font-medium">
                    Development Invite Setup Link (Expires{" "}
                    {formatDateDisplay(createdResult.resetInviteExpiresAt ?? null)})
                  </Label>
                  <div className="flex items-center gap-2">
                    <Input
                      readOnly
                      value={`/reset-password?token=${createdResult.devInviteResetToken}`}
                      className="font-mono text-xs"
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        void navigator.clipboard.writeText(
                          `${window.location.origin}/reset-password?token=${createdResult.devInviteResetToken}`,
                        );
                        toast.success("Copied reset invite URL.");
                      }}
                    >
                      <CopyIcon className="size-3.5" />
                    </Button>
                  </div>
                </div>
              ) : null}

              <DialogFooter>
                <Button
                  type="button"
                  onClick={() => {
                    setAddOpen(false);
                    resetAddDialog();
                  }}
                >
                  Done
                </Button>
              </DialogFooter>
            </div>
          ) : (
            <form onSubmit={handleOnboardSubmit} className="space-y-4">
              {formError ? (
                <div className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                  {formError}
                </div>
              ) : null}

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="onboard-name">Full Name *</Label>
                  <Input
                    id="onboard-name"
                    required
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="e.g. Ayesha Rahman"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="onboard-email">Work Email *</Label>
                  <Input
                    id="onboard-email"
                    type="email"
                    required
                    value={newEmail}
                    onChange={(e) => setNewEmail(e.target.value)}
                    placeholder="ayesha@doptortech.com"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="onboard-dept">Department *</Label>
                  <select
                    id="onboard-dept"
                    required
                    value={newDepartmentId}
                    onChange={(e) => setNewDepartmentId(e.target.value)}
                    className={NATIVE_SELECT_CLASS}
                  >
                    {(metadata?.departments ?? []).map((dept) => (
                      <option key={dept.id} value={dept.id}>
                        {dept.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="onboard-designation">Designation *</Label>
                  <Input
                    id="onboard-designation"
                    required
                    value={newDesignation}
                    onChange={(e) => setNewDesignation(e.target.value)}
                    placeholder="e.g. Full Stack Engineer"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="onboard-employment-type">Employment Type *</Label>
                  <select
                    id="onboard-employment-type"
                    value={newEmploymentType}
                    onChange={(e) => setNewEmploymentType(e.target.value as EmploymentType)}
                    className={NATIVE_SELECT_CLASS}
                  >
                    <option value="FULL_TIME">Full Time</option>
                    <option value="CONTRACT">Contract</option>
                    <option value="PART_TIME">Part Time</option>
                  </select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="onboard-joined">Joined Date *</Label>
                  <Input
                    id="onboard-joined"
                    type="date"
                    required
                    value={newJoinedAt}
                    onChange={(e) => setNewJoinedAt(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="onboard-bio">Notes / Bio (Optional)</Label>
                  <Input
                    id="onboard-bio"
                    value={newBio}
                    onChange={(e) => setNewBio(e.target.value)}
                    placeholder="e.g. Backend systems & PostgreSQL specialist"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <Label>Canonical Roles * (Select at least one)</Label>
                <div className="grid gap-2 rounded-md border p-3 sm:grid-cols-2">
                  {(metadata?.roles ?? []).map((role) => {
                    const checked = newRoleCodes.includes(role.code);
                    return (
                      <label
                        key={role.code}
                        className="flex cursor-pointer items-center gap-2 text-xs font-medium"
                      >
                        <Checkbox
                          checked={checked}
                          onCheckedChange={() =>
                            toggleRoleSelection(role.code, newRoleCodes, setNewRoleCodes)
                          }
                        />
                        <span>{ROLE_LABELS[role.code] ?? role.name}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2 rounded-md border bg-muted/20 p-3">
                <Label className="flex items-center gap-1.5">
                  <KeyRoundIcon className="size-3.5" />
                  Credential Setup Mode
                </Label>
                <div className="grid gap-2 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => setCredentialMode("INITIAL_PASSWORD")}
                    className={`rounded-md border px-3 py-2 text-left text-xs transition ${
                      credentialMode === "INITIAL_PASSWORD"
                        ? "border-primary bg-primary/5 font-medium text-foreground"
                        : "border-border text-muted-foreground"
                    }`}
                  >
                    <div>Set Initial Password</div>
                    <div className="mt-0.5 text-[11px] opacity-80">
                      Create temporary strong password to share securely
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setCredentialMode("RESET_TOKEN_INVITE")}
                    className={`rounded-md border px-3 py-2 text-left text-xs transition ${
                      credentialMode === "RESET_TOKEN_INVITE"
                        ? "border-primary bg-primary/5 font-medium text-foreground"
                        : "border-border text-muted-foreground"
                    }`}
                  >
                    <div>One-Time Invite Token</div>
                    <div className="mt-0.5 text-[11px] opacity-80">
                      Generate single-use setup token (no plaintext password)
                    </div>
                  </button>
                </div>

                {credentialMode === "INITIAL_PASSWORD" ? (
                  <div className="space-y-1.5 pt-2">
                    <Label htmlFor="onboard-password">Initial Strong Password *</Label>
                    <div className="relative">
                      <Input
                        id="onboard-password"
                        type={showPassword ? "text" : "password"}
                        required
                        value={initialPassword}
                        onChange={(e) => setInitialPassword(e.target.value)}
                        placeholder="Min 8 chars, upper, lower, and number"
                        className="pr-9"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        className="absolute inset-y-0 right-2 flex items-center text-muted-foreground hover:text-foreground"
                        aria-label={showPassword ? "Hide password" : "Show password"}
                      >
                        {showPassword ? (
                          <EyeOffIcon className="size-4" />
                        ) : (
                          <EyeIcon className="size-4" />
                        )}
                      </button>
                    </div>
                  </div>
                ) : null}
              </div>

              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setAddOpen(false)}
                  disabled={submitting}
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={submitting}>
                  {submitting ? "Creating..." : "Create Employee Account"}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {/* Edit Employee Profile Dialog */}
      <Dialog
        open={Boolean(editingEmployee)}
        onOpenChange={(open) => {
          if (!open) setEditingEmployee(null);
        }}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Edit Employee Profile</DialogTitle>
            <DialogDescription>
              Update organizational profile details for {editingEmployee?.email}.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleEditProfileSubmit} className="space-y-3">
            {formError ? (
              <div className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                {formError}
              </div>
            ) : null}
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="edit-name">Full Name *</Label>
                <Input
                  id="edit-name"
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="edit-dept">Department *</Label>
                <select
                  id="edit-dept"
                  required
                  value={editDepartmentId}
                  onChange={(e) => setEditDepartmentId(e.target.value)}
                  className={NATIVE_SELECT_CLASS}
                >
                  {(metadata?.departments ?? []).map((dept) => (
                    <option key={dept.id} value={dept.id}>
                      {dept.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="edit-designation">Designation *</Label>
                <Input
                  id="edit-designation"
                  required
                  value={editDesignation}
                  onChange={(e) => setEditDesignation(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="edit-employment-type">Employment Type *</Label>
                <select
                  id="edit-employment-type"
                  value={editEmploymentType}
                  onChange={(e) => setEditEmploymentType(e.target.value as EmploymentType)}
                  className={NATIVE_SELECT_CLASS}
                >
                  <option value="FULL_TIME">Full Time</option>
                  <option value="CONTRACT">Contract</option>
                  <option value="PART_TIME">Part Time</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="edit-joined">Joined Date</Label>
                <Input
                  id="edit-joined"
                  type="date"
                  value={editJoinedAt}
                  onChange={(e) => setEditJoinedAt(e.target.value)}
                />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="edit-bio">Notes / Bio (Optional)</Label>
                <Input
                  id="edit-bio"
                  value={editBio}
                  onChange={(e) => setEditBio(e.target.value)}
                />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="edit-reason">Audit Note (Optional)</Label>
                <Input
                  id="edit-reason"
                  value={editReason}
                  onChange={(e) => setEditReason(e.target.value)}
                  placeholder="Reason for profile adjustment"
                />
              </div>
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setEditingEmployee(null)}
                disabled={submitting}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? "Saving..." : "Save Profile"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Manage Canonical Roles Dialog */}
      <Dialog
        open={Boolean(rolesEmployee)}
        onOpenChange={(open) => {
          if (!open) setRolesEmployee(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Manage Canonical Roles</DialogTitle>
            <DialogDescription>
              Update live PostgreSQL RBAC roles for {rolesEmployee?.name}. Changes are recorded in{" "}
              <code className="font-mono text-xs">RBAC_ROLE_CHANGED</code> audit logs.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleUpdateRolesSubmit} className="space-y-4">
            {formError ? (
              <div className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                {formError}
              </div>
            ) : null}

            <div className="space-y-2 rounded-md border p-3">
              {(metadata?.roles ?? []).map((role) => {
                const checked = selectedRoleCodes.includes(role.code);
                const disableSelfAdminRemoval =
                  rolesEmployee?.userId === currentUserId &&
                  role.code === "ADMIN_CEO" &&
                  checked;

                return (
                  <label
                    key={role.code}
                    className={`flex items-start gap-2.5 rounded p-1.5 text-xs ${
                      disableSelfAdminRemoval ? "cursor-not-allowed opacity-60" : "cursor-pointer"
                    }`}
                  >
                    <Checkbox
                      checked={checked}
                      disabled={disableSelfAdminRemoval}
                      onCheckedChange={() => {
                        if (disableSelfAdminRemoval) return;
                        toggleRoleSelection(role.code, selectedRoleCodes, setSelectedRoleCodes);
                      }}
                    />
                    <div>
                      <div className="font-medium text-foreground">
                        {ROLE_LABELS[role.code] ?? role.name}
                      </div>
                      {role.description ? (
                        <div className="text-[11px] text-muted-foreground">{role.description}</div>
                      ) : null}
                    </div>
                  </label>
                );
              })}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="role-reason">Reason for Change (Optional)</Label>
              <Input
                id="role-reason"
                value={roleReason}
                onChange={(e) => setRoleReason(e.target.value)}
                placeholder="e.g. Promoted to Project Manager"
              />
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setRolesEmployee(null)}
                disabled={submitting}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? "Updating..." : "Save Role Assignments"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Deactivate / Activate Confirmation Dialog */}
      <ConfirmationDialog
        open={Boolean(statusTarget)}
        onOpenChange={(open) => {
          if (!open) setStatusTarget(null);
        }}
        title={
          statusTarget?.nextIsActive
            ? `Reactivate ${statusTarget.employee.name}?`
            : `Deactivate ${statusTarget?.employee.name ?? "Employee"}?`
        }
        description={
          statusTarget?.nextIsActive
            ? "Reactivating this employee restores login eligibility with their assigned canonical roles."
            : "Deactivating this account preserves all historical project, task, and audit records while immediately revoking all active login sessions."
        }
        confirmLabel={statusTarget?.nextIsActive ? "Reactivate Account" : "Deactivate & Revoke Sessions"}
        variant={statusTarget?.nextIsActive ? "default" : "destructive"}
        onConfirm={() => {
          void handleConfirmStatusChange();
        }}
      />
    </PageContainer>
  );
}
