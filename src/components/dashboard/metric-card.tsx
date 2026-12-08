import Link from "next/link";
import type { ReactNode } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";

interface MetricCardProps {
  title: string;
  value: string | number;
  subtitle?: string;
  icon?: ReactNode;
  tone?: "default" | "primary" | "success" | "warning" | "danger" | "info";
  href?: string;
}

const TONE_ICON_BG: Record<NonNullable<MetricCardProps["tone"]>, string> = {
  default: "bg-muted text-foreground",
  primary: "bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400",
  success: "bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400",
  warning: "bg-amber-50 text-amber-600 dark:bg-amber-950/60 dark:text-amber-400",
  danger: "bg-red-50 text-red-600 dark:bg-red-950/60 dark:text-red-400",
  info: "bg-sky-50 text-sky-600 dark:bg-sky-950/60 dark:text-sky-400",
};

export function MetricCard({
  title,
  value,
  subtitle,
  icon,
  tone = "default",
  href,
}: MetricCardProps) {
  const card = (
    <Card className={cn("transition-colors", href && "hover:border-primary/40")}>
      <CardContent className="flex items-start justify-between gap-3 p-4">
        <div className="min-w-0 space-y-1">
          <p className="truncate text-xs font-medium text-muted-foreground">{title}</p>
          <p className="text-2xl font-bold tracking-tight tabular-nums text-foreground">{value}</p>
          {subtitle ? <p className="truncate text-[11px] text-muted-foreground">{subtitle}</p> : null}
        </div>
        {icon ? (
          <div className={cn("flex size-9 shrink-0 items-center justify-center rounded-lg", TONE_ICON_BG[tone])}>
            {icon}
          </div>
        ) : null}
      </CardContent>
    </Card>
  );

  if (href) {
    return (
      <Link href={href} className="block">
        {card}
      </Link>
    );
  }

  return card;
}
