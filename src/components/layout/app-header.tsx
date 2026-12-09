"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { useState } from "react";
import {
  BellIcon,
  CheckCheckIcon,
  EyeIcon,
  MenuIcon,
  MoonIcon,
  PanelLeftCloseIcon,
  PanelLeftOpenIcon,
  SearchIcon,
  SunIcon,
} from "lucide-react";
import { Breadcrumbs } from "@/components/layout/breadcrumb";
import { useRolePreview } from "@/components/providers/role-preview-provider";
import { UserAvatar } from "@/components/shared/user-avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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
  const {
    role,
    setRole,
    capabilities,
    currentMember,
    notifications,
    unreadCount,
    markNotificationRead,
    markAllNotificationsRead,
  } = useRolePreview();
  const [quickSearch, setQuickSearch] = useState("");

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
                <span className="font-semibold">{capabilities.shortLabel}</span>
              </Button>
            }
          />
          <DropdownMenuContent align="end" className="w-72">
            <DropdownMenuGroup>
              <DropdownMenuLabel className="space-y-0.5">
                <div className="text-xs font-semibold">Role Preview Switcher</div>
                <div className="text-[11px] font-normal text-muted-foreground">
                  Frontend preview only — inspects menu and action visibility.
                </div>
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              {(Object.keys(ROLE_PREVIEW_CONFIG) as PreviewRole[]).map((key) => {
                const cfg = ROLE_PREVIEW_CONFIG[key];
                const isSelected = key === role;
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
                  <span className="absolute -right-0.5 -top-0.5 flex size-4 items-center justify-center rounded-full bg-destructive text-[10px] font-semibold text-white">
                    {unreadCount}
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
                onClick={markAllNotificationsRead}
              >
                <CheckCheckIcon className="size-3" />
                Mark all read
              </Button>
            </div>
            <DropdownMenuSeparator />
            <div className="max-h-72 overflow-y-auto">
              {notifications.slice(0, 5).map((item) => (
                <DropdownMenuItem
                  key={item.id}
                  onClick={() => {
                    markNotificationRead(item.id);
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
              ))}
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
                <UserAvatar member={currentMember} size="sm" />
                <span className="hidden text-left md:block">
                  <span className="block text-xs font-medium leading-none">
                    {currentMember.name}
                  </span>
                  <span className="mt-0.5 block text-[10px] text-muted-foreground">
                    {currentMember.designation}
                  </span>
                </span>
              </Button>
            }
          />
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuGroup>
              <DropdownMenuLabel>
                <div className="text-xs font-semibold">{currentMember.name}</div>
                <div className="text-[11px] font-normal text-muted-foreground">
                  {currentMember.email}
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
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}
