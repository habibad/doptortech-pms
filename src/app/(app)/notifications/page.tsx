"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { BellIcon, CheckCheckIcon } from "lucide-react";
import { PageContainer } from "@/components/layout/page-container";
import { useRolePreview } from "@/components/providers/role-preview-provider";
import { EmptyState } from "@/components/shared/empty-state";
import { FilterToolbar } from "@/components/shared/filter-toolbar";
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
import { getProjectById, type NotificationCategory } from "@/data";
import { cn, formatDateTime } from "@/lib/utils";

const CATEGORIES: ("All" | NotificationCategory)[] = [
  "All",
  "Project Assignment",
  "Developer Assignment",
  "Task Assignment",
  "Task Deadline",
  "Client Update",
  "New Requirement",
  "Handover",
  "Deliverable Review",
  "Project Status",
  "Cancellation Approval",
];

export default function NotificationsPage() {
  const { notifications, unreadCount, toggleNotificationRead, markAllNotificationsRead } =
    useRolePreview();
  const [categoryFilter, setCategoryFilter] = useState<"All" | NotificationCategory>("All");
  const [readFilter, setReadFilter] = useState<"All" | "Unread" | "Read">("All");

  const filtered = useMemo(() => {
    return notifications.filter((item) => {
      if (categoryFilter !== "All" && item.category !== categoryFilter) return false;
      if (readFilter === "Unread" && item.isRead) return false;
      if (readFilter === "Read" && !item.isRead) return false;
      return true;
    });
  }, [notifications, categoryFilter, readFilter]);

  return (
    <PageContainer>
      <PageHeader
        title="Notifications Center"
        description="Operational alerts across assignments, deadlines, shift handovers, deliverable reviews, and approvals."
        badge={<Badge variant="secondary">{unreadCount} unread</Badge>}
        actions={
          <Button size="sm" variant="outline" onClick={markAllNotificationsRead}>
            <CheckCheckIcon className="mr-1.5 size-4" />
            Mark All Read
          </Button>
        }
      />

      <FilterToolbar>
        <Select
          value={categoryFilter}
          onValueChange={(v) => v && setCategoryFilter(v as "All" | NotificationCategory)}
        >
          <SelectTrigger className="w-56">
            <SelectValue placeholder="Category" />
          </SelectTrigger>
          <SelectContent>
            {CATEGORIES.map((cat) => (
              <SelectItem key={cat} value={cat}>
                {cat === "All" ? "All Categories" : cat}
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

      {filtered.length === 0 ? (
        <EmptyState title="No notifications match filters" />
      ) : (
        <div className="space-y-2.5">
          {filtered.map((item) => {
            const project = item.projectId ? getProjectById(item.projectId) : undefined;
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
                        {item.category}
                      </Badge>
                      {!item.isRead ? (
                        <Badge className="h-4 px-1.5 text-[10px]">Unread</Badge>
                      ) : null}
                      {project ? (
                        <Link
                          href={`/projects/${project.id}`}
                          className="font-mono text-xs font-semibold text-primary hover:underline"
                        >
                          {project.projectCode}
                        </Link>
                      ) : null}
                    </div>
                    <Link href={item.href} className="block text-sm font-semibold hover:text-primary">
                      {item.title}
                    </Link>
                    <p className="text-xs text-muted-foreground">{item.message}</p>
                    <p className="text-[11px] text-muted-foreground">
                      {formatDateTime(item.timestamp)}
                    </p>
                  </div>
                  <Button
                    size="xs"
                    variant="outline"
                    onClick={() => toggleNotificationRead(item.id)}
                  >
                    {item.isRead ? "Mark Unread" : "Mark Read"}
                  </Button>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </PageContainer>
  );
}
