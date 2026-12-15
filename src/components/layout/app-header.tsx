"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { useEffect, useRef, useState } from "react";
import {
  BellIcon,
  CheckCheckIcon,
  EyeIcon,
  KeyRoundIcon,
  LogOutIcon,
  MenuIcon,
  MoonIcon,
  PanelLeftCloseIcon,
  PanelLeftOpenIcon,
  SearchIcon,
  ShieldCheckIcon,
  SunIcon,
} from "lucide-react";
import { toast } from "sonner";
import { Breadcrumbs } from "@/components/layout/breadcrumb";
import { useAuthSession } from "@/components/providers/auth-session-provider";
import { useRolePreview } from "@/components/providers/role-preview-provider";
import { UserAvatar } from "@/components/shared/user-avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ROLE_PREVIEW_CONFIG } from "@/config/navigation";
import type { PreviewRole } from "@/data";
import { formatDateTime } from "@/lib/utils";

interface AppHeaderProps {
  sidebarCollapsed: boolean;
  onToggleCollapse: () => void;
  onOpenMobileMenu: () => void;
}

export function AppHeader({
  sidebarCollapsed,
  onToggleCollapse,
  onOpenMobileMenu,
}: AppHeaderProps) {
  const router = useRouter();
  const { theme, setTheme } = useTheme();
  const authUser = useAuthSession();
  const {
    role,
    isPreviewActive,
    setRole,
    resetRole,
    capabilities,
    currentMember,
    notifications,
    unreadCount,
    applyNotificationsPayload,
    markNotificationRead,
    markAllNotificationsRead,
  } = useRolePreview();
  const activePreviewRole = isPreviewActive ? role : (authUser?.roles[0] ?? role);
  const activeRoleCapabilities = ROLE_PREVIEW_CONFIG[activePreviewRole] ?? capabilities;

  const authUserId = authUser?.userId ?? null;
  const latestNotificationIdRef = useRef<string | null>(null);
  const unreadCountRef = useRef(0);
  const initialLoadedRef = useRef(false);
  const summaryInFlightRef = useRef(false);
  const lastSummaryCheckRef = useRef(0);

  useEffect(() => {
    unreadCountRef.current = unreadCount;
  }, [unreadCount]);

  useEffect(() => {
    if (!authUserId) return;
    let cancelled = false;

    async function fetchFeed(announceNew: boolean) {
      try {
        const res = await fetch("/api/notifications?pageSize=25", { cache: "no-store" });
        if (!res.ok || cancelled) return;
        const json = (await res.json()) as {
          data?: { items?: Parameters<typeof applyNotificationsPayload>[0]; unreadCount?: number };
        };
        if (cancelled || !json.data?.items) return;

        const incomingItems = json.data.items;
        const newest = incomingItems[0] ?? null;
        const prevLatestId = latestNotificationIdRef.current;

        applyNotificationsPayload(incomingItems, json.data.unreadCount);
        latestNotificationIdRef.current = newest?.id ?? null;

        if (announceNew && initialLoadedRef.current && newest && !newest.isRead && newest.id !== prevLatestId) {
          toast.info(newest.title, {
            description: newest.message,
          });
        }
        initialLoadedRef.current = true;
      } catch {
        // Ignore transient network errors
      }
    }

    async function checkSummaryAndSync(force = false) {
      if (typeof document !== "undefined" && document.visibilityState !== "visible") {
        return;
      }
      const now = Date.now();
      if (!force && (summaryInFlightRef.current || now - lastSummaryCheckRef.current < 10_000)) {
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
          await fetchFeed(true);
        }
      } catch {
        // Ignore transient errors
      } finally {
        summaryInFlightRef.current = false;
      }
    }

    void fetchFeed(false);

    const intervalId = window.setInterval(() => {
      void checkSummaryAndSync(false);
    }, 30_000);

    const onFocusOrVisible = () => {
      if (document.visibilityState === "visible") {
        void checkSummaryAndSync(false);
      }
    };
    const onNotificationsChanged = () => {
      lastSummaryCheckRef.current = Date.now();
      void fetchFeed(false);
    };

    window.addEventListener("focus", onFocusOrVisible);
    document.addEventListener("visibilitychange", onFocusOrVisible);
    window.addEventListener("doptortech:notifications-changed", onNotificationsChanged);

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
      window.removeEventListener("focus", onFocusOrVisible);
      document.removeEventListener("visibilitychange", onFocusOrVisible);
      window.removeEventListener("doptortech:notifications-changed", onNotificationsChanged);
    };
  }, [authUserId, applyNotificationsPayload]);
  const [quickSearch, setQuickSearch] = useState("");
  const [signingOut, setSigningOut] = useState(false);
  const [changePasswordOpen, setChangePasswordOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [changingPassword, setChangingPassword] = useState(false);

  const displayName = authUser?.name ?? currentMember.name;
  const displayEmail = authUser?.email ?? currentMember.email;
  const displaySubtitle =
    authUser?.designation ?? authUser?.roles[0] ?? currentMember.designation;

  const handleSignOut = async () => {
    if (signingOut) return;
    setSigningOut(true);
    try {
      const response = await fetch("/api/auth/logout", {
        method: "POST",
      });
      if (!response.ok) {
        toast.error("Unable to sign out cleanly. Please try again.");
        return;
      }
      toast.success("Signed out.");
      resetRole();
      window.location.assign("/login");
    } catch {
      toast.error("Unable to sign out right now.");
    } finally {
      setSigningOut(false);
    }
  };

  const handleChangePassword = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setPasswordError(null);

    if (newPassword !== confirmPassword) {
      setPasswordError("New password and confirmation do not match.");
      return;
    }

    setChangingPassword(true);
    try {
      const response = await fetch("/api/auth/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword, newPassword }),
      });

      const payload = (await response.json()) as {
        success: boolean;
        error?: { message?: string; details?: Array<{ message: string }> };
      };

      if (!response.ok || !payload.success) {
        const detailMessage = payload.error?.details?.[0]?.message;
        setPasswordError(detailMessage ?? payload.error?.message ?? "Failed to update password.");
        return;
      }

      setChangePasswordOpen(false);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      toast.success("Password updated. Please sign in again.");
      window.location.assign("/login");
    } catch {
      setPasswordError("Unable to change password right now.");
    } finally {
      setChangingPassword(false);
    }
  };

  const handleQuickSearchSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const query = quickSearch.trim();
    if (!query) return;
    router.push(`/projects?q=${encodeURIComponent(query)}`);
  };

  return (
    <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center justify-between gap-3 border-b bg-card/95 px-3 backdrop-blur sm:px-5">
      {/* Left: Sidebar triggers & Breadcrumb */}
      <div className="flex min-w-0 items-center gap-2.5">
        <Button
          variant="ghost"
          size="icon-sm"
          className="lg:hidden"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation drawer"
        >
          <MenuIcon className="size-4" />
        </Button>

        <Button
          variant="ghost"
          size="icon-sm"
          className="hidden lg:inline-flex"
          onClick={onToggleCollapse}
          aria-label={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
        >
          {sidebarCollapsed ? (
            <PanelLeftOpenIcon className="size-4" />
          ) : (
            <PanelLeftCloseIcon className="size-4" />
          )}
        </Button>

        <Breadcrumbs />
      </div>

      {/* Right: Quick Search, Role Preview Switcher, Notifications, Theme, User */}
      <div className="flex items-center gap-2">
        <form onSubmit={handleQuickSearchSubmit} className="relative hidden xl:block">
          <SearchIcon className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="search"
            value={quickSearch}
            onChange={(e) => setQuickSearch(e.target.value)}
            placeholder="Jump to project..."
            className="h-8 w-48 pl-8 text-xs"
            aria-label="Quick project search"
          />
        </form>

        {/* Frontend-only Role Preview Switcher */}
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button variant="outline" size="sm" className="gap-1.5 text-xs">
                <EyeIcon className="size-3.5 text-primary" />
                <span className="hidden sm:inline">Role:</span>
                <span className="font-semibold">{activeRoleCapabilities.shortLabel}</span>
              </Button>
            }
          />
          <DropdownMenuContent align="end" className="w-72">
            <DropdownMenuGroup>
              <DropdownMenuLabel className="space-y-0.5">
                <div className="text-xs font-semibold">Role Preview Switcher</div>
                <div className="text-[11px] font-normal text-muted-foreground">
                  Visual preview only — server permissions strictly enforce actual access.
                </div>
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              {(Object.keys(ROLE_PREVIEW_CONFIG) as PreviewRole[]).map((key) => {
                const cfg = ROLE_PREVIEW_CONFIG[key];
                const isSelected = key === activePreviewRole;
                return (
                  <DropdownMenuItem
                    key={key}
                    onClick={() => setRole(key)}
                    className="flex flex-col items-start gap-0.5 py-2"
                  >
                    <div className="flex w-full items-center justify-between">
                      <span className="text-xs font-medium">{cfg.label}</span>
                      {isSelected ? (
                        <Badge variant="default" className="h-4 px-1.5 text-[10px]">
                          Active
                        </Badge>
                      ) : null}
                    </div>
                    <span className="line-clamp-2 text-[11px] text-muted-foreground">
                      {cfg.summary}
                    </span>
                  </DropdownMenuItem>
                );
              })}
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>

        {/* Notifications Dropdown */}
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                variant="ghost"
                size="icon-sm"
                className="relative"
                aria-label="Notifications"
              >
                <BellIcon className="size-4" />
                {unreadCount > 0 ? (
                  <span className="absolute -right-0.5 -top-0.5 flex min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-semibold text-white">
                    {unreadCount > 99 ? "99+" : unreadCount}
                  </span>
                ) : null}
              </Button>
            }
          />
          <DropdownMenuContent align="end" className="w-80">
            <div className="flex items-center justify-between px-2.5 py-2">
              <span className="text-xs font-semibold">Notifications ({unreadCount} unread)</span>
              <Button
                variant="ghost"
                size="xs"
                className="h-6 gap-1 text-[11px]"
                disabled={unreadCount === 0}
                onClick={markAllNotificationsRead}
              >
                <CheckCheckIcon className="size-3" />
                Mark all read
              </Button>
            </div>
            <DropdownMenuSeparator />
            <div className="max-h-72 overflow-y-auto">
              {notifications.length === 0 ? (
                <div className="px-3 py-6 text-center text-xs text-muted-foreground">
                  No notifications yet.
                </div>
              ) : (
                notifications.slice(0, 5).map((item) => (
                  <DropdownMenuItem
                    key={item.id}
                    onClick={() => {
                      void markNotificationRead(item.id);
                      router.push(item.href);
                    }}
                    className="flex flex-col items-start gap-1 py-2"
                  >
                    <div className="flex w-full items-center justify-between gap-2">
                      <span className="text-[11px] font-medium text-primary">{item.category}</span>
                      {!item.isRead ? (
                        <span className="size-2 rounded-full bg-primary" aria-label="Unread" />
                      ) : null}
                    </div>
                    <span className="line-clamp-1 text-xs font-medium">{item.title}</span>
                    <span className="line-clamp-2 text-[11px] text-muted-foreground">
                      {item.message}
                    </span>
                    <span className="text-[10px] text-muted-foreground">
                      {formatDateTime(item.timestamp)}
                    </span>
                  </DropdownMenuItem>
                ))
              )}
            </div>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              render={<Link href="/notifications" className="justify-center text-xs font-medium" />}
            >
              View all notifications
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        {/* Theme Switcher */}
        <Button
          variant="ghost"
          size="icon-sm"
          onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
          aria-label="Toggle color theme"
        >
          <SunIcon className="size-4 rotate-0 scale-100 transition-all dark:-rotate-90 dark:scale-0" />
          <MoonIcon className="absolute size-4 rotate-90 scale-0 transition-all dark:rotate-0 dark:scale-100" />
        </Button>

        {/* User Profile Dropdown */}
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button variant="ghost" size="sm" className="gap-2 pl-1.5 pr-2">
                <UserAvatar name={displayName} size="sm" />
                <span className="hidden text-left md:block">
                  <span className="block text-xs font-medium leading-none">{displayName}</span>
                  <span className="mt-0.5 block text-[10px] text-muted-foreground">
                    {displaySubtitle}
                  </span>
                </span>
              </Button>
            }
          />
          <DropdownMenuContent align="end" className="w-60">
            <DropdownMenuGroup>
              <DropdownMenuLabel className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-xs font-semibold">{displayName}</span>
                  {authUser ? (
                    <Badge variant="secondary" className="h-4 gap-1 px-1.5 text-[10px]">
                      <ShieldCheckIcon className="size-2.5 text-emerald-600" />
                      Signed In
                    </Badge>
                  ) : null}
                </div>
                <div className="truncate text-[11px] font-normal text-muted-foreground">
                  {displayEmail}
                </div>
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem render={<Link href={`/members/${currentMember.id}`} />}>
                My Member Profile
              </DropdownMenuItem>
              <DropdownMenuItem render={<Link href="/projects/my-projects" />}>
                My Assigned Projects
              </DropdownMenuItem>
              <DropdownMenuItem render={<Link href={`/performance/${currentMember.id}`} />}>
                My Performance & KPI
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem render={<Link href="/settings" />}>
                Workspace Settings
              </DropdownMenuItem>
              {authUser ? (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={() => setChangePasswordOpen(true)}>
                    <KeyRoundIcon className="mr-2 size-3.5" />
                    Change Password
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    disabled={signingOut}
                    onClick={handleSignOut}
                    className="text-destructive focus:text-destructive"
                  >
                    <LogOutIcon className="mr-2 size-3.5" />
                    {signingOut ? "Signing out..." : "Sign Out"}
                  </DropdownMenuItem>
                </>
              ) : null}
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {/* Change Password Dialog */}
      <Dialog open={changePasswordOpen} onOpenChange={setChangePasswordOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Change Password</DialogTitle>
            <DialogDescription>
              Updating your password revokes all active sessions and requires signing in again.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleChangePassword} className="space-y-4">
            {passwordError ? (
              <div
                role="alert"
                className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive"
              >
                {passwordError}
              </div>
            ) : null}
            <div className="space-y-2">
              <Label htmlFor="header-current-password">Current password</Label>
              <Input
                id="header-current-password"
                type="password"
                autoComplete="current-password"
                value={currentPassword}
                onChange={(event) => setCurrentPassword(event.target.value)}
                disabled={changingPassword}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="header-new-password">New password</Label>
              <Input
                id="header-new-password"
                type="password"
                autoComplete="new-password"
                placeholder="Min 8 chars, upper, lower & number"
                value={newPassword}
                onChange={(event) => setNewPassword(event.target.value)}
                disabled={changingPassword}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="header-confirm-password">Confirm new password</Label>
              <Input
                id="header-confirm-password"
                type="password"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                disabled={changingPassword}
                required
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setChangePasswordOpen(false)}
                disabled={changingPassword}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={changingPassword}>
                {changingPassword ? "Updating..." : "Update Password"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </header>
  );
}
