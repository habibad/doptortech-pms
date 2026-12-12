"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ArrowLeftIcon, Edit3Icon, PlusIcon, StarIcon, UserPlusIcon } from "lucide-react";
import { toast } from "sonner";
import { PageContainer } from "@/components/layout/page-container";
import { EmptyState } from "@/components/shared/empty-state";
import { LoadingSkeleton } from "@/components/shared/loading-skeleton";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import type { ClientStatus, ClientType } from "@/generated/prisma/enums";
import { useEffectiveCapabilities } from "@/hooks/use-effective-capabilities";
import {
  CLIENT_STATUS_LABELS,
  CLIENT_TYPE_LABELS,
  QUERY_STATUS_LABELS,
  type ClientContactDto,
  type ClientDetailDto,
} from "@/modules/clients";
import { formatCurrency, formatDate, formatDateTime } from "@/lib/utils";

const SELECT_CLS =
  "h-9 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground shadow-xs outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30";

export function ClientDetailView({ clientId }: { clientId: string }) {
  const capabilities = useEffectiveCapabilities();
  const canEdit = capabilities.canCreateQuery;

  const [client, setClient] = useState<ClientDetailDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  // Edit client dialog
  const [editOpen, setEditOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [editCompanyName, setEditCompanyName] = useState("");
  const [editCountry, setEditCountry] = useState("");
  const [editType, setEditType] = useState<ClientType>("SMB");
  const [editStatus, setEditStatus] = useState<ClientStatus>("ACTIVE");
  const [editIndustry, setEditIndustry] = useState("");
  const [editWebsite, setEditWebsite] = useState("");
  const [editNotes, setEditNotes] = useState("");

  // Contact dialog (add or edit)
  const [contactOpen, setContactOpen] = useState(false);
  const [editingContact, setEditingContact] = useState<ClientContactDto | null>(null);
  const [contactName, setContactName] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [contactDesignation, setContactDesignation] = useState("");
  const [contactPrimary, setContactPrimary] = useState(false);

  const refresh = useCallback(() => {
    setLoading(true);
    setErrorMessage(null);
    setReloadNonce((n) => n + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const res = await fetch(`/api/clients/${clientId}`, { cache: "no-store" });
        const payload = (await res.json()) as {
          success: boolean;
          data?: ClientDetailDto;
          error?: { message?: string };
        };
        if (!res.ok || !payload.success || !payload.data) {
          throw new Error(payload.error?.message ?? "Client record not found.");
        }
        if (!cancelled) {
          setClient(payload.data);
          setErrorMessage(null);
        }
      } catch (err) {
        if (!cancelled) {
          setErrorMessage(err instanceof Error ? err.message : "Failed to load client.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [clientId, reloadNonce]);

  function openEditDialog() {
    if (!client) return;
    setFormError(null);
    setEditCompanyName(client.companyName);
    setEditCountry(client.country);
    setEditType(client.clientType);
    setEditStatus(client.status);
    setEditIndustry(client.industry ?? "");
    setEditWebsite(client.website ?? "");
    setEditNotes(client.notes ?? "");
    setEditOpen(true);
  }

  async function handleSaveClient(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setFormError(null);
    try {
      const res = await fetch(`/api/clients/${clientId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          companyName: editCompanyName,
          country: editCountry,
          clientType: editType,
          status: editStatus,
          industry: editIndustry || null,
          website: editWebsite || null,
          notes: editNotes || null,
        }),
      });
      const payload = (await res.json()) as { success: boolean; error?: { message?: string } };
      if (!res.ok || !payload.success) {
        setFormError(payload.error?.message ?? "Failed to update client.");
        return;
      }
      toast.success("Client account updated.");
      setEditOpen(false);
      refresh();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Failed to update client.");
    } finally {
      setSubmitting(false);
    }
  }

  function openContactDialog(contact?: ClientContactDto) {
    setFormError(null);
    if (contact) {
      setEditingContact(contact);
      setContactName(contact.name);
      setContactEmail(contact.email);
      setContactPhone(contact.phone ?? "");
      setContactDesignation(contact.designation ?? "");
      setContactPrimary(contact.isPrimary);
    } else {
      setEditingContact(null);
      setContactName("");
      setContactEmail("");
      setContactPhone("");
      setContactDesignation("");
      setContactPrimary(false);
    }
    setContactOpen(true);
  }

  async function handleSaveContact(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setFormError(null);
    try {
      const url = editingContact
        ? `/api/clients/${clientId}/contacts/${editingContact.id}`
        : `/api/clients/${clientId}/contacts`;
      const method = editingContact ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: contactName,
          email: contactEmail,
          phone: contactPhone || null,
          designation: contactDesignation || null,
          isPrimary: contactPrimary,
        }),
      });
      const payload = (await res.json()) as { success: boolean; error?: { message?: string } };
      if (!res.ok || !payload.success) {
        setFormError(payload.error?.message ?? "Failed to save contact.");
        return;
      }
      toast.success(editingContact ? "Contact updated." : "Contact added.");
      setContactOpen(false);
      refresh();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Failed to save contact.");
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <PageContainer>
        <LoadingSkeleton rows={6} />
      </PageContainer>
    );
  }

  if (errorMessage || !client) {
    return (
      <PageContainer>
        <EmptyState
          title="Client not found"
          description={errorMessage ?? "This client record could not be loaded."}
          action={
            <Button variant="outline" render={<Link href="/clients" />}>
              Back to Clients
            </Button>
          }
        />
      </PageContainer>
    );
  }

  return (
    <PageContainer>
      <div className="mb-2">
        <Link
          href="/clients"
          className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeftIcon className="size-3.5" />
          Back to Clients
        </Link>
      </div>

      <PageHeader
        title={client.companyName}
        description={`${client.industry ?? "General"} · ${CLIENT_TYPE_LABELS[client.clientType]} · ${client.country}`}
        badge={<StatusBadge status={CLIENT_STATUS_LABELS[client.status]} />}
        actions={
          canEdit ? (
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" onClick={openEditDialog}>
                <Edit3Icon className="mr-1.5 size-3.5" />
                Edit Client
              </Button>
              <Button
                variant="outline"
                size="sm"
                render={<Link href={`/sales/queries?newForClient=${client.id}`} />}
              >
                <PlusIcon className="mr-1.5 size-3.5" />
                New Query
              </Button>
              <Button size="sm" onClick={() => openContactDialog()}>
                <UserPlusIcon className="mr-1.5 size-3.5" />
                Add Contact
              </Button>
            </div>
          ) : null
        }
      />

      <Tabs defaultValue="overview" className="space-y-4">
        <TabsList className="flex h-auto flex-wrap justify-start">
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="contacts">Contacts ({client.contacts.length})</TabsTrigger>
          <TabsTrigger value="queries">Queries ({client.queries.length})</TabsTrigger>
          <TabsTrigger value="projects">Projects ({client.projects.length})</TabsTrigger>
          <TabsTrigger value="communications">
            Communication History ({client.recentInteractions.length})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="overview">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Account Summary</CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-1 gap-4 text-sm sm:grid-cols-3">
              <div>
                <div className="text-xs text-muted-foreground">Account Created</div>
                <div className="font-medium">{formatDate(client.createdAt)}</div>
              </div>
              <div>
                <div className="text-xs text-muted-foreground">Website</div>
                <div className="font-medium">{client.website ?? "—"}</div>
              </div>
              <div>
                <div className="text-xs text-muted-foreground">Engagement Counts</div>
                <div className="font-medium">
                  {client.queriesCount} queries · {client.projectsCount} projects
                </div>
              </div>
              <div className="sm:col-span-3">
                <div className="text-xs text-muted-foreground">Account Notes</div>
                <p className="mt-1 text-foreground">{client.notes ?? "No notes recorded."}</p>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="contacts">
          {client.contacts.length === 0 ? (
            <EmptyState
              title="No contacts recorded"
              description="Add a client contact person to link queries and interactions."
              action={
                canEdit ? (
                  <Button size="sm" onClick={() => openContactDialog()}>
                    <PlusIcon className="mr-1.5 size-3.5" />
                    Add First Contact
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {client.contacts.map((contact) => (
                <Card key={contact.id}>
                  <CardContent className="flex items-start justify-between gap-3 pt-4 text-sm">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 font-medium">
                        {contact.name}
                        {contact.isPrimary ? (
                          <Badge variant="secondary" className="gap-1 text-[10px]">
                            <StarIcon className="size-2.5 fill-current" />
                            Primary
                          </Badge>
                        ) : null}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {contact.designation ?? "Contact Person"}
                      </div>
                      <div className="text-xs text-foreground">{contact.email}</div>
                      {contact.phone ? (
                        <div className="text-xs text-muted-foreground">{contact.phone}</div>
                      ) : null}
                    </div>
                    {canEdit ? (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => openContactDialog(contact)}
                      >
                        Edit
                      </Button>
                    ) : null}
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </TabsContent>

        <TabsContent value="queries">
          <Card>
            <CardContent className="space-y-3 pt-4">
              {client.queries.length === 0 ? (
                <p className="text-sm text-muted-foreground">No client queries logged yet.</p>
              ) : (
                client.queries.map((q) => (
                  <div
                    key={q.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3 text-sm"
                  >
                    <div>
                      <Link
                        href={`/sales/queries/${q.id}`}
                        className="font-mono text-xs font-semibold text-primary hover:underline"
                      >
                        {q.queryCode}
                      </Link>
                      <div className="font-medium">{q.subject}</div>
                      <div className="text-xs text-muted-foreground">
                        Source: {q.leadSourceName} · {formatDate(q.receivedAt)}
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="font-semibold tabular-nums">
                        {formatCurrency(Number(q.estimatedBudget), q.currency)}
                      </span>
                      <StatusBadge status={QUERY_STATUS_LABELS[q.status]} />
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="projects">
          <Card>
            <CardContent className="space-y-3 pt-4">
              {client.projects.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No launched projects yet for this client.
                </p>
              ) : (
                client.projects.map((p) => (
                  <div
                    key={p.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3 text-sm"
                  >
                    <div>
                      <Link
                        href={`/projects/${p.id}`}
                        className="font-mono text-xs font-semibold text-primary hover:underline"
                      >
                        {p.projectCode}
                      </Link>
                      <div className="font-medium">{p.title}</div>
                      <div className="text-xs text-muted-foreground">
                        Launch: {formatDate(p.launchDate)} · Deadline: {formatDate(p.deadline)}
                      </div>
                    </div>
                    <StatusBadge status={p.status} />
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="communications">
          <Card>
            <CardContent className="space-y-3 pt-4">
              {client.recentInteractions.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No client interactions recorded yet.
                </p>
              ) : (
                client.recentInteractions.map((i) => (
                  <div key={i.id} className="rounded-md border p-3 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-medium">{i.subject}</span>
                      <Badge variant="outline" className="text-[11px]">
                        {i.channel} ({i.direction})
                      </Badge>
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">{i.summary}</p>
                    <div className="mt-2 text-[11px] text-muted-foreground">
                      By {i.handledByName}
                      {i.contactName ? ` with ${i.contactName}` : ""} ·{" "}
                      {formatDateTime(i.occurredAt)}
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Edit Client Dialog */}
      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Edit Client Account</DialogTitle>
            <DialogDescription>
              Update organization profile without modifying linked deal or audit history.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveClient} className="space-y-3">
            {formError ? (
              <div className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                {formError}
              </div>
            ) : null}
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1 sm:col-span-2">
                <Label htmlFor="edit-company">Company Name *</Label>
                <Input
                  id="edit-company"
                  required
                  value={editCompanyName}
                  onChange={(e) => setEditCompanyName(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="edit-country">Country *</Label>
                <Input
                  id="edit-country"
                  required
                  value={editCountry}
                  onChange={(e) => setEditCountry(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="edit-type">Client Type</Label>
                <select
                  id="edit-type"
                  value={editType}
                  onChange={(e) => setEditType(e.target.value as ClientType)}
                  className={SELECT_CLS}
                >
                  <option value="SMB">SMB</option>
                  <option value="STARTUP">Startup</option>
                  <option value="ENTERPRISE">Enterprise</option>
                  <option value="AGENCY_PARTNER">Agency Partner</option>
                </select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="edit-status">Status</Label>
                <select
                  id="edit-status"
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value as ClientStatus)}
                  className={SELECT_CLS}
                >
                  <option value="PROSPECT">Prospect</option>
                  <option value="ACTIVE">Active</option>
                  <option value="INACTIVE">Inactive</option>
                </select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="edit-industry">Industry</Label>
                <Input
                  id="edit-industry"
                  value={editIndustry}
                  onChange={(e) => setEditIndustry(e.target.value)}
                />
              </div>
              <div className="space-y-1 sm:col-span-2">
                <Label htmlFor="edit-website">Website</Label>
                <Input
                  id="edit-website"
                  value={editWebsite}
                  onChange={(e) => setEditWebsite(e.target.value)}
                />
              </div>
              <div className="space-y-1 sm:col-span-2">
                <Label htmlFor="edit-notes">Notes</Label>
                <Textarea
                  id="edit-notes"
                  rows={2}
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                />
              </div>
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

      {/* Contact Add/Edit Dialog */}
      <Dialog open={contactOpen} onOpenChange={setContactOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{editingContact ? "Edit Contact" : "Add Client Contact"}</DialogTitle>
            <DialogDescription>
              Manage stakeholders for {client.companyName}. Only one primary contact is permitted per
              client.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveContact} className="space-y-3">
            {formError ? (
              <div className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                {formError}
              </div>
            ) : null}
            <div className="space-y-1">
              <Label htmlFor="c-name">Full Name *</Label>
              <Input
                id="c-name"
                required
                value={contactName}
                onChange={(e) => setContactName(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="c-email">Email Address *</Label>
              <Input
                id="c-email"
                type="email"
                required
                value={contactEmail}
                onChange={(e) => setContactEmail(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="c-phone">Phone</Label>
              <Input
                id="c-phone"
                value={contactPhone}
                onChange={(e) => setContactPhone(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="c-designation">Designation</Label>
              <Input
                id="c-designation"
                value={contactDesignation}
                onChange={(e) => setContactDesignation(e.target.value)}
              />
            </div>
            <label className="flex cursor-pointer items-center gap-2 pt-1 text-xs font-medium">
              <Checkbox
                checked={contactPrimary}
                disabled={Boolean(editingContact?.isPrimary)}
                onCheckedChange={(checked) => setContactPrimary(Boolean(checked))}
              />
              <span>Set as Primary Client Contact</span>
            </label>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setContactOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? "Saving..." : "Save Contact"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </PageContainer>
  );
}
