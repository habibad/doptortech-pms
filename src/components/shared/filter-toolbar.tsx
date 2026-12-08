import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

interface FilterToolbarProps {
  children: ReactNode;
  actions?: ReactNode;
  className?: string;
}

export function FilterToolbar({ children, actions, className }: FilterToolbarProps) {
  return (
    <div
      className={cn(
        "flex flex-col gap-3 rounded-lg border bg-card p-3 sm:flex-row sm:items-center sm:justify-between",
        className,
      )}
    >
      <div className="flex flex-1 flex-wrap items-center gap-2.5">{children}</div>
      {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}
