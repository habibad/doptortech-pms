import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";

interface ProgressIndicatorProps {
  value: number;
  label?: string;
  showPercent?: boolean;
  className?: string;
}

export function ProgressIndicator({
  value,
  label,
  showPercent = true,
  className,
}: ProgressIndicatorProps) {
  const clamped = Math.max(0, Math.min(100, Math.round(value)));

  return (
    <div className={cn("space-y-1", className)}>
      {label || showPercent ? (
        <div className="flex items-center justify-between text-xs">
          {label ? <span className="text-muted-foreground">{label}</span> : <span />}
          {showPercent ? <span className="font-medium tabular-nums">{clamped}%</span> : null}
        </div>
      ) : null}
      <Progress value={clamped} className="h-1.5" />
    </div>
  );
}
