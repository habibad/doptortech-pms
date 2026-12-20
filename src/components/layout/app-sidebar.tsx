"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import {
  BarChart3Icon,
  BriefcaseIcon,
  CheckSquareIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  CircleDollarSignIcon,
  FolderKanbanIcon,
  Layers3Icon,
  LayoutDashboardIcon,
  MessageSquareIcon,
  SettingsIcon,
  TrendingUpIcon,
  UsersIcon,
} from "lucide-react";
import { useAuthorization } from "@/components/providers/auth-session-provider";
import { useRolePreview } from "@/components/providers/role-preview-provider";
import { ScrollArea } from "@/components/ui/scroll-area";
import { ROLE_PREVIEW_CONFIG, SIDEBAR_NAVIGATION, type NavGroup } from "@/config/navigation";
import { cn } from "@/lib/utils";

const GROUP_ICONS: Record<NavGroup["iconName"], typeof LayoutDashboardIcon> = {
  LayoutDashboard: LayoutDashboardIcon,
  Briefcase: BriefcaseIcon,
  FolderKanban: FolderKanbanIcon,
  CheckSquare: CheckSquareIcon,
  Users: UsersIcon,
  MessageSquare: MessageSquareIcon,
  TrendingUp: TrendingUpIcon,
  CircleDollarSign: CircleDollarSignIcon,
  BarChart3: BarChart3Icon,
  Settings: SettingsIcon,
};

interface AppSidebarProps {
  collapsed?: boolean;
  onNavigate?: () => void;
}

export function AppSidebar({ collapsed = false, onNavigate }: AppSidebarProps) {
  const pathname = usePathname();
  const { role, isPreviewActive, canPreviewRoles, capabilities } = useRolePreview();
  const { user, hasPermission, hasAnyPermission } = useAuthorization();

  const visibleGroups = SIDEBAR_NAVIGATION.map((group) => ({
    ...group,
    items: group.items.filter((item) => {
      if (item.requiredPermission && !hasPermission(item.requiredPermission)) {
        return false;
      }
      if (item.requiredAnyPermissions && !hasAnyPermission(item.requiredAnyPermissions)) {
        return false;
      }
      if (!item.roles) return true;
      if ((!canPreviewRoles || !isPreviewActive) && user) {
        return user.roles.some((r) => item.roles!.includes(r));
      }
      return item.roles.includes(role);
    }),
  })).filter((group) => group.items.length > 0);

  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {};
    for (const group of SIDEBAR_NAVIGATION) {
      initial[group.id] = true;
    }
    return initial;
  });

  const toggleGroup = (id: string) => {
    setOpenGroups((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <aside
      className={cn(
        "flex h-full min-h-0 flex-1 flex-col overflow-hidden border-r bg-sidebar text-sidebar-foreground transition-all duration-200",
        collapsed ? "w-[68px]" : "w-64",
      )}
    >
      {/* Brand header */}
      <div className="flex h-14 shrink-0 items-center justify-between border-b px-3.5">
        <Link
          href="/dashboard"
          onClick={onNavigate}
          className="flex items-center gap-2.5 overflow-hidden"
        >
          <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-xs">
            <Layers3Icon className="size-4" />
          </div>
          {!collapsed ? (
            <div className="flex flex-col leading-none">
              <span className="truncate text-sm font-semibold tracking-tight">DoptorTech</span>
              <span className="text-[11px] font-medium text-muted-foreground">Agency PMS</span>
            </div>
          ) : null}
        </Link>
      </div>

      {/* Navigation groups */}
      <ScrollArea
        hideScrollbar
        className="min-h-0 flex-1 overflow-hidden [&_[data-slot=scroll-area-viewport]]:overscroll-contain"
      >
        <nav aria-label="Main navigation" className="space-y-2 px-2.5 py-3">
          {visibleGroups.map((group) => {
            const Icon = GROUP_ICONS[group.iconName];
            const isOpen = openGroups[group.id] ?? true;

            if (collapsed) {
              return (
                <div key={group.id} className="space-y-1 border-b pb-2 last:border-b-0">
                  {group.items.map((item) => {
                    const isActive =
                      pathname === item.href ||
                      (item.href !== "/dashboard" &&
                        item.href !== "/projects" &&
                        item.href !== "/tasks" &&
                        item.href !== "/settings" &&
                        pathname.startsWith(`${item.href}/`));
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        title={item.title}
                        onClick={onNavigate}
                        className={cn(
                          "flex size-10 items-center justify-center rounded-lg mx-auto transition-colors",
                          isActive
                            ? "bg-sidebar-accent text-sidebar-accent-foreground"
                            : "text-muted-foreground hover:bg-muted hover:text-foreground",
                        )}
                      >
                        <Icon className="size-4" />
                      </Link>
                    );
                  })}
                </div>
              );
            }

            return (
              <div key={group.id} className="space-y-0.5">
                <button
                  type="button"
                  onClick={() => toggleGroup(group.id)}
                  className="flex w-full items-center justify-between rounded-md px-2 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground transition-colors hover:text-foreground"
                >
                  <span className="flex items-center gap-2">
                    <Icon className="size-3.5" />
                    {group.label}
                  </span>
                  {isOpen ? (
                    <ChevronDownIcon className="size-3.5" />
                  ) : (
                    <ChevronRightIcon className="size-3.5" />
                  )}
                </button>

                {isOpen ? (
                  <div className="space-y-0.5 pl-2">
                    {group.items.map((item) => {
                      const exactMatch = pathname === item.href;
                      const nestedMatch =
                        item.href !== "/dashboard" &&
                        item.href !== "/projects" &&
                        item.href !== "/tasks" &&
                        item.href !== "/settings" &&
                        item.href !== "/cancellations" &&
                        item.href !== "/communications" &&
                        item.href !== "/performance" &&
                        pathname.startsWith(`${item.href}/`);
                      const isActive = exactMatch || nestedMatch;

                      return (
                        <Link
                          key={item.href}
                          href={item.href}
                          onClick={onNavigate}
                          className={cn(
                            "flex items-center rounded-md px-2.5 py-1.5 text-[13px] font-medium transition-colors",
                            isActive
                              ? "bg-sidebar-accent text-sidebar-accent-foreground font-semibold"
                              : "text-muted-foreground hover:bg-muted/70 hover:text-foreground",
                          )}
                        >
                          <span className="truncate">{item.title}</span>
                        </Link>
                      );
                    })}
                  </div>
                ) : null}
              </div>
            );
          })}
        </nav>
      </ScrollArea>

      {/* Active role footer */}
      {!collapsed ? (
        <div className="shrink-0 border-t bg-muted/30 px-3.5 py-2.5 text-xs">
          <div className="font-medium text-foreground">
            {canPreviewRoles && isPreviewActive
              ? `Preview: ${capabilities.label}`
              : `Role: ${user?.roles.length
                ? user.roles
                  .map((r) => ROLE_PREVIEW_CONFIG[r]?.label ?? r)
                  .join(" · ")
                : capabilities.label
              }`}
          </div>
          <div className="mt-0.5 truncate text-[11px] text-muted-foreground">
            {canPreviewRoles && isPreviewActive
              ? "Development UI preview"
              : user?.designation ?? "Authenticated workspace"}
          </div>
        </div>
      ) : null}
    </aside>
  );
}
