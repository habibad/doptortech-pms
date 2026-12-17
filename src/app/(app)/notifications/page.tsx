"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  BellIcon,
  CheckCheckIcon,
  ClockIcon,
  MailIcon,
  RefreshCwIcon,
  RotateCwIcon,
  SettingsIcon,
} from "lucide-react";
import { toast } from "sonner";
import { PageContainer } from "@/components/layout/page-container";
import { useAuthorization } from "@/components/providers/auth-session-provider";
import { useNotifications } from "@/components/providers/notifications-provider";
import { EmptyState } from "@/components/shared/empty-state";
import { FilterToolbar } from "@/components/shared/filter-toolbar";
import { LoadingSkeleton } from "@/components/shared/loading-skeleton";
import { PageHeader } from "@/components/shared/page-header";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PERMISSION_CODES } from "@/modules/auth";
import {
  formatNotificationEventLabel,
  sanitizeNotificationActionUrl,
} from "@/modules/notifications";
import type {
  EmailDeliveryDto,
  NotificationItemDto,
  NotificationPreferenceDto,
} from "@/modules/notifications/services/notification.service";
import { cn, formatDateTime } from "@/lib/utils";

const PAGE_SIZE = 15;

export default function NotificationsPage() {
  const { hasPermission } = useAuthorization();
  const canManageSystem = hasPermission(PERMISSION_CODES.SYSTEM_MANAGE);
  const { refreshNotifications } = useNotifications();

  const [activeTab, setActiveTab] = useState("feed");
  const [items, setItems] = useState<NotificationItemDto[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [pagination, setPagination] = useState({ page: 1, pageSize: PAGE_SIZE, total: 0, totalPages: 1 });
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [categoryFilter, setCategoryFilter] = useState("All");
  const [readFilter, setReadFilter] = useState<"All" | "Unread" | "Read">("All");

  // Preferences dialog
  const [prefsOpen, setPrefsOpen] = useState(false);
  const [prefsLoading, setPrefsLoading] = useState(false);
  const [prefsSaving, setPrefsSaving] = useState(false);
  const [prefs, setPrefs] = useState<NotificationPreferenceDto>({
    inAppEnabled: true,
    emailEnabled: true,
    assignmentsEnabled: true,
    tasksDeliverablesEnabled: true,
    handoversEnabled: true,
    updatedAt: null,
  });

  // Admin email delivery outbox queue
  const [deliveries, setDeliveries] = useState<EmailDeliveryDto[]>([]);
  const [deliveryCounts, setDeliveryCounts] = useState({
    PENDING: 0,
    SENT: 0,
    FAILED: 0,
    SKIPPED: 0,
  });
  const [deliveryStatusFilter, setDeliveryStatusFilter] = useState("ALL");
  const [deliveriesLoading, setDeliveriesLoading] = useState(false);
  const [deliveriesNonce, setDeliveriesNonce] = useState(0);
  const [processingQueue, setProcessingQueue] = useState(false);
  const [smtpConfigured, setSmtpConfigured] = useState<boolean | null>(null);

  const loadNotifications = useCallback(() => {
    setLoading(true);
    setErrorMessage(null);
    setReloadNonce((n) => n + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function fetchNotifications() {
      try {
        const params = new URLSearchParams({
          page: String(page),
          pageSize: String(PAGE_SIZE),
        });
        if (readFilter === "Unread") params.set("unreadOnly", "true");
        if (categoryFilter !== "All") params.set("eventType", categoryFilter);

        const response = await fetch(`/api/notifications?${params.toString()}`, {
          cache: "no-store",
        });
        const json = (await response.json()) as {
          success: boolean;
          data?: {
            items: NotificationItemDto[];
            unreadCount: number;
            categories: string[];
            pagination: { page: number; pageSize: number; total: number; totalPages: number };
          };
          error?: { message?: string };
        };
        if (cancelled) return;
        if (!response.ok || !json.success || !json.data) {
          setErrorMessage(json.error?.message ?? "Failed to load notifications.");
          return;
        }
        setItems(json.data.items);
        setUnreadCount(json.data.unreadCount);
        setCategories(json.data.categories);
        setPagination(json.data.pagination);
        setErrorMessage(null);
      } catch {
        if (!cancelled) setErrorMessage("Unable to reach notifications endpoint.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void fetchNotifications();
    return () => {
      cancelled = true;
    };
  }, [page, categoryFilter, readFilter, reloadNonce]);

  const loadDeliveries = useCallback(() => {
    if (!canManageSystem) return;
    setDeliveriesLoading(true);
    setDeliveriesNonce((n) => n + 1);
  }, [canManageSystem]);

  useEffect(() => {
    if (activeTab !== "deliveries" || !canManageSystem) return;
    let cancelled = false;
    async function fetchDeliveries() {
      try {
        const params = new URLSearchParams({
          page: "1",
          pageSize: "30",
          status: deliveryStatusFilter,
        });
        const res = await fetch(`/api/notifications/deliveries?${params.toString()}`, {
          cache: "no-store",
        });
        const json = (await res.json()) as {
          success: boolean;
          data?: {
            items: EmailDeliveryDto[];
            counts: { PENDING: number; SENT: number; FAILED: number; SKIPPED: number };
            smtpConfigured?: boolean;
          };
        };
        if (!cancelled && res.ok && json.success && json.data) {
          setDeliveries(json.data.items);
          setDeliveryCounts(json.data.counts);
          if (typeof json.data.smtpConfigured === "boolean") {
            setSmtpConfigured(json.data.smtpConfigured);
          }
        }
      } catch {
        if (!cancelled) toast.error("Unable to load email delivery logs.");
      } finally {
        if (!cancelled) setDeliveriesLoading(false);
      }
    }
    void fetchDeliveries();
    return () => {
      cancelled = true;
    };
  }, [activeTab, canManageSystem, deliveryStatusFilter, deliveriesNonce]);

  async function openPreferencesDialog() {
    setPrefsOpen(true);
    setPrefsLoading(true);
    try {
      const res = await fetch("/api/notifications/preferences", { cache: "no-store" });
      const json = (await res.json()) as {
        success: boolean;
        data?: NotificationPreferenceDto;
      };
      if (res.ok && json.success && json.data) {
        setPrefs(json.data);
      }
    } catch {
      toast.error("Unable to load notification preferences.");
    } finally {
      setPrefsLoading(false);
    }
  }

  async function handleSavePreferences(e: React.FormEvent) {
    e.preventDefault();
    setPrefsSaving(true);
    try {
      const res = await fetch("/api/notifications/preferences", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          inAppEnabled: prefs.inAppEnabled,
          emailEnabled: prefs.emailEnabled,
          assignmentsEnabled: prefs.assignmentsEnabled,
          tasksDeliverablesEnabled: prefs.tasksDeliverablesEnabled,
          handoversEnabled: prefs.handoversEnabled,
        }),
      });
      const json = (await res.json()) as {
        success: boolean;
        data?: NotificationPreferenceDto;
        error?: { message?: string };
      };
      if (!res.ok || !json.success || !json.data) {
        toast.error(json.error?.message ?? "Failed to update notification preferences.");
        return;
      }
      setPrefs(json.data);
      toast.success("Notification preferences saved.");
      setPrefsOpen(false);
    } catch {
      toast.error("Network error saving notification preferences.");
    } finally {
      setPrefsSaving(false);
    }
  }

  const visibleItems =
    readFilter === "Read" ? items.filter((item) => item.isRead) : items;

  const handleMarkRead = async (id: string) => {
    try {
      const response = await fetch("/api/notifications/read", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ notificationIds: [id] }),
      });
      if (!response.ok) {
        toast.error("Unable to mark notification as read.");
        return;
      }
      loadNotifications();
      await refreshNotifications();
      window.dispatchEvent(new CustomEvent("doptortech:notifications-changed"));
    } catch {
      toast.error("Unable to mark notification as read.");
    }
  };

  const handleMarkAllRead = async () => {
    try {
      const response = await fetch("/api/notifications/read", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      if (!response.ok) {
        toast.error("Unable to mark all notifications read.");
        return;
      }
      loadNotifications();
      await refreshNotifications();
      window.dispatchEvent(new CustomEvent("doptortech:notifications-changed"));
      toast.success("All unread notifications marked read.");
    } catch {
      toast.error("Unable to mark all notifications read.");
    }
  };

  async function handleAdminDeliveryAction(payload: {
    deliveryId?: string;
    processPending?: boolean;
    scanDeadlines?: boolean;
  }) {
    setProcessingQueue(true);
    try {
      const res = await fetch("/api/notifications/deliveries/retry", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as {
        success: boolean;
        data?: {
          mode: string;
          summary?: { processed: number; sent: number; skipped: number; failed: number };
          scanResult?: { tasksChecked: number; notificationsCreated: number };
        };
        error?: { message?: string };
      };
      if (!res.ok || !json.success || !json.data) {
        toast.error(json.error?.message ?? "Failed to execute delivery action.");
        return;
      }
      if (json.data.mode === "SCAN_DEADLINES" && json.data.scanResult) {
        toast.success(
          `Checked ${json.data.scanResult.tasksChecked} tasks; created ${json.data.scanResult.notificationsCreated} deadline alerts.`,
        );
        loadNotifications();
      } else if (json.data.summary) {
        const s = json.data.summary;
        toast.success(
          `Processed ${s.processed} email job(s): ${s.sent} sent, ${s.skipped} skipped, ${s.failed} failed.`,
        );
      }
      loadDeliveries();
    } catch {
      toast.error("Network error processing delivery action.");
    } finally {
      setProcessingQueue(false);
    }
  }

  function renderEmailBadge(status: NotificationItemDto["emailStatus"]) {
    if (!status) return null;
    if (status === "SENT") {
      return (
        <Badge variant="outline" className="gap-1 border-emerald-300 text-[10px] text-emerald-700">
          <MailIcon className="size-2.5" />
          Email Sent
        </Badge>
      );
    }
    if (status === "PENDING") {
      return (
        <Badge variant="outline" className="gap-1 text-[10px]">
          <ClockIcon className="size-2.5" />
          Email Pending
        </Badge>
      );
    }
    if (status === "SKIPPED") {
      return (
        <Badge variant="secondary" className="gap-1 text-[10px]">
          <MailIcon className="size-2.5" />
          Email Skipped
        </Badge>
      );
    }
    return (
      <Badge variant="destructive" className="gap-1 text-[10px]">
        <MailIcon className="size-2.5" />
        Email Failed
      </Badge>
    );
  }

  return (
    <PageContainer>
      <PageHeader
        title="Notifications Center"
        description="Centralized event-driven alerts across CRM queries, project launches, assignments, deliverables, scope changes, and shift handovers."
        badge={<Badge variant="secondary">{unreadCount} unread</Badge>}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" onClick={() => void openPreferencesDialog()}>
              <SettingsIcon className="mr-1.5 size-4" />
              Preferences
            </Button>
            <Button size="sm" variant="outline" onClick={loadNotifications} disabled={loading}>
              <RefreshCwIcon className="mr-1.5 size-4" />
              Refresh
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => void handleMarkAllRead()}
              disabled={unreadCount === 0}
            >
              <CheckCheckIcon className="mr-1.5 size-4" />
              Mark All Read
            </Button>
          </div>
        }
      />

      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
        <TabsList>
          <TabsTrigger value="feed">
            <BellIcon className="mr-1.5 size-3.5" />
            In-App Inbox ({pagination.total})
          </TabsTrigger>
          {canManageSystem ? (
            <TabsTrigger value="deliveries">
              <MailIcon className="mr-1.5 size-3.5" />
              Email Outbox Queue ({deliveryCounts.FAILED + deliveryCounts.PENDING})
            </TabsTrigger>
          ) : null}
        </TabsList>

        <TabsContent value="feed" className="space-y-4">
          <FilterToolbar>
            <Select
              value={categoryFilter}
              onValueChange={(v) => {
                if (v) {
                  setCategoryFilter(v);
                  setPage(1);
                }
              }}
            >
              <SelectTrigger className="w-60">
                <SelectValue placeholder="Category">
                  {categoryFilter === "All"
                    ? "All Categories"
                    : formatNotificationEventLabel(categoryFilter)}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="All">All Categories</SelectItem>
                {categories.map((cat) => (
                  <SelectItem key={cat} value={cat}>
                    {formatNotificationEventLabel(cat)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select
              value={readFilter}
              onValueChange={(v) => {
                if (v) {
                  setReadFilter(v as "All" | "Unread" | "Read");
                  setPage(1);
                }
              }}
            >
              <SelectTrigger className="w-40">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="All">All States</SelectItem>
                <SelectItem value="Unread">Unread Only</SelectItem>
                <SelectItem value="Read">Read Only</SelectItem>
              </SelectContent>
            </Select>
          </FilterToolbar>

          {loading ? (
            <LoadingSkeleton rows={5} />
          ) : errorMessage ? (
            <EmptyState
              title="Unable to load notifications"
              description={errorMessage}
              action={
                <Button size="sm" variant="outline" onClick={loadNotifications}>
                  Retry
                </Button>
              }
            />
          ) : visibleItems.length === 0 ? (
            <EmptyState
              title="No notifications found"
              description="Your inbox has no notifications matching the active filters."
            />
          ) : (
            <div className="space-y-2.5">
              {visibleItems.map((item) => {
                const targetHref =
                  sanitizeNotificationActionUrl(item.actionUrl) ??
                  (item.projectId ? `/projects/${item.projectId}` : "#");
                return (
                  <Card
                    key={item.id}
                    className={cn(!item.isRead && "border-primary/40 bg-primary/[0.02]")}
                  >
                    <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <BellIcon className="size-3.5 text-primary" />
                          <Badge variant="outline" className="text-[10px]">
                            {formatNotificationEventLabel(item.eventType)}
                          </Badge>
                          {!item.isRead ? (
                            <Badge className="h-4 px-1.5 text-[10px]">Unread</Badge>
                          ) : null}
                          {renderEmailBadge(item.emailStatus)}
                        </div>
                        <Link
                          href={targetHref}
                          onClick={() => {
                            if (!item.isRead) void handleMarkRead(item.id);
                          }}
                          className="block text-sm font-semibold hover:text-primary"
                        >
                          {item.title}
                        </Link>
                        <p className="text-xs text-muted-foreground">{item.message}</p>
                        <p className="text-[11px] text-muted-foreground">
                          {formatDateTime(item.createdAt)}
                        </p>
                      </div>
                      {!item.isRead ? (
                        <Button
                          size="xs"
                          variant="outline"
                          onClick={() => void handleMarkRead(item.id)}
                        >
                          Mark Read
                        </Button>
                      ) : (
                        <Badge variant="secondary" className="w-fit text-[10px]">
                          Read
                        </Badge>
                      )}
                    </CardContent>
                  </Card>
                );
              })}

              {pagination.totalPages > 1 ? (
                <div className="flex items-center justify-between pt-2 text-xs text-muted-foreground">
                  <span>
                    Page {pagination.page} of {pagination.totalPages} ({pagination.total} notifications)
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
            </div>
          )}
        </TabsContent>

        {canManageSystem ? (
          <TabsContent value="deliveries" className="space-y-4">
            <Card>
              <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <CardTitle className="text-base">Email Outbox &amp; Retry Queue</CardTitle>
                  <CardDescription>
                    Delivery status tracking (`PENDING`, `SENT`, `SKIPPED`, `FAILED`) with bounded
                    retries and deadline reminder scanning.
                  </CardDescription>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={processingQueue}
                    onClick={() => void handleAdminDeliveryAction({ scanDeadlines: true })}
                  >
                    <ClockIcon className="mr-1.5 size-3.5" />
                    Scan 48h Deadlines
                  </Button>
                  <Button
                    size="sm"
                    disabled={processingQueue}
                    onClick={() => void handleAdminDeliveryAction({ processPending: true })}
                  >
                    <RotateCwIcon className="mr-1.5 size-3.5" />
                    Process Pending Queue
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                {smtpConfigured === false ? (
                  <div className="rounded-md border border-amber-300 bg-amber-50/70 px-3 py-2 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                    SMTP transport is not configured in <code>.env</code> (<code>SMTP_HOST</code> /{" "}
                    <code>SMTP_FROM</code> unset). Outbound emails safely record as{" "}
                    <strong>SKIPPED</strong> until SMTP credentials are provisioned.
                  </div>
                ) : null}
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <div className="rounded-md border p-2.5 text-xs">
                    <div className="text-muted-foreground">Pending</div>
                    <div className="text-lg font-semibold tabular-nums">{deliveryCounts.PENDING}</div>
                  </div>
                  <div className="rounded-md border p-2.5 text-xs">
                    <div className="text-muted-foreground">Sent</div>
                    <div className="text-lg font-semibold tabular-nums text-emerald-700">
                      {deliveryCounts.SENT}
                    </div>
                  </div>
                  <div className="rounded-md border p-2.5 text-xs">
                    <div className="text-muted-foreground">Skipped</div>
                    <div className="text-lg font-semibold tabular-nums">{deliveryCounts.SKIPPED}</div>
                  </div>
                  <div className="rounded-md border p-2.5 text-xs">
                    <div className="text-muted-foreground">Failed</div>
                    <div className="text-lg font-semibold tabular-nums text-destructive">
                      {deliveryCounts.FAILED}
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <Select value={deliveryStatusFilter} onValueChange={(v) => v && setDeliveryStatusFilter(v)}>
                    <SelectTrigger className="w-44">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="ALL">All Statuses</SelectItem>
                      <SelectItem value="PENDING">Pending</SelectItem>
                      <SelectItem value="SENT">Sent</SelectItem>
                      <SelectItem value="SKIPPED">Skipped</SelectItem>
                      <SelectItem value="FAILED">Failed</SelectItem>
                    </SelectContent>
                  </Select>
                  <Button size="sm" variant="outline" onClick={() => void loadDeliveries()}>
                    Refresh Queue
                  </Button>
                </div>

                {deliveriesLoading ? (
                  <LoadingSkeleton rows={4} />
                ) : deliveries.length === 0 ? (
                  <EmptyState
                    title="No email deliveries recorded"
                    description="Email outbox records appear here when notifications trigger email delivery."
                  />
                ) : (
                  <div className="space-y-2">
                    {deliveries.map((d) => (
                      <div
                        key={d.id}
                        className="flex flex-col justify-between gap-2 rounded-md border p-3 text-xs sm:flex-row sm:items-center"
                      >
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge variant="outline" className="text-[10px]">
                              {d.deliveryStatus}
                            </Badge>
                            <span className="font-medium">{d.subject ?? d.title}</span>
                          </div>
                          <div className="text-muted-foreground">
                            Recipient: {d.recipientName} ({d.recipientEmail ?? "n/a"}) · Attempts:{" "}
                            {d.attemptCount}/{d.maxAttempts}
                          </div>
                          {d.failureReason ? (
                            <div className="text-destructive">{d.failureReason}</div>
                          ) : null}
                          <div className="text-[11px] text-muted-foreground">
                            Updated {formatDateTime(d.updatedAt)}
                            {d.sentAt ? ` · Sent ${formatDateTime(d.sentAt)}` : ""}
                          </div>
                        </div>
                        {d.deliveryStatus !== "SENT" ? (
                          <Button
                            size="xs"
                            variant="outline"
                            disabled={processingQueue}
                            onClick={() => void handleAdminDeliveryAction({ deliveryId: d.id })}
                          >
                            Retry
                          </Button>
                        ) : null}
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>
        ) : null}
      </Tabs>

      {/* Notification Preferences Dialog */}
      <Dialog open={prefsOpen} onOpenChange={setPrefsOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Notification Preferences</DialogTitle>
            <DialogDescription>
              Control optional alerts and email delivery channels. Mandatory security and workflow
              accountability notices remain enabled in-app.
            </DialogDescription>
          </DialogHeader>
          {prefsLoading ? (
            <LoadingSkeleton rows={3} />
          ) : (
            <form onSubmit={handleSavePreferences} className="space-y-3 text-sm">
              <label className="flex cursor-pointer items-start gap-2.5 rounded-md border p-2.5">
                <Checkbox
                  checked={prefs.inAppEnabled}
                  onCheckedChange={(v) => setPrefs((p) => ({ ...p, inAppEnabled: Boolean(v) }))}
                />
                <div className="space-y-0.5 text-xs">
                  <div className="font-medium">Optional In-App Updates</div>
                  <div className="text-muted-foreground">
                    Comments, proposal updates, and informational alerts inside the PMS inbox.
                  </div>
                </div>
              </label>

              <label className="flex cursor-pointer items-start gap-2.5 rounded-md border p-2.5">
                <Checkbox
                  checked={prefs.emailEnabled}
                  onCheckedChange={(v) => setPrefs((p) => ({ ...p, emailEnabled: Boolean(v) }))}
                />
                <div className="space-y-0.5 text-xs">
                  <div className="font-medium">Transactional Email Notifications</div>
                  <div className="text-muted-foreground">
                    Dispatch sanitized alert emails when SMTP is configured.
                  </div>
                </div>
              </label>

              <label className="flex cursor-pointer items-start gap-2.5 rounded-md border p-2.5">
                <Checkbox
                  checked={prefs.assignmentsEnabled}
                  onCheckedChange={(v) =>
                    setPrefs((p) => ({ ...p, assignmentsEnabled: Boolean(v) }))
                  }
                />
                <div className="space-y-0.5 text-xs">
                  <div className="font-medium">Project &amp; Query Assignments</div>
                  <div className="text-muted-foreground">
                    Email alerts for new query assignments, project launches, and team role updates.
                  </div>
                </div>
              </label>

              <label className="flex cursor-pointer items-start gap-2.5 rounded-md border p-2.5">
                <Checkbox
                  checked={prefs.tasksDeliverablesEnabled}
                  onCheckedChange={(v) =>
                    setPrefs((p) => ({ ...p, tasksDeliverablesEnabled: Boolean(v) }))
                  }
                />
                <div className="space-y-0.5 text-xs">
                  <div className="font-medium">Tasks, Deliverables &amp; Scope Updates</div>
                  <div className="text-muted-foreground">
                    Task review/revision alerts, deliverable submissions, and scope changes.
                  </div>
                </div>
              </label>

              <label className="flex cursor-pointer items-start gap-2.5 rounded-md border p-2.5">
                <Checkbox
                  checked={prefs.handoversEnabled}
                  onCheckedChange={(v) =>
                    setPrefs((p) => ({ ...p, handoversEnabled: Boolean(v) }))
                  }
                />
                <div className="space-y-0.5 text-xs">
                  <div className="font-medium">Shift Handover Alerts</div>
                  <div className="text-muted-foreground">
                    Email alerts for incoming handovers, acknowledgements, and clarifications.
                  </div>
                </div>
              </label>

              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setPrefsOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={prefsSaving}>
                  {prefsSaving ? "Saving..." : "Save Preferences"}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </PageContainer>
  );
}
