"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { Building2Icon, Edit3Icon, PlusIcon, RefreshCwIcon } from "lucide-react";
import { toast } from "sonner";
import { PageContainer } from "@/components/layout/page-container";
import { EmptyState } from "@/components/shared/empty-state";
import { FilterToolbar } from "@/components/shared/filter-toolbar";
import { LoadingSkeleton } from "@/components/shared/loading-skeleton";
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
import { Textarea } from "@/components/ui/textarea";
import type { ClientStatus, ClientType } from "@/generated/prisma/enums";
import { useEffectiveCapabilities } from "@/hooks/use-effective-capabilities";
import {
  CLIENT_STATUS_LABELS,
  CLIENT_TYPE_LABELS,
  type ClientSummaryDto,
} from "@/modules/clients";

interface ClientsApiResponse {
  success: boolean;
  data?: {
    items: ClientSummaryDto[];
    pagination: { page: number; pageSize: number; total: number; totalPages: number };
  };
  error?: { message?: string };
}

const SELECT_CLS =
  "h-9 rounded-md border border-input bg-background px-3 text-sm text-foreground shadow-xs outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30";

export function ClientsListView() {
  const router = useRouter();
  const capabilities = useEffectiveCapabilities();
  const canCreateClient = capabilities.canCreateQuery;

  const [clients, setClients] = useState<ClientSummaryDto[]>([]);
  const [pagination, setPagination] = useState({ page: 1, pageSize: 20, total: 0, totalPages: 1 });
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [typeFilter, setTypeFilter] = useState<string>("ALL");
  const [page, setPage] = useState(1);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [editingClient, setEditingClient] = useState<ClientSummaryDto | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [companyName, setCompanyName] = useState("");
  const [clientType, setClientType] = useState<ClientType>("SMB");
  const [country, setCountry] = useState("");
  const [industry, setIndustry] = useState("");
  const [website, setWebsite] = useState("");
  const [status, setStatus] = useState<ClientStatus>("PROSPECT");
  const [notes, setNotes] = useState("");
  const [contactName, setContactName] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [contactDesignation, setContactDesignation] = useState("");

  const refresh = useCallback(() => {
    setLoading(true);
    setErrorMessage(null);
    setReloadNonce((n) => n + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const params = new URLSearchParams({ page: String(page), pageSize: "20" });
        if (search.trim()) params.set("search", search.trim());
        if (statusFilter !== "ALL") params.set("status", statusFilter);
        if (typeFilter !== "ALL") params.set("clientType", typeFilter);

        const res = await fetch(`/api/clients?${params.toString()}`, { cache: "no-store" });
        const payload = (await res.json()) as ClientsApiResponse;
        if (!res.ok || !payload.success || !payload.data) {
          throw new Error(payload.error?.message ?? "Failed to load clients.");
        }
        if (!cancelled) {
          setClients(payload.data.items);
          setPagination(payload.data.pagination);
          setErrorMessage(null);
        }
      } catch (err) {
        if (!cancelled) {
          setErrorMessage(err instanceof Error ? err.message : "Failed to load clients.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [page, search, statusFilter, typeFilter, reloadNonce]);

  function resetForm() {
    setFormError(null);
    setEditingClient(null);
    setCompanyName("");
    setClientType("SMB");
    setCountry("");
    setIndustry("");
    setWebsite("");
    setStatus("PROSPECT");
    setNotes("");
    setContactName("");
    setContactEmail("");
    setContactPhone("");
    setContactDesignation("");
  }

  function openCreateDialog() {
    resetForm();
    setCreateOpen(true);
  }

  function openEditDialog(client: ClientSummaryDto) {
    setFormError(null);
    setEditingClient(client);
    setCompanyName(client.companyName);
    setClientType(client.clientType);
    setCountry(client.country);
    setIndustry(client.industry ?? "");
    setWebsite(client.website ?? "");
    setStatus(client.status);
    setNotes(client.notes ?? "");
    setContactName("");
    setContactEmail("");
    setContactPhone("");
    setContactDesignation("");
    setCreateOpen(true);
  }

  async function handleFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);

    if (!editingClient) {
      const anyContactField =
        contactName.trim().length > 0 ||
        contactEmail.trim().length > 0 ||
        contactPhone.trim().length > 0 ||
        contactDesignation.trim().length > 0;
      if (anyContactField && (!contactName.trim() || !contactEmail.trim())) {
        setFormError(
          "Provide both Contact Name and Contact Email when registering a primary contact.",
        );
        return;
      }
    }

    setSubmitting(true);
    try {
      if (editingClient) {
        const res = await fetch(`/api/clients/${editingClient.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            companyName,
            clientType,
            country,
            industry: industry || null,
            website: website || null,
            status,
            notes: notes || null,
          }),
        });
        const payload = (await res.json()) as { success: boolean; error?: { message?: string } };
        if (!res.ok || !payload.success) {
          setFormError(payload.error?.message ?? "Failed to update client.");
          return;
        }
        toast.success(`Client "${companyName}" updated.`);
      } else {
        const hasContact = contactName.trim().length > 0 && contactEmail.trim().length > 0;
        const res = await fetch("/api/clients", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            companyName,
            clientType,
            country,
            industry: industry || null,
            website: website || null,
            status,
            notes: notes || null,
            ...(hasContact
              ? {
                  primaryContact: {
                    name: contactName,
                    email: contactEmail,
                    phone: contactPhone || null,
                    designation: contactDesignation || null,
                    isPrimary: true,
                  },
                }
              : {}),
          }),
        });
        const payload = (await res.json()) as { success: boolean; error?: { message?: string } };
        if (!res.ok || !payload.success) {
          setFormError(payload.error?.message ?? "Failed to create client.");
          return;
        }
        toast.success(`Client "${companyName}" created.`);
      }

      setCreateOpen(false);
      resetForm();
      refresh();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Network error saving client.");
    } finally {
      setSubmitting(false);
    }
  }

  const hasFilters = search.trim().length > 0 || statusFilter !== "ALL" || typeFilter !== "ALL";

  return (
    <PageContainer>
      <PageHeader
        title="Clients"
        description="Agency client directory, primary contacts, linked queries, and project engagement accounts."
        badge={
          <Badge variant="outline" className="gap-1">
            <Building2Icon className="size-3" />
            {pagination.total} Clients
          </Badge>
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" onClick={refresh} disabled={loading}>
              <RefreshCwIcon className="mr-1.5 size-3.5" />
              Refresh
            </Button>
            {canCreateClient ? (
              <Button size="sm" onClick={openCreateDialog}>
                <PlusIcon className="mr-1.5 size-4" />
                Add Client
              </Button>
            ) : null}
          </div>
        }
      />

      <FilterToolbar>
        <SearchInput
          value={search}
          onChange={(v) => {
            setSearch(v);
            setPage(1);
          }}
          placeholder="Search company, country, industry, or contact..."
          className="w-full sm:w-80"
        />
        <select
          aria-label="Filter by client status"
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setPage(1);
          }}
          className={SELECT_CLS}
        >
          <option value="ALL">All Statuses</option>
          <option value="ACTIVE">Active</option>
          <option value="PROSPECT">Prospect</option>
          <option value="INACTIVE">Inactive</option>
        </select>
        <select
          aria-label="Filter by client type"
          value={typeFilter}
          onChange={(e) => {
            setTypeFilter(e.target.value);
            setPage(1);
          }}
          className={SELECT_CLS}
        >
          <option value="ALL">All Types</option>
          <option value="ENTERPRISE">Enterprise</option>
          <option value="STARTUP">Startup</option>
          <option value="SMB">SMB</option>
          <option value="AGENCY_PARTNER">Agency Partner</option>
        </select>
        {hasFilters ? (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              setSearch("");
              setStatusFilter("ALL");
              setTypeFilter("ALL");
              setPage(1);
            }}
          >
            Clear Filters
          </Button>
        ) : null}
      </FilterToolbar>

      {errorMessage ? (
        <div className="flex items-center justify-between rounded-md border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          <span>{errorMessage}</span>
          <Button size="sm" variant="outline" onClick={refresh}>
            Retry
          </Button>
        </div>
      ) : null}

      {loading ? (
        <LoadingSkeleton rows={6} />
      ) : clients.length === 0 ? (
        <EmptyState
          title="No clients found"
          description={
            hasFilters
              ? "No client accounts matched your current search or filter selection."
              : "Add your first agency client account to register primary contacts and log sales queries."
          }
          action={
            hasFilters ? (
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setSearch("");
                  setStatusFilter("ALL");
                  setTypeFilter("ALL");
                  setPage(1);
                }}
              >
                Clear Filters
              </Button>
            ) : canCreateClient ? (
              <Button size="sm" onClick={openCreateDialog}>
                <PlusIcon className="mr-1.5 size-4" />
                Add First Client
              </Button>
            ) : null
          }
        />
      ) : (
        <Card>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Client / Company</TableHead>
                    <TableHead>Primary Contact</TableHead>
                    <TableHead>Country</TableHead>
                    <TableHead>Queries</TableHead>
                    <TableHead>Projects</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {clients.map((client) => {
                    const primary =
                      client.contacts.find((c) => c.isPrimary) ?? client.contacts[0];
                    return (
                      <TableRow
                        key={client.id}
                        className="cursor-pointer hover:bg-muted/40"
                        onClick={() => router.push(`/clients/${client.id}`)}
                      >
                        <TableCell>
                          <Link
                            href={`/clients/${client.id}`}
                            onClick={(e) => e.stopPropagation()}
                            className="font-medium text-foreground hover:text-primary"
                          >
                            {client.companyName}
                          </Link>
                          <div className="text-xs text-muted-foreground">
                            {client.industry ?? "General"} ·{" "}
                            {CLIENT_TYPE_LABELS[client.clientType]}
                          </div>
                        </TableCell>
                        <TableCell>
                          {primary ? (
                            <div>
                              <div className="text-xs font-medium">{primary.name}</div>
                              <div className="text-[11px] text-muted-foreground">
                                {primary.email}
                              </div>
                            </div>
                          ) : (
                            <span className="text-xs text-amber-600">No contact added</span>
                          )}
                        </TableCell>
                        <TableCell className="text-xs">{client.country}</TableCell>
                        <TableCell className="font-medium tabular-nums">
                          {client.queriesCount}
                        </TableCell>
                        <TableCell className="font-medium tabular-nums">
                          {client.projectsCount}
                        </TableCell>
                        <TableCell>
                          <StatusBadge status={CLIENT_STATUS_LABELS[client.status]} />
                        </TableCell>
                        <TableCell className="text-right" onClick={(e) => e.stopPropagation()}>
                          <div className="flex justify-end gap-1">
                            {canCreateClient ? (
                              <>
                                <Button
                                  size="xs"
                                  variant="outline"
                                  onClick={() => openEditDialog(client)}
                                >
                                  <Edit3Icon className="mr-1 size-3" />
                                  Edit
                                </Button>
                                <Button
                                  size="xs"
                                  variant="outline"
                                  render={<Link href={`/sales/queries?newForClient=${client.id}`} />}
                                >
                                  + Query
                                </Button>
                              </>
                            ) : (
                              <Button
                                size="xs"
                                variant="outline"
                                render={<Link href={`/clients/${client.id}`} />}
                              >
                                View
                              </Button>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>
      )}

      {pagination.totalPages > 1 ? (
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span>
            Page {pagination.page} of {pagination.totalPages} ({pagination.total} clients)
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

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>
              {editingClient ? `Edit ${editingClient.companyName}` : "Add Client Account"}
            </DialogTitle>
            <DialogDescription>
              {editingClient
                ? "Update client organization profile, classification, or account status. Manage contacts on the Client detail page."
                : "Register a client organization and primary contact person in PostgreSQL."}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleFormSubmit} className="space-y-4">
            {formError ? (
              <div className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                {formError}
              </div>
            ) : null}

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="client-company">Company Name *</Label>
                <Input
                  id="client-company"
                  required
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  placeholder="e.g., Northstar Logistics Ltd."
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="client-country">Country *</Label>
                <Input
                  id="client-country"
                  required
                  value={country}
                  onChange={(e) => setCountry(e.target.value)}
                  placeholder="e.g., United States"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="client-type">Client Type *</Label>
                <select
                  id="client-type"
                  value={clientType}
                  onChange={(e) => setClientType(e.target.value as ClientType)}
                  className={`w-full ${SELECT_CLS}`}
                >
                  <option value="SMB">SMB</option>
                  <option value="STARTUP">Startup</option>
                  <option value="ENTERPRISE">Enterprise</option>
                  <option value="AGENCY_PARTNER">Agency Partner</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="client-industry">Industry</Label>
                <Input
                  id="client-industry"
                  value={industry}
                  onChange={(e) => setIndustry(e.target.value)}
                  placeholder="e.g., FinTech, Logistics"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="client-status">Account Status</Label>
                <select
                  id="client-status"
                  value={status}
                  onChange={(e) => setStatus(e.target.value as ClientStatus)}
                  className={`w-full ${SELECT_CLS}`}
                >
                  <option value="PROSPECT">Prospect</option>
                  <option value="ACTIVE">Active</option>
                  <option value="INACTIVE">Inactive</option>
                </select>
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="client-website">Website</Label>
                <Input
                  id="client-website"
                  value={website}
                  onChange={(e) => setWebsite(e.target.value)}
                  placeholder="https://example.com"
                />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="client-notes">Notes</Label>
                <Textarea
                  id="client-notes"
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Background, billing currency preferences, or strategic notes..."
                />
              </div>
            </div>

            {!editingClient ? (
              <div className="space-y-3 rounded-md border bg-muted/20 p-3">
                <div className="text-xs font-semibold text-foreground">
                  Primary Contact (Recommended for sales activities)
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <Label htmlFor="contact-name">Contact Name</Label>
                    <Input
                      id="contact-name"
                      value={contactName}
                      onChange={(e) => setContactName(e.target.value)}
                      placeholder="e.g., Sarah Jenkins"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="contact-email">Contact Email</Label>
                    <Input
                      id="contact-email"
                      type="email"
                      value={contactEmail}
                      onChange={(e) => setContactEmail(e.target.value)}
                      placeholder="sarah@northstar.io"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="contact-phone">Phone</Label>
                    <Input
                      id="contact-phone"
                      value={contactPhone}
                      onChange={(e) => setContactPhone(e.target.value)}
                      placeholder="+1 555-0142"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="contact-designation">Designation</Label>
                    <Input
                      id="contact-designation"
                      value={contactDesignation}
                      onChange={(e) => setContactDesignation(e.target.value)}
                      placeholder="VP of Engineering"
                    />
                  </div>
                </div>
              </div>
            ) : null}

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting
                  ? "Saving..."
                  : editingClient
                    ? "Save Changes"
                    : "Create Client"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </PageContainer>
  );
}
