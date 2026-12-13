"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { BellIcon, CheckCheckIcon, RefreshCwIcon } from "lucide-react";
import { toast } from "sonner";
import { PageContainer } from "@/components/layout/page-container";
import { useRolePreview } from "@/components/providers/role-preview-provider";
import { EmptyState } from "@/components/shared/empty-state";
import { FilterToolbar } from "@/components/shared/filter-toolbar";
import { LoadingSkeleton } from "@/components/shared/loading-skeleton";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { NotificationItemDto } from "@/modules/notifications/services/notification.service";
import { cn, formatDateTime } from "@/lib/utils";

function formatCategory(eventType: string): string {
  return eventType
    .toLowerCase()
    .split("_")
    .filter(Boolean)
    .map((w) => w[0]!.toUpperCase() + w.slice(1))
    .join(" ");
}

export default function NotificationsPage() {
  const { refreshNotifications } = useRolePreview();
  const [items, setItems] = useState<NotificationItemDto[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [categoryFilter, setCategoryFilter] = useState("All");
  const [readFilter, setReadFilter] = useState<"All" | "Unread" | "Read">("All");

  const loadNotifications = useCallback(() => {
    setLoading(true);
    setReloadNonce((n) => n + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function fetchNotifications() {
      try {
        const response = await fetch("/api/notifications?pageSize=50", { cache: "no-store" });
        const json = (await response.json()) as {
          data?: { items: NotificationItemDto[]; unreadCount: number };
          error?: { message?: string };
        };
        if (cancelled) return;
        if (!response.ok || !json.data) {
          toast.error(json.error?.message ?? "Failed to load notifications.");
          return;
        }
        setItems(json.data.items);
        setUnreadCount(json.data.unreadCount);
      } catch {
        if (!cancelled) toast.error("Unable to reach notifications endpoint.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void fetchNotifications();
    return () => {
      cancelled = true;
    };
  }, [reloadNonce]);

  const categories = useMemo(() => {
    const distinct = new Set<string>();
    for (const item of items) {
      distinct.add(item.eventType);
    }
    return ["All", ...Array.from(distinct)];
  }, [items]);

  const filtered = useMemo(() => {
    return items.filter((item) => {
      if (categoryFilter !== "All" && item.eventType !== categoryFilter) return false;
      if (readFilter === "Unread" && item.isRead) return false;
      if (readFilter === "Read" && !item.isRead) return false;
      return true;
    });
  }, [items, categoryFilter, readFilter]);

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
      await loadNotifications();
      await refreshNotifications();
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
      await loadNotifications();
      await refreshNotifications();
      toast.success("All unread notifications marked read.");
    } catch {
      toast.error("Unable to mark all notifications read.");
    }
  };

  return (
    <PageContainer>
      <PageHeader
        title="Notifications Center"
        description="Operational alerts across project launches, assignments, deliverables, client approvals, and task updates."
        badge={<Badge variant="secondary">{unreadCount} unread</Badge>}
        actions={
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => void loadNotifications()}
              disabled={loading}
            >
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

      <FilterToolbar>
        <Select value={categoryFilter} onValueChange={(v) => v && setCategoryFilter(v)}>
          <SelectTrigger className="w-56">
            <SelectValue placeholder="Category">
              {categoryFilter === "All" ? "All Categories" : formatCategory(categoryFilter)}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            {categories.map((cat) => (
              <SelectItem key={cat} value={cat}>
                {cat === "All" ? "All Categories" : formatCategory(cat)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select
          value={readFilter}
          onValueChange={(v) => v && setReadFilter(v as "All" | "Unread" | "Read")}
        >
          <SelectTrigger className="w-36">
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
      ) : filtered.length === 0 ? (
        <EmptyState
          title="No notifications found"
          description="Your inbox has no notifications matching the active filters."
        />
      ) : (
        <div className="space-y-2.5">
          {filtered.map((item) => (
            <Card
              key={item.id}
              className={cn(!item.isRead && "border-primary/40 bg-primary/[0.02]")}
            >
              <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <BellIcon className="size-3.5 text-primary" />
                    <Badge variant="outline" className="text-[10px]">
                      {formatCategory(item.eventType)}
                    </Badge>
                    {!item.isRead ? (
                      <Badge className="h-4 px-1.5 text-[10px]">Unread</Badge>
                    ) : null}
                  </div>
                  <Link
                    href={item.actionUrl ?? (item.projectId ? `/projects/${item.projectId}` : "#")}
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
                  <Button size="xs" variant="outline" onClick={() => void handleMarkRead(item.id)}>
                    Mark Read
                  </Button>
                ) : (
                  <Badge variant="secondary" className="w-fit text-[10px]">
                    Read
                  </Badge>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </PageContainer>
  );
}
