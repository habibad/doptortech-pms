import "server-only";
import { isIP } from "node:net";
import { getAuthEnv } from "@/lib/env.server";
import { ForbiddenError } from "@/lib/errors";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);
const UNTRUSTED_PROXY_CLIENT_IP = "untrusted-proxy-peer";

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

function getRequestHostOrigin(request: Request, trustProxy: boolean): string | null {
  const host = trustProxy
    ? (request.headers.get("x-forwarded-host")?.split(",")[0]?.trim() ??
        request.headers.get("host")?.trim())
    : request.headers.get("host")?.trim();

  if (!host) {
    return null;
  }

  const forwardedProto = trustProxy
    ? request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim()
    : undefined;
  const urlProto = tryExtractOrigin(request.url)?.startsWith("https://") ? "https" : "http";
  const protocol =
    forwardedProto === "https" || forwardedProto === "http" ? forwardedProto : urlProto;

  return tryExtractOrigin(`${protocol}://${host}`);
}

/**
 * Validates state-changing authentication requests against allowed application origins.
 * In `production`, `APP_ORIGIN` is mandatory and arbitrary `Host` / `X-Forwarded-Host` fallbacks are disallowed.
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

  if (authEnv.nodeEnv !== "production") {
    const requestHostOrigin = getRequestHostOrigin(request, authEnv.trustProxy);
    if (requestHostOrigin) {
      allowedOrigins.add(requestHostOrigin);
    }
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

function normalizeValidatedIp(candidate: string | undefined): string | null {
  if (!candidate) {
    return null;
  }

  const trimmed = candidate.trim().replace(/^\[|\]$/g, "");
  const mappedIpv4 = trimmed.startsWith("::ffff:") ? trimmed.slice(7) : trimmed;
  if (isIP(mappedIpv4) === 0) {
    return null;
  }

  return mappedIpv4.slice(0, 64);
}

/**
 * Extracts client IP safely under explicit `AUTH_TRUST_PROXY` configuration.
 * When `AUTH_TRUST_PROXY` is false/unset (the safe default), client-supplied `X-Forwarded-For`
 * and `X-Real-IP` headers are ignored completely so spoofed headers cannot rotate rate-limit buckets.
 * When `AUTH_TRUST_PROXY=true`, resolves the hop added by the trusted reverse proxy tier
 * (`entries.length - trustedProxyHops`) rather than the client-spoofable leftmost hop.
 */
export function extractClientIp(request: Request): string {
  const authEnv = getAuthEnv();
  if (!authEnv.trustProxy) {
    return UNTRUSTED_PROXY_CLIENT_IP;
  }

  const forwardedFor = request.headers.get("x-forwarded-for");
  if (forwardedFor) {
    const entries = forwardedFor
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);

    if (entries.length > 0) {
      const targetIndex = Math.max(0, entries.length - authEnv.trustedProxyHops);
      const validIp = normalizeValidatedIp(entries[targetIndex]);
      if (validIp) {
        return validIp;
      }
    }
  }

  const realIp = normalizeValidatedIp(request.headers.get("x-real-ip") ?? undefined);
  if (realIp) {
    return realIp;
  }

  return UNTRUSTED_PROXY_CLIENT_IP;
}
