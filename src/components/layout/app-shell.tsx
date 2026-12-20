"use client";

import { useState, type ReactNode } from "react";
import { AppHeader } from "@/components/layout/app-header";
import { AppSidebar } from "@/components/layout/app-sidebar";
import { ResponsiveSidebar } from "@/components/layout/responsive-sidebar";

interface AppShellProps {
  children: ReactNode;
}

export function AppShell({ children }: AppShellProps) {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <div className="flex min-h-screen w-full bg-background text-foreground">
      {/* Desktop persistent collapsible sidebar */}
      <div className="sticky top-0 hidden h-dvh shrink-0 overflow-hidden lg:flex lg:flex-col">
        <AppSidebar collapsed={sidebarCollapsed} />
      </div>

      {/* Mobile slide-over drawer */}
      <ResponsiveSidebar open={mobileOpen} onOpenChange={setMobileOpen} />

      {/* Main workspace column */}
      <div className="flex min-w-0 flex-1 flex-col">
        <AppHeader
          sidebarCollapsed={sidebarCollapsed}
          onToggleCollapse={() => setSidebarCollapsed((prev) => !prev)}
          onOpenMobileMenu={() => setMobileOpen(true)}
        />
        <main className="min-w-0 flex-1">{children}</main>
      </div>
    </div>
  );
}
