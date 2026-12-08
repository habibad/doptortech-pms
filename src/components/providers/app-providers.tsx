"use client";

import type { ReactNode } from "react";
import { ThemeProvider } from "next-themes";
import { RolePreviewProvider } from "@/components/providers/role-preview-provider";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";

interface AppProvidersProps {
  children: ReactNode;
}

/**
 * Client-side root provider shell for theming, role preview state, tooltips, and toast notifications.
 */
export function AppProviders({ children }: AppProvidersProps) {
  return (
    <ThemeProvider attribute="class" defaultTheme="light" enableSystem disableTransitionOnChange>
      <RolePreviewProvider>
        <TooltipProvider>
          {children}
          <Toaster richColors position="top-right" />
        </TooltipProvider>
      </RolePreviewProvider>
    </ThemeProvider>
  );
}
