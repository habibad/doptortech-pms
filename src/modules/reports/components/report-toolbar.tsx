"use client";

import { RefreshCwIcon } from "lucide-react";
import { FilterToolbar } from "@/components/shared/filter-toolbar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { ReportingWindowDto } from "../types/report.types";

export const COMMON_REPORT_TIMEZONES = [
  "Asia/Dhaka",
  "UTC",
  "America/New_York",
  "Europe/London",
  "Asia/Singapore",
  "Asia/Dubai",
] as const;

export function getDefaultMonthKey(): string {
  const now = new Date();
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Dhaka",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(now);
  const y = parts.find((p) => p.type === "year")?.value ?? String(now.getUTCFullYear());
  const m = parts.find((p) => p.type === "month")?.value ?? String(now.getUTCMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

export function formatPctOrNa(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "N/A";
  }
  return `${value}%`;
}

export function ReportFilterBar({
  month,
  onMonthChange,
  timezone,
  onTimezoneChange,
  onRefresh,
  loading,
  windowInfo,
  extraControls,
}: {
  month: string;
  onMonthChange: (nextMonth: string) => void;
  timezone: string;
  onTimezoneChange: (nextTz: string) => void;
  onRefresh: () => void;
  loading?: boolean;
  windowInfo?: ReportingWindowDto | null;
  extraControls?: React.ReactNode;
}) {
  return (
    <div className="space-y-2">
      <FilterToolbar>
        <div className="flex flex-wrap items-center gap-2">
          <label className="text-xs font-medium text-muted-foreground" htmlFor="report-month-input">
            Month
          </label>
          <Input
            id="report-month-input"
            type="month"
            value={month}
            onChange={(e) => {
              if (e.target.value) onMonthChange(e.target.value);
            }}
            className="h-9 w-40 text-xs"
            aria-label="Reporting month"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="text-xs font-medium text-muted-foreground" htmlFor="report-tz-select">
            Timezone
          </label>
          <select
            id="report-tz-select"
            value={timezone}
            onChange={(e) => onTimezoneChange(e.target.value)}
            className="h-9 rounded-md border border-input bg-background px-2.5 text-xs text-foreground"
            aria-label="Reporting timezone"
          >
            {COMMON_REPORT_TIMEZONES.map((tz) => (
              <option key={tz} value={tz}>
                {tz}
              </option>
            ))}
          </select>
        </div>
        {extraControls}
        <Button size="sm" variant="outline" onClick={onRefresh} disabled={loading}>
          <RefreshCwIcon className="mr-1.5 size-3.5" />
          Refresh
        </Button>
      </FilterToolbar>
      {windowInfo ? (
        <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
          <Badge variant="outline" className="text-[10px]">
            Window: {windowInfo.startDate} to {windowInfo.endDate} (next boundary {windowInfo.nextPeriodStartDate})
          </Badge>
          <Badge variant="outline" className="text-[10px]">
            Timezone: {windowInfo.reportingTimezone}
          </Badge>
          <Badge variant="outline" className="text-[10px]">
            Currency: {windowInfo.currency}
          </Badge>
        </div>
      ) : null}
    </div>
  );
}
