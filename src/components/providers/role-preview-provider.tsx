"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { ROLE_PREVIEW_CONFIG, type RoleCapability } from "@/config/navigation";
import { getMemberById, type AgencyMember, type PreviewRole } from "@/data";

export interface LiveAppNotification {
  id: string;
  projectId: string | null;
  category: string;
  eventType: string;
  title: string;
  message: string;
  timestamp: string;
  href: string;
  isRead: boolean;
}

const EVENT_TYPE_LABELS: Record<string, string> = {
  PROJECT_LAUNCHED: "Project Launch",
  PROJECT_ASSIGNMENT: "Project Assignment",
  DEVELOPER_ASSIGNED: "Developer Assignment",
  SALES_MEMBER_ASSIGNED: "Sales Assignment",
  SALES_BRIEF_CREATED: "Sales Brief",
  SALES_BRIEF_VERIFIED: "Sales Brief Verified",
  TASK_ASSIGNED: "Task Assignment",
  TASK_STATUS_CHANGED: "Task Update",
  DELIVERABLE_SUBMITTED: "Deliverable Review",
  DELIVERABLE_REVIEWED: "Deliverable Review",
  DEVELOPER_UPDATE_POSTED: "Developer Update",
  SALES_UPDATE_POSTED: "Client Update",
  SCOPE_CHANGE_REQUESTED: "Scope Change",
  SCOPE_CHANGE_REVIEWED: "Scope Change",
  CLIENT_APPROVAL_RECORDED: "Client Approval",
  FINAL_DELIVERY_CONFIRMED: "Project Status",
  QUERY_ASSIGNED: "Query Assignment",
};

function formatEventCategory(eventType: string): string {
  if (eventType in EVENT_TYPE_LABELS) {
    return EVENT_TYPE_LABELS[eventType]!;
  }
  return eventType
    .toLowerCase()
    .split("_")
    .filter(Boolean)
    .map((word) => word[0]!.toUpperCase() + word.slice(1))
    .join(" ");
}

const ROLE_STORAGE_KEY = "doptortech_pms_preview_role";
const roleListeners = new Set<() => void>();

function subscribeRole(listener: () => void): () => void {
  roleListeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key === ROLE_STORAGE_KEY) {
      listener();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    roleListeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

function getRoleSnapshot(): PreviewRole | null {
  try {
    const saved = window.localStorage.getItem(ROLE_STORAGE_KEY) as PreviewRole | null;
    if (saved && saved in ROLE_PREVIEW_CONFIG) {
      return saved;
    }
  } catch {
    // Ignore storage errors
  }
  return null;
}

function getRoleServerSnapshot(): PreviewRole | null {
  return null;
}

export interface RawNotificationItem {
  id: string;
  projectId: string | null;
  eventType: string;
  title: string;
  message: string;
  actionUrl: string | null;
  isRead: boolean;
  createdAt: string;
}

interface RolePreviewContextValue {
  role: PreviewRole;
  isPreviewActive: boolean;
  setRole: (role: PreviewRole) => void;
  resetRole: () => void;
  capabilities: RoleCapability;
  currentMember: AgencyMember;
  notifications: LiveAppNotification[];
  unreadCount: number;
  applyNotificationsPayload: (items: RawNotificationItem[], unreadCount?: number) => void;
  refreshNotifications: () => Promise<void>;
  markNotificationRead: (id: string) => Promise<void>;
  markAllNotificationsRead: () => Promise<void>;
}

const RolePreviewContext = createContext<RolePreviewContextValue | null>(null);

export function RolePreviewProvider({ children }: { children: ReactNode }) {
  const storedRole = useSyncExternalStore(subscribeRole, getRoleSnapshot, getRoleServerSnapshot);
  const role: PreviewRole = storedRole ?? "ADMIN_CEO";
  const isPreviewActive = storedRole !== null;
  const [notifications, setNotifications] = useState<LiveAppNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);

  const applyNotificationsPayload = useCallback(
    (items: RawNotificationItem[], nextUnreadCount?: number) => {
      setNotifications(
        items.map((item) => ({
          id: item.id,
          projectId: item.projectId,
          eventType: item.eventType,
          category: formatEventCategory(item.eventType),
          title: item.title,
          message: item.message,
          timestamp: item.createdAt,
          href: item.actionUrl ?? (item.projectId ? `/projects/${item.projectId}` : "/notifications"),
          isRead: item.isRead,
        })),
      );
      setUnreadCount(nextUnreadCount ?? items.filter((i) => !i.isRead).length);
    },
    [],
  );

  const refreshNotifications = useCallback(async () => {
    try {
      const response = await fetch("/api/notifications?pageSize=25", {
        cache: "no-store",
      });
      if (!response.ok) return;
      const json = (await response.json()) as {
        data?: {
          items?: RawNotificationItem[];
          unreadCount?: number;
        };
      };
      applyNotificationsPayload(json.data?.items ?? [], json.data?.unreadCount);
    } catch {
      // Preserve UI stability on transient network issues
    }
  }, [applyNotificationsPayload]);

  const setRole = useCallback((nextRole: PreviewRole) => {
    try {
      window.localStorage.setItem(ROLE_STORAGE_KEY, nextRole);
    } catch {
      // Ignore storage errors
    }
    for (const listener of roleListeners) {
      listener();
    }
  }, []);

  const resetRole = useCallback(() => {
    try {
      window.localStorage.removeItem(ROLE_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
    for (const listener of roleListeners) {
      listener();
    }
  }, []);

  const markNotificationRead = useCallback(async (id: string) => {
    setNotifications((prev) => {
      const wasUnread = prev.some((item) => item.id === id && !item.isRead);
      if (wasUnread) {
        setUnreadCount((count) => Math.max(0, count - 1));
      }
      return prev.map((item) => (item.id === id ? { ...item, isRead: true } : item));
    });
    try {
      await fetch("/api/notifications/read", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ notificationIds: [id] }),
      });
    } catch {
      // Ignore transient error; next poll reconciles state
    }
  }, []);

  const markAllNotificationsRead = useCallback(async () => {
    setNotifications((prev) => prev.map((item) => ({ ...item, isRead: true })));
    setUnreadCount(0);
    try {
      await fetch("/api/notifications/read", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
    } catch {
      // Ignore transient error
    }
  }, []);

  const value = useMemo<RolePreviewContextValue>(() => {
    const capabilities = ROLE_PREVIEW_CONFIG[role];
    const currentMember = getMemberById(capabilities.demoMemberId)!;

    return {
      role,
      isPreviewActive,
      setRole,
      resetRole,
      capabilities,
      currentMember,
      notifications,
      unreadCount,
      applyNotificationsPayload,
      refreshNotifications,
      markNotificationRead,
      markAllNotificationsRead,
    };
  }, [
    role,
    isPreviewActive,
    setRole,
    resetRole,
    notifications,
    unreadCount,
    applyNotificationsPayload,
    refreshNotifications,
    markNotificationRead,
    markAllNotificationsRead,
  ]);

  return <RolePreviewContext.Provider value={value}>{children}</RolePreviewContext.Provider>;
}

export function useRolePreview(): RolePreviewContextValue {
  const context = useContext(RolePreviewContext);
  if (!context) {
    throw new Error("useRolePreview must be used within a RolePreviewProvider.");
  }
  return context;
}
