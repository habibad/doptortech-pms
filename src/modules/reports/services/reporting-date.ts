import type { ReportingWindowDto } from "../types/report.types";

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

/**
 * Formats an instant into YYYY-MM-DD inside an explicit IANA timezone.
 */
export function formatYmdInTimeZone(date: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);

  const year = parts.find((p) => p.type === "year")?.value ?? "1970";
  const month = parts.find((p) => p.type === "month")?.value ?? "01";
  const day = parts.find((p) => p.type === "day")?.value ?? "01";
  return `${year}-${month}-${day}`;
}

export function formatMonthKeyInTimeZone(date: Date, timeZone: string): string {
  return formatYmdInTimeZone(date, timeZone).slice(0, 7);
}

function getZonedDateTimeParts(date: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);

  return {
    year: Number(parts.find((p) => p.type === "year")?.value ?? 1970),
    month: Number(parts.find((p) => p.type === "month")?.value ?? 1),
    day: Number(parts.find((p) => p.type === "day")?.value ?? 1),
    hour: Number(parts.find((p) => p.type === "hour")?.value ?? 0),
    minute: Number(parts.find((p) => p.type === "minute")?.value ?? 0),
    second: Number(parts.find((p) => p.type === "second")?.value ?? 0),
  };
}

/**
 * Converts a wall-clock date (YYYY-MM-DD 00:00:00.000) in `timeZone` to the exact UTC Date instant.
 * Iteratively adjusts for zone offset & DST transitions so local midnight boundaries never drift.
 */
export function zonedMidnightToUtc(year: number, month1To12: number, day: number, timeZone: string): Date {
  const targetUtcMillis = Date.UTC(year, month1To12 - 1, day, 0, 0, 0, 0);
  let guess = targetUtcMillis;

  for (let i = 0; i < 4; i++) {
    const zoned = getZonedDateTimeParts(new Date(guess), timeZone);
    const zonedAsUtcMillis = Date.UTC(
      zoned.year,
      zoned.month - 1,
      zoned.day,
      zoned.hour,
      zoned.minute,
      zoned.second,
      0,
    );
    const diff = targetUtcMillis - zonedAsUtcMillis;
    if (diff === 0) break;
    guess += diff;
  }

  return new Date(guess);
}

export function addDaysToYmd(ymd: string, days: number): string {
  const [y, m, d] = ymd.split("-").map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1, d! + days));
  return dt.toISOString().slice(0, 10);
}

export function getPreviousMonthKey(monthKey: string): string {
  const [y, m] = monthKey.split("-").map(Number);
  const prevMonth = m === 1 ? 12 : m! - 1;
  const prevYear = m === 1 ? y! - 1 : y!;
  return `${prevYear}-${String(prevMonth).padStart(2, "0")}`;
}

export function getNextMonthStartYmd(monthKey: string): string {
  const [y, m] = monthKey.split("-").map(Number);
  const nextMonth = m === 12 ? 1 : m! + 1;
  const nextYear = m === 12 ? y! + 1 : y!;
  return `${nextYear}-${String(nextMonth).padStart(2, "0")}-01`;
}

export function buildMonthLabel(monthKey: string): string {
  const [y, m] = monthKey.split("-").map(Number);
  const name = MONTH_NAMES[(m ?? 1) - 1] ?? "Month";
  return `${name} ${y}`;
}

export function enumerateRecentMonthKeys(endMonthKey: string, count: number): string[] {
  const keys: string[] = [];
  let cursor = endMonthKey;
  for (let i = 0; i < count; i++) {
    keys.unshift(cursor);
    cursor = getPreviousMonthKey(cursor);
  }
  return keys;
}

export interface ResolvedReportingWindow {
  dto: ReportingWindowDto;
  startUtc: Date;
  nextPeriodStartUtc: Date;
  prevStartUtc: Date;
  prevNextStartUtc: Date;
  /** Date objects representing pure YYYY-MM-DD calendar bounds for `@db.Date` comparisons (e.g., launch_date) */
  startDateOnly: Date;
  nextPeriodStartDateOnly: Date;
  prevStartDateOnly: Date;
  prevNextStartDateOnly: Date;
}

/**
 * Resolves consistent half-open boundaries (`start <= ts < nextPeriodStart`) in `reportingTimezone`
 * for either an explicit ReportingPeriod (`startDate`..`endDate`) or a `YYYY-MM` calendar month.
 */
export function resolveReportingWindow(opts: {
  monthKey?: string;
  startDate?: Date;
  endDate?: Date;
  periodName?: string;
  reportingTimezone: string;
  currency: string;
  now?: Date;
}): ResolvedReportingWindow {
  const now = opts.now ?? new Date();
  const tz = opts.reportingTimezone;

  if (opts.startDate && opts.endDate) {
    const startYmd = opts.startDate.toISOString().slice(0, 10);
    const endYmd = opts.endDate.toISOString().slice(0, 10);
    const nextYmd = addDaysToYmd(endYmd, 1);
    const monthKey = startYmd.slice(0, 7);
    const prevMonthKey = getPreviousMonthKey(monthKey);
    const prevStartYmd = `${prevMonthKey}-01`;
    const prevNextYmd = `${monthKey}-01`;
    const prevEndYmd = addDaysToYmd(prevNextYmd, -1);

    const [sy, sm, sd] = startYmd.split("-").map(Number);
    const [ny, nm, nd] = nextYmd.split("-").map(Number);
    const [psy, psm, psd] = prevStartYmd.split("-").map(Number);
    const [pny, pnm, pnd] = prevNextYmd.split("-").map(Number);

    return {
      startUtc: zonedMidnightToUtc(sy!, sm!, sd!, tz),
      nextPeriodStartUtc: zonedMidnightToUtc(ny!, nm!, nd!, tz),
      prevStartUtc: zonedMidnightToUtc(psy!, psm!, psd!, tz),
      prevNextStartUtc: zonedMidnightToUtc(pny!, pnm!, pnd!, tz),
      startDateOnly: new Date(`${startYmd}T00:00:00.000Z`),
      nextPeriodStartDateOnly: new Date(`${nextYmd}T00:00:00.000Z`),
      prevStartDateOnly: new Date(`${prevStartYmd}T00:00:00.000Z`),
      prevNextStartDateOnly: new Date(`${prevNextYmd}T00:00:00.000Z`),
      dto: {
        monthKey,
        label: opts.periodName ?? buildMonthLabel(monthKey),
        startDate: startYmd,
        endDate: endYmd,
        nextPeriodStartDate: nextYmd,
        startIso: zonedMidnightToUtc(sy!, sm!, sd!, tz).toISOString(),
        nextPeriodStartIso: zonedMidnightToUtc(ny!, nm!, nd!, tz).toISOString(),
        previousMonthKey: prevMonthKey,
        previousStartDate: prevStartYmd,
        previousEndDate: prevEndYmd,
        reportingTimezone: tz,
        currency: opts.currency,
      },
    };
  }

  const monthKey = opts.monthKey ?? formatMonthKeyInTimeZone(now, tz);
  const startYmd = `${monthKey}-01`;
  const nextYmd = getNextMonthStartYmd(monthKey);
  const endYmd = addDaysToYmd(nextYmd, -1);

  const prevMonthKey = getPreviousMonthKey(monthKey);
  const prevStartYmd = `${prevMonthKey}-01`;
  const prevNextYmd = startYmd;
  const prevEndYmd = addDaysToYmd(prevNextYmd, -1);

  const [sy, sm, sd] = startYmd.split("-").map(Number);
  const [ny, nm, nd] = nextYmd.split("-").map(Number);
  const [psy, psm, psd] = prevStartYmd.split("-").map(Number);

  const startUtc = zonedMidnightToUtc(sy!, sm!, sd!, tz);
  const nextPeriodStartUtc = zonedMidnightToUtc(ny!, nm!, nd!, tz);
  const prevStartUtc = zonedMidnightToUtc(psy!, psm!, psd!, tz);

  return {
    startUtc,
    nextPeriodStartUtc,
    prevStartUtc,
    prevNextStartUtc: startUtc,
    startDateOnly: new Date(`${startYmd}T00:00:00.000Z`),
    nextPeriodStartDateOnly: new Date(`${nextYmd}T00:00:00.000Z`),
    prevStartDateOnly: new Date(`${prevStartYmd}T00:00:00.000Z`),
    prevNextStartDateOnly: new Date(`${startYmd}T00:00:00.000Z`),
    dto: {
      monthKey,
      label: buildMonthLabel(monthKey),
      startDate: startYmd,
      endDate: endYmd,
      nextPeriodStartDate: nextYmd,
      startIso: startUtc.toISOString(),
      nextPeriodStartIso: nextPeriodStartUtc.toISOString(),
      previousMonthKey: prevMonthKey,
      previousStartDate: prevStartYmd,
      previousEndDate: prevEndYmd,
      reportingTimezone: tz,
      currency: opts.currency,
    },
  };
}

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Computes percentage rounded to 2 decimals. Returns `null` when denominator is 0 (`N/A` in UI).
 */
export function safePercent(numerator: number, denominator: number): number | null {
  if (!Number.isFinite(denominator) || denominator <= 0) {
    return null;
  }
  return round2((numerator / denominator) * 100);
}
