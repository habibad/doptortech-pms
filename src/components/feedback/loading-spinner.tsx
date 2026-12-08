import { Loader2Icon } from "lucide-react";
import { cn } from "@/lib/utils";

interface LoadingSpinnerProps {
  label?: string;
  className?: string;
}

/**
 * Accessible loading indicator for route and component suspense boundaries.
 */
export function LoadingSpinner({ label = "Loading...", className }: LoadingSpinnerProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        "flex items-center justify-center gap-2 text-sm text-muted-foreground",
        className,
      )}
    >
      <Loader2Icon className="size-4 animate-spin" aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}
