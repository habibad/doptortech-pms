"use client";

import { AppSidebar } from "@/components/layout/app-sidebar";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";

interface ResponsiveSidebarProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function ResponsiveSidebar({ open, onOpenChange }: ResponsiveSidebarProps) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="left" className="w-64 gap-0 overflow-hidden p-0">
        <SheetTitle className="sr-only">Navigation Menu</SheetTitle>
        <AppSidebar onNavigate={() => onOpenChange(false)} />
      </SheetContent>
    </Sheet>
  );
}
