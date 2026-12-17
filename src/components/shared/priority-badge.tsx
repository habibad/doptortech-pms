import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

export type PriorityBadgeLevel = "Low" | "Medium" | "High" | "Urgent";

const PRIORITY_STYLES: Record<PriorityBadgeLevel, string> = {
  Low: "border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300",
  Medium: "border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-800 dark:bg-sky-950/60 dark:text-sky-300",
  High: "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-300",
  Urgent: "border-red-200 bg-red-50 text-red-700 dark:border-red-800 dark:bg-red-950/60 dark:text-red-300",
};

interface PriorityBadgeProps {
  priority: PriorityBadgeLevel;
  className?: string;
}

export function PriorityBadge({ priority, className }: PriorityBadgeProps) {
  return (
    <Badge
      variant="outline"
      className={cn("rounded-md px-2 py-0.5 text-[11px] font-medium", PRIORITY_STYLES[priority], className)}
    >
      {priority}
    </Badge>
  );
}
