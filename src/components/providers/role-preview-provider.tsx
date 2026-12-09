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
import {
  APP_NOTIFICATIONS,
  getMemberById,
  type AgencyMember,
  type AppNotification,
  type PreviewRole,
} from "@/data";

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

function getRoleSnapshot(): PreviewRole {
  try {
    const saved = window.localStorage.getItem(ROLE_STORAGE_KEY) as PreviewRole | null;
    if (saved && saved in ROLE_PREVIEW_CONFIG) {
      return saved;
    }
  } catch {
    // Ignore storage errors
  }
  return "ADMIN_CEO";
}

function getRoleServerSnapshot(): PreviewRole {
  return "ADMIN_CEO";
}

interface RolePreviewContextValue {
  role: PreviewRole;
  setRole: (role: PreviewRole) => void;
  capabilities: RoleCapability;
  currentMember: AgencyMember;
  notifications: AppNotification[];
  unreadCount: number;
  markNotificationRead: (id: string) => void;
  toggleNotificationRead: (id: string) => void;
  markAllNotificationsRead: () => void;
}

const RolePreviewContext = createContext<RolePreviewContextValue | null>(null);

export function RolePreviewProvider({ children }: { children: ReactNode }) {
  const role = useSyncExternalStore(subscribeRole, getRoleSnapshot, getRoleServerSnapshot);
  const [notifications, setNotifications] = useState<AppNotification[]>(APP_NOTIFICATIONS);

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

  const value = useMemo<RolePreviewContextValue>(() => {
    const capabilities = ROLE_PREVIEW_CONFIG[role];
    const currentMember = getMemberById(capabilities.demoMemberId)!;
    const unreadCount = notifications.filter((item) => !item.isRead).length;

    return {
      role,
      setRole,
      capabilities,
      currentMember,
      notifications,
      unreadCount,
      markNotificationRead: (id: string) =>
        setNotifications((prev) =>
          prev.map((item) => (item.id === id ? { ...item, isRead: true } : item)),
        ),
      toggleNotificationRead: (id: string) =>
        setNotifications((prev) =>
          prev.map((item) => (item.id === id ? { ...item, isRead: !item.isRead } : item)),
        ),
      markAllNotificationsRead: () =>
        setNotifications((prev) => prev.map((item) => ({ ...item, isRead: true }))),
    };
  }, [role, setRole, notifications]);

  return <RolePreviewContext.Provider value={value}>{children}</RolePreviewContext.Provider>;
}

export function useRolePreview(): RolePreviewContextValue {
  const context = useContext(RolePreviewContext);
  if (!context) {
    throw new Error("useRolePreview must be used within a RolePreviewProvider.");
  }
  return context;
}
