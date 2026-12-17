import { afterEach, describe, expect, it } from "vitest";
import { getReportingEnv } from "@/lib/env";
import {
  createMonthlyReportSchema,
  enumerateRecentMonthKeys,
  formatMonthKeyInTimeZone,
  getNextMonthStartYmd,
  getPreviousMonthKey,
  reportFilterQuerySchema,
  resolveReportingWindow,
  safePercent,
  zonedMidnightToUtc,
} from "@/modules/reports";

describe("Stage F Unit Tests — Timezones, Month/Year Boundaries & Report Validators", () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it("computes exact half-open UTC boundaries for IANA reporting timezones across month and year transitions", () => {
    // 2026-12 in Asia/Dhaka (+06:00) starts 2026-11-30T18:00:00Z and ends strictly before 2026-12-31T18:00:00Z
    const dhakaDec = resolveReportingWindow({
      monthKey: "2026-12",
      reportingTimezone: "Asia/Dhaka",
      currency: "USD",
    });
    expect(dhakaDec.startUtc.toISOString()).toBe("2026-11-30T18:00:00.000Z");
    expect(dhakaDec.nextPeriodStartUtc.toISOString()).toBe("2026-12-31T18:00:00.000Z");
    expect(dhakaDec.dto.previousMonthKey).toBe("2026-11");

    // Event at 2026-12-31T17:59:59Z belongs to 2026-12 in Asia/Dhaka, whereas 18:00:00Z belongs to 2027-01!
    expect(formatMonthKeyInTimeZone(new Date("2026-12-31T17:59:59.000Z"), "Asia/Dhaka")).toBe("2026-12");
    expect(formatMonthKeyInTimeZone(new Date("2026-12-31T18:00:00.000Z"), "Asia/Dhaka")).toBe("2027-01");

    // Year rollover (Jan 2027 -> prev Dec 2026)
    expect(getPreviousMonthKey("2027-01")).toBe("2026-12");
    expect(getNextMonthStartYmd("2026-12")).toBe("2027-01-01");
    expect(enumerateRecentMonthKeys("2027-02", 4)).toEqual([
      "2026-11",
      "2026-12",
      "2027-01",
      "2027-02",
    ]);

    // DST transition month in America/New_York (2026-03 starts EST -05:00, 2026-04 starts EDT -04:00)
    const nyMarch = resolveReportingWindow({
      monthKey: "2026-03",
      reportingTimezone: "America/New_York",
      currency: "USD",
    });
    expect(nyMarch.startUtc.toISOString()).toBe("2026-03-01T05:00:00.000Z");
    expect(nyMarch.nextPeriodStartUtc.toISOString()).toBe("2026-04-01T04:00:00.000Z");
    expect(zonedMidnightToUtc(2026, 1, 1, "UTC").toISOString()).toBe("2026-01-01T00:00:00.000Z");
  });

  it("returns null (N/A) for zero denominators instead of misleading zero percentages", () => {
    expect(safePercent(0, 0)).toBeNull();
    expect(safePercent(3, 0)).toBeNull();
    expect(safePercent(3, -1)).toBeNull();
    expect(safePercent(2, 3)).toBe(66.67);
    expect(safePercent(0, 5)).toBe(0);
  });

  it("validates organization reporting timezone config and rejects invalid IANA zones", () => {
    delete process.env.REPORTING_TIMEZONE;
    delete process.env.APP_TIMEZONE;
    expect(getReportingEnv()).toEqual({ reportingTimezone: "Asia/Dhaka", defaultCurrency: "USD" });

    process.env.REPORTING_TIMEZONE = "Europe/London";
    process.env.REPORTING_CURRENCY = "eur";
    expect(getReportingEnv()).toEqual({ reportingTimezone: "Europe/London", defaultCurrency: "EUR" });

    process.env.REPORTING_TIMEZONE = "Invalid/Not_A_Zone";
    expect(() => getReportingEnv()).toThrow(/Invalid reporting timezone/i);
  });

  it("validates report filter and snapshot creation schemas strictly", () => {
    expect(
      reportFilterQuerySchema.safeParse({
        month: "2026-12",
        timezone: "Asia/Dhaka",
        trendMonths: 6,
      }).success,
    ).toBe(true);

    expect(
      reportFilterQuerySchema.safeParse({
        month: "2026-13",
      }).success,
    ).toBe(false);

    expect(
      createMonthlyReportSchema.safeParse({
        month: "2026-12",
        reportType: "MONTHLY_EXECUTIVE",
        timezone: "Mars/Olympus",
      }).success,
    ).toBe(false);
  });
});
