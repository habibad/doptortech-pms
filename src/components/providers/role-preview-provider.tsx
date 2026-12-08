"use client";

import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import { ROLE_PREVIEW_CONFIG, type RoleCapability } from "@/config/navigation";
import {
  APP_NOTIFICATIONS,
  getMemberById,
  type AgencyMember,
  type AppNotification,
  type PreviewRole,
} from "@/data";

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
  const [role, setRole] = useState<PreviewRole>("ADMIN_CEO");
  const [notifications, setNotifications] = useState<AppNotification[]>(APP_NOTIFICATIONS);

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
  }, [role, notifications]);

  return <RolePreviewContext.Provider value={value}>{children}</RolePreviewContext.Provider>;
}

export function useRolePreview(): RolePreviewContextValue {
  const context = useContext(RolePreviewContext);
  if (!context) {
    throw new Error("useRolePreview must be used within a RolePreviewProvider.");
  }
  return context;
}
