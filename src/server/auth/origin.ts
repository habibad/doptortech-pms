import "server-only";
import { getAuthEnv } from "@/lib/env.server";
import { ForbiddenError } from "@/lib/errors";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

function tryExtractOrigin(rawUrl: string | null): string | null {
  if (!rawUrl || rawUrl === "null") {
    return null;
  }

  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

function getRequestHostOrigin(request: Request): string | null {
  const host =
    request.headers.get("x-forwarded-host")?.split(",")[0]?.trim() ??
    request.headers.get("host")?.trim();
  if (!host) {
    return null;
  }

  const forwardedProto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  const urlProto = tryExtractOrigin(request.url)?.startsWith("https://") ? "https" : "http";
  const protocol = forwardedProto === "https" || forwardedProto === "http" ? forwardedProto : urlProto;

  return tryExtractOrigin(`${protocol}://${host}`);
}

/**
 * Validates state-changing authentication requests against allowed application origins.
 *
 * Documented Origin Policy:
 * - Safe HTTP methods (`GET`, `HEAD`, `OPTIONS`) bypass mutation checks.
 * - `Sec-Fetch-Site: cross-site` is always rejected (`403`).
 * - When `Origin` header is present, `"null"` or any origin outside allowed origins is rejected (`403`).
 * - When `Origin` header is absent:
 *   - If `Referer` is present, its origin must match an allowed origin (`403` otherwise).
 *   - If both `Origin` and `Referer` are absent: rejected (`403`) in `production` (and whenever
 *     `requireOrigin` is true); permitted in `development`/`test` only if `Sec-Fetch-Site` is not cross-site.
 */
export function assertValidMutationOrigin(
  request: Request,
  options: { requireOriginInDev?: boolean } = {},
): void {
  if (SAFE_METHODS.has(request.method.toUpperCase())) {
    return;
  }

  const secFetchSite = request.headers.get("sec-fetch-site")?.toLowerCase().trim();
  if (secFetchSite === "cross-site") {
    throw new ForbiddenError("Cross-site request blocked.");
  }

  const authEnv = getAuthEnv();
  const allowedOrigins = new Set<string>(authEnv.allowedOrigins);
  const requestHostOrigin = getRequestHostOrigin(request);

  // When APP_ORIGIN is unset, allow the request's own Host origin (supports local dev/Playwright ports).
  // In development/test, also allow the active server host origin alongside APP_ORIGIN for multi-port testing.
  if (requestHostOrigin && (allowedOrigins.size === 0 || authEnv.nodeEnv !== "production")) {
    allowedOrigins.add(requestHostOrigin);
  }

  const originHeader = request.headers.get("origin");
  if (originHeader !== null) {
    const parsedOrigin = tryExtractOrigin(originHeader);
    if (!parsedOrigin || !allowedOrigins.has(parsedOrigin)) {
      throw new ForbiddenError("Cross-site request blocked: invalid request origin.");
    }
    return;
  }

  const refererHeader = request.headers.get("referer");
  if (refererHeader !== null) {
    const refererOrigin = tryExtractOrigin(refererHeader);
    if (!refererOrigin || !allowedOrigins.has(refererOrigin)) {
      throw new ForbiddenError("Cross-site request blocked: invalid request referer.");
    }
    return;
  }

  if (authEnv.nodeEnv === "production" || options.requireOriginInDev) {
    throw new ForbiddenError("Cross-site request blocked: missing request origin.");
  }
}

/**
 * Extracts best-effort normalized client IP address from trusted proxy or local socket headers.
 */
export function extractClientIp(request: Request): string {
  const forwardedFor = request.headers.get("x-forwarded-for");
  if (forwardedFor) {
    const first = forwardedFor.split(",")[0]?.trim();
    if (first) {
      return first.slice(0, 64);
    }
  }

  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) {
    return realIp.slice(0, 64);
  }

  return "unknown-ip";
}
