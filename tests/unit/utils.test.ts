import { describe, expect, it } from "vitest";
import {
  formatCurrency,
  formatDate,
  getInitials,
  normalizeWhitespace,
  slugify,
  truncateText,
} from "@/lib/utils";

describe("shared utilities", () => {
  it("formats currency reliably", () => {
    expect(formatCurrency(1250.5)).toBe("$1,250.50");
    expect(formatCurrency(Number.NaN)).toBe("$0.00");
  });

  it("formats valid and invalid dates safely", () => {
    expect(formatDate("2026-03-15T10:00:00.000Z")).toContain("2026");
    expect(formatDate("not-a-date")).toBe("Invalid date");
  });

  it("normalizes, slugifies, and truncates strings", () => {
    expect(normalizeWhitespace("  hello   world  ")).toBe("hello world");
    expect(slugify("Client Project Alpha 2026!")).toBe("client-project-alpha-2026");
    expect(truncateText("Short", 10)).toBe("Short");
    expect(truncateText("A very long project title", 12)).toBe("A very lo...");
  });

  it("extracts initials from names", () => {
    expect(getInitials("Ada Lovelace")).toBe("AL");
    expect(getInitials("Single")).toBe("SI");
    expect(getInitials("   ")).toBe("");
  });
});
