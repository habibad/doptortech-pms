"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { MILESTONES, PROJECT_TASKS, PROJECTS } from "@/data";
import { cn } from "@/lib/utils";

interface CalendarEvent {
  id: string;
  date: string;
  title: string;
  kind: "Task" | "Milestone" | "Project";
  href: string;
}

const KIND_STYLES: Record<CalendarEvent["kind"], string> = {
  Task: "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800",
  Milestone:
    "bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800",
  Project:
    "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800",
};

export function TaskCalendar() {
  const [viewMode, setViewMode] = useState<"month" | "week">("month");
  const [year, setYear] = useState(2026);
  const [monthIndex, setMonthIndex] = useState(11); // December 2026

  const events = useMemo<CalendarEvent[]>(() => {
    return [
      ...PROJECT_TASKS.map((t) => ({
        id: t.id,
        date: t.deadline,
        title: `${t.taskCode}: ${t.title}`,
        kind: "Task" as const,
        href: `/tasks/${t.id}`,
      })),
      ...MILESTONES.map((m) => ({
        id: m.id,
        date: m.deadline,
        title: `MS: ${m.title}`,
        kind: "Milestone" as const,
        href: `/milestones/${m.id}`,
      })),
      ...PROJECTS.map((p) => ({
        id: p.id,
        date: p.deadline,
        title: `${p.projectCode} Deadline`,
        kind: "Project" as const,
        href: `/projects/${p.id}`,
      })),
    ];
  }, []);

  const monthDate = new Date(Date.UTC(year, monthIndex, 1));
  const monthLabel = new Intl.DateTimeFormat("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(monthDate);

  const daysInMonth = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  const startDayOfWeek = monthDate.getUTCDay();

  const goPrevMonth = () => {
    if (monthIndex === 0) {
      setYear((y) => y - 1);
      setMonthIndex(11);
    } else {
      setMonthIndex((m) => m - 1);
    }
  };

  const goNextMonth = () => {
    if (monthIndex === 11) {
      setYear((y) => y + 1);
      setMonthIndex(0);
    } else {
      setMonthIndex((m) => m + 1);
    }
  };

  const dayNumbers = Array.from({ length: daysInMonth }, (_, i) => i + 1);
  const displayedDays = viewMode === "week" ? dayNumbers.slice(6, 13) : dayNumbers;

  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 pb-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <CardTitle className="text-base">{monthLabel}</CardTitle>
          <div className="flex items-center gap-1">
            <Button variant="outline" size="icon-xs" onClick={goPrevMonth} aria-label="Previous month">
              <ChevronLeftIcon className="size-3.5" />
            </Button>
            <Button
              variant="outline"
              size="xs"
              onClick={() => {
                setYear(2026);
                setMonthIndex(11);
              }}
            >
              Dec 2026
            </Button>
            <Button variant="outline" size="icon-xs" onClick={goNextMonth} aria-label="Next month">
              <ChevronRightIcon className="size-3.5" />
            </Button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 text-[11px]">
            <Badge variant="outline" className={KIND_STYLES.Task}>
              Task
            </Badge>
            <Badge variant="outline" className={KIND_STYLES.Milestone}>
              Milestone
            </Badge>
            <Badge variant="outline" className={KIND_STYLES.Project}>
              Project
            </Badge>
          </div>
          <div className="flex items-center gap-1 rounded-md border bg-muted/40 p-0.5">
            <Button
              variant={viewMode === "month" ? "default" : "ghost"}
              size="xs"
              onClick={() => setViewMode("month")}
            >
              Month
            </Button>
            <Button
              variant={viewMode === "week" ? "default" : "ghost"}
              size="xs"
              onClick={() => setViewMode("week")}
            >
              Week
            </Button>
          </div>
        </div>
      </CardHeader>

      <CardContent>
        <div className="grid grid-cols-7 gap-1.5 text-center text-[11px] font-semibold text-muted-foreground pb-2">
          {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
            <div key={d}>{d}</div>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4 md:grid-cols-7">
          {viewMode === "month"
            ? Array.from({ length: startDayOfWeek }).map((_, idx) => (
                <div key={`pad-${idx}`} className="hidden min-h-24 rounded-md bg-muted/20 md:block" />
              ))
            : null}

          {displayedDays.map((day) => {
            const iso = `${year}-${String(monthIndex + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
            const dayEvents = events.filter((ev) => ev.date === iso);
            const isToday = iso === "2026-12-08";

            return (
              <div
                key={iso}
                className={cn(
                  "min-h-24 rounded-md border bg-background p-1.5 text-left",
                  isToday && "border-primary ring-1 ring-primary/30",
                )}
              >
                <div className="mb-1 flex items-center justify-between text-[11px]">
                  <span className={cn("font-semibold", isToday && "text-primary")}>{day}</span>
                  {isToday ? (
                    <span className="rounded bg-primary/10 px-1 text-[9px] font-semibold text-primary">
                      Today
                    </span>
                  ) : null}
                </div>
                <div className="space-y-1">
                  {dayEvents.map((ev) => (
                    <Link
                      key={ev.id}
                      href={ev.href}
                      title={ev.title}
                      className={cn(
                        "block truncate rounded border px-1 py-0.5 text-[10px] font-medium hover:opacity-85",
                        KIND_STYLES[ev.kind],
                      )}
                    >
                      {ev.title}
                    </Link>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}
