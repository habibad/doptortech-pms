import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

const BAR_COLORS: Record<string, string> = {
  "To Do": "bg-slate-400",
  "In Progress": "bg-blue-600",
  "Submitted / Under Review": "bg-indigo-600",
  "Revision Required": "bg-amber-500",
  "Approved / Completed": "bg-emerald-600",
  Blocked: "bg-red-600",
};

export function TaskStatusChart({
  distribution,
}: {
  distribution: { status: string; count: number }[];
}) {
  const total = Math.max(
    1,
    distribution.reduce((sum, item) => sum + item.count, 0),
  );

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base">Task Status Distribution</CardTitle>
        <CardDescription>Breakdown across {total} active and completed tasks</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex h-3 w-full overflow-hidden rounded-full bg-muted">
          {distribution.map((item) => (
            <div
              key={item.status}
              title={`${item.status}: ${item.count}`}
              className={BAR_COLORS[item.status] ?? "bg-primary"}
              style={{ width: `${(item.count / total) * 100}%` }}
            />
          ))}
        </div>

        <div className="space-y-2">
          {distribution.map((item) => {
            const pct = Math.round((item.count / total) * 100);
            return (
              <div key={item.status} className="flex items-center justify-between text-xs">
                <div className="flex items-center gap-2">
                  <span className={`size-2.5 rounded-full ${BAR_COLORS[item.status] ?? "bg-primary"}`} />
                  <span className="text-foreground">{item.status}</span>
                </div>
                <span className="font-medium tabular-nums text-muted-foreground">
                  {item.count} ({pct}%)
                </span>
              </div>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}
