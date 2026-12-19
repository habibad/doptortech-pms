export type CsvCellValue = string | number | boolean | Date | null | undefined;

/**
 * Matches strings that begin directly—or after leading whitespace or ASCII control characters—with
 * dangerous spreadsheet formula triggers (`=`, `+`, `-`, `@`, `\t`, `\r`).
 */
const DANGEROUS_CSV_PREFIX_PATTERN = /^[\s\u0000-\u001F\u007F]*[=+\-@\t\r]/;

/**
 * Neutralizes untrusted text values against CSV formula / DDE injection by prepending a single quote (`'`),
 * while leaving safe text untouched.
 */
export function sanitizeCsvText(value: string): string {
  if (value.length === 0) {
    return "";
  }
  if (DANGEROUS_CSV_PREFIX_PATTERN.test(value)) {
    return `'${value}`;
  }
  return value;
}

/**
 * Serializes a single typed CSV cell safely according to RFC 4180 and OWASP CSV injection rules.
 * - Numbers (`number`) and ISO `Date` values retain their native formatting without forced text prefixing.
 * - Strings are formula-sanitized and properly quoted when containing commas, quotes, CR, or LF.
 */
export function serializeCsvCell(value: CsvCellValue): string {
  if (value === null || value === undefined) {
    return "";
  }

  if (typeof value === "number") {
    return Number.isFinite(value) ? String(value) : "";
  }

  if (typeof value === "boolean") {
    return value ? "true" : "false";
  }

  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? "" : value.toISOString();
  }

  const sanitized = sanitizeCsvText(String(value));
  if (
    sanitized.includes(",") ||
    sanitized.includes('"') ||
    sanitized.includes("\n") ||
    sanitized.includes("\r")
  ) {
    return `"${sanitized.replaceAll('"', '""')}"`;
  }

  return sanitized;
}

/**
 * Serializes tabular rows into an RFC 4180 CRLF CSV string (with optional UTF-8 BOM for Excel Unicode support).
 */
export function serializeCsvDocument(
  rows: readonly (readonly CsvCellValue[])[],
  options: { includeUtf8Bom?: boolean } = {},
): string {
  const body = rows.map((row) => row.map(serializeCsvCell).join(",")).join("\r\n");
  return options.includeUtf8Bom ? `\uFEFF${body}` : body;
}
