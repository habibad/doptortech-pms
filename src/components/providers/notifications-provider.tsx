"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { toast } from "sonner";
import { useAuthSession } from "@/components/providers/auth-session-provider";
import {
  formatNotificationEventLabel,
  sanitizeNotificationActionUrl,
} from "@/modules/notifications";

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

interface NotificationsContextValue {
  notifications: LiveAppNotification[];
  unreadCount: number;
  applyNotificationsPayload: (items: RawNotificationItem[], unreadCount?: number) => void;
  refreshNotifications: () => Promise<void>;
  markNotificationRead: (id: string) => Promise<void>;
  markAllNotificationsRead: () => Promise<void>;
}

const POLL_INTERVAL_MS = 30_000;
const MIN_SUMMARY_GAP_MS = 10_000;
const SYNC_CHANNEL_NAME = "doptortech_notifications_sync";

const NotificationsContext = createContext<NotificationsContextValue | null>(null);

export function NotificationsProvider({ children }: { children: ReactNode }) {
  const authUser = useAuthSession();
  const authUserId = authUser?.userId ?? null;

  const [notifications, setNotifications] = useState<LiveAppNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);

  const latestNotificationIdRef = useRef<string | null>(null);
  const unreadCountRef = useRef(0);
  const initialLoadedRef = useRef(false);
  const summaryInFlightRef = useRef(false);
  const lastSummaryCheckRef = useRef(0);

  useEffect(() => {
    unreadCountRef.current = unreadCount;
  }, [unreadCount]);

  const applyNotificationsPayload = useCallback(
    (items: RawNotificationItem[], nextUnreadCount?: number) => {
      setNotifications(
        items.map((item) => ({
          id: item.id,
          projectId: item.projectId,
          eventType: item.eventType,
          category: formatNotificationEventLabel(item.eventType),
          title: item.title,
          message: item.message,
          timestamp: item.createdAt,
          href:
            sanitizeNotificationActionUrl(item.actionUrl) ??
            (item.projectId ? `/projects/${item.projectId}` : "/notifications"),
          isRead: item.isRead,
        })),
      );
      setUnreadCount(nextUnreadCount ?? items.filter((i) => !i.isRead).length);
    },
    [],
  );

  const fetchFeed = useCallback(
    async (announceNew: boolean) => {
      if (!authUserId) return;
      try {
        const res = await fetch("/api/notifications?pageSize=25", { cache: "no-store" });
        if (!res.ok) return;
        const json = (await res.json()) as {
          data?: { items?: RawNotificationItem[]; unreadCount?: number };
        };
        if (!json.data?.items) return;

        const incomingItems = json.data.items;
        const newest = incomingItems[0] ?? null;
        const prevLatestId = latestNotificationIdRef.current;

        applyNotificationsPayload(incomingItems, json.data.unreadCount);
        latestNotificationIdRef.current = newest?.id ?? null;

        if (
          announceNew &&
          initialLoadedRef.current &&
          newest &&
          !newest.isRead &&
          newest.id !== prevLatestId
        ) {
          toast.info(newest.title, {
            description: newest.message,
          });
        }
        initialLoadedRef.current = true;
      } catch {
        // Preserve UI stability on transient network issues
      }
    },
    [authUserId, applyNotificationsPayload],
  );

  const refreshNotifications = useCallback(async () => {
    await fetchFeed(false);
  }, [fetchFeed]);

  useEffect(() => {
    if (!authUserId) {
      latestNotificationIdRef.current = null;
      initialLoadedRef.current = false;
      return;
    }

    let cancelled = false;
    let channel: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== "undefined") {
      try {
        channel = new BroadcastChannel(SYNC_CHANNEL_NAME);
      } catch {
        channel = null;
      }
    }

    async function syncFeed(announceNew: boolean) {
      try {
        const res = await fetch("/api/notifications?pageSize=25", { cache: "no-store" });
        if (!res.ok || cancelled) return;
        const json = (await res.json()) as {
          data?: { items?: RawNotificationItem[]; unreadCount?: number };
        };
        if (cancelled || !json.data?.items) return;

        const incomingItems = json.data.items;
        const newest = incomingItems[0] ?? null;
        const prevLatestId = latestNotificationIdRef.current;

        applyNotificationsPayload(incomingItems, json.data.unreadCount);
        latestNotificationIdRef.current = newest?.id ?? null;

        if (
          announceNew &&
          initialLoadedRef.current &&
          newest &&
          !newest.isRead &&
          newest.id !== prevLatestId
        ) {
          toast.info(newest.title, {
            description: newest.message,
          });
        }
        initialLoadedRef.current = true;
      } catch {
        // Preserve UI stability on transient network issues
      }
    }

    async function checkSummaryAndSync(force = false) {
      if (typeof document !== "undefined" && document.visibilityState !== "visible") {
        return;
      }
      const now = Date.now();
      if (!force && (summaryInFlightRef.current || now - lastSummaryCheckRef.current < MIN_SUMMARY_GAP_MS)) {
        return;
      }
      summaryInFlightRef.current = true;
      lastSummaryCheckRef.current = now;
      try {
        const res = await fetch("/api/notifications/summary", { cache: "no-store" });
        if (!res.ok || cancelled) return;
        const json = (await res.json()) as {
          data?: { unreadCount: number; latestNotificationId: string | null };
        };
        if (cancelled || !json.data) return;

        const changed =
          json.data.unreadCount !== unreadCountRef.current ||
          json.data.latestNotificationId !== latestNotificationIdRef.current;
        if (changed) {
          await syncFeed(true);
        }
      } catch {
        // Ignore transient network errors
      } finally {
        summaryInFlightRef.current = false;
      }
    }

    void syncFeed(false);

    const intervalId = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void checkSummaryAndSync(false);
      }
    }, POLL_INTERVAL_MS);

    const onFocusOrVisible = () => {
      if (document.visibilityState === "visible") {
        void checkSummaryAndSync(false);
      }
    };

    const onNotificationsChanged = () => {
      lastSummaryCheckRef.current = Date.now();
      void syncFeed(false);
      channel?.postMessage({ type: "notifications-changed", userId: authUserId });
    };

    const onChannelMessage = (event: MessageEvent) => {
      const payload = event.data as { type?: string; userId?: string } | null;
      if (payload?.type === "notifications-changed" && payload.userId === authUserId) {
        lastSummaryCheckRef.current = Date.now();
        void syncFeed(false);
      }
    };

    window.addEventListener("focus", onFocusOrVisible);
    document.addEventListener("visibilitychange", onFocusOrVisible);
    window.addEventListener("doptortech:notifications-changed", onNotificationsChanged);
    channel?.addEventListener("message", onChannelMessage);

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
      window.removeEventListener("focus", onFocusOrVisible);
      document.removeEventListener("visibilitychange", onFocusOrVisible);
      window.removeEventListener("doptortech:notifications-changed", onNotificationsChanged);
      channel?.removeEventListener("message", onChannelMessage);
      channel?.close();
    };
  }, [authUserId, applyNotificationsPayload]);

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
      window.dispatchEvent(new CustomEvent("doptortech:notifications-changed"));
    } catch {
      // Next visibility-aware poll reconciles state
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
      window.dispatchEvent(new CustomEvent("doptortech:notifications-changed"));
    } catch {
      // Ignore transient network errors
    }
  }, []);

  const activeNotifications = useMemo(
    () => (authUserId ? notifications : []),
    [authUserId, notifications],
  );
  const activeUnreadCount = authUserId ? unreadCount : 0;

  const value = useMemo<NotificationsContextValue>(
    () => ({
      notifications: activeNotifications,
      unreadCount: activeUnreadCount,
      applyNotificationsPayload,
      refreshNotifications,
      markNotificationRead,
      markAllNotificationsRead,
    }),
    [
      activeNotifications,
      activeUnreadCount,
      applyNotificationsPayload,
      refreshNotifications,
      markNotificationRead,
      markAllNotificationsRead,
    ],
  );

  return <NotificationsContext.Provider value={value}>{children}</NotificationsContext.Provider>;
}

export function useNotifications(): NotificationsContextValue {
  const ctx = useContext(NotificationsContext);
  if (!ctx) {
    throw new Error("useNotifications must be used within a NotificationsProvider.");
  }
  return ctx;
}
