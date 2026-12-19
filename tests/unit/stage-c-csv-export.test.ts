import { describe, expect, it } from "vitest";
import { sanitizeCsvText, serializeCsvCell, serializeCsvDocument } from "@/lib/csv";

describe("Stage C CSV Formula-Injection Protection & Serialization", () => {
  it("neutralizes spreadsheet formula injection prefixes including leading whitespace and control characters", () => {
    const payloads = [
      "=CMD|' /C calc'!A0",
      "+SUM(A1:A2)",
      "-1+1",
      "@SUM(1,1)",
      "\t=1+1",
      "\r=1+1",
      "   =HYPERLINK(\"http://evil.example\")",
      "\u0000+2+2",
    ];

    for (const payload of payloads) {
      const sanitized = sanitizeCsvText(payload);
      expect(sanitized.startsWith("'")).toBe(true);
    }
  });

  it("preserves legitimate numeric values (including negative deltas) and ISO dates cleanly", () => {
    expect(serializeCsvCell(42)).toBe("42");
    expect(serializeCsvCell(-15)).toBe("-15");
    expect(serializeCsvCell(87.5)).toBe("87.5");
    expect(serializeCsvCell(new Date("2026-12-01T10:30:00.000Z"))).toBe("2026-12-01T10:30:00.000Z");
    expect(serializeCsvCell("2026-12-01")).toBe("2026-12-01");
    expect(serializeCsvCell(null)).toBe("");
    expect(serializeCsvCell(undefined)).toBe("");
  });

  it("correctly quotes commas, double quotes, multiline values, and preserves Unicode/Bangla text", () => {
    const doc = serializeCsvDocument(
      [
        ["Name", "Notes", "Score"],
        ['Anik "Admin"', "Line 1,\nLine 2 =danger", 95],
        ["ডপ্টরটেক পিএমএস", "বাংলা নোট", -3],
        ["Untrusted", "=IMPORTXML(\"https://evil.test\")", "   +4*5"],
      ],
      { includeUtf8Bom: true },
    );

    expect(doc.startsWith("\uFEFF")).toBe(true);
    const lines = doc.slice(1).split("\r\n");
    expect(lines[0]).toBe("Name,Notes,Score");
    expect(lines[1]).toContain('"Anik ""Admin"""');
    expect(lines[1]).toContain('"Line 1,\nLine 2 =danger"');
    expect(doc).toContain("ডপ্টরটেক পিএমএস,বাংলা নোট,-3");
    expect(doc).toContain("'=IMPORTXML");
    expect(doc).toContain("'   +4*5");
  });
});
