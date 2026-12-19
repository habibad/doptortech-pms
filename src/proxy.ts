import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { getAuthEnv } from "@/lib/env";

const PUBLIC_AUTH_ROUTES = new Set(["/login", "/forgot-password", "/reset-password"]);

function isHttpsGuaranteedAtRuntime(): boolean {
  if (process.env.NODE_ENV !== "production") {
    return false;
  }
  if (process.env.AUTH_COOKIE_SECURE === "false") {
    return false;
  }
  const origins = (process.env.APP_ORIGIN ?? "")
    .split(",")
    .map((o) => o.trim())
    .filter(Boolean);
  return origins.length > 0 && origins.every((o) => o.startsWith("https://"));
}

function applyRuntimeTransportSecurity(response: NextResponse): NextResponse {
  if (isHttpsGuaranteedAtRuntime()) {
    response.headers.set("Strict-Transport-Security", "max-age=31536000");
  }
  return response;
}

function applyPrivateNoStoreHeaders(response: NextResponse): NextResponse {
  response.headers.set("Cache-Control", "private, no-store");
  response.headers.set("Pragma", "no-cache");
  response.headers.append("Vary", "Cookie");
  return applyRuntimeTransportSecurity(response);
}

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  if (pathname.startsWith("/api/")) {
    // Route Handlers enforce authentication, RBAC, and private, no-store caching directly.
    return applyRuntimeTransportSecurity(NextResponse.next());
  }

  if (PUBLIC_AUTH_ROUTES.has(pathname)) {
    return applyPrivateNoStoreHeaders(NextResponse.next());
  }

  // Optimistic cookie-presence check only.
  // Authoritative DB session validation executes in Server Components, Route Handlers, and Server Actions.
  const { cookieName } = getAuthEnv();
  const hasSessionCookie = Boolean(request.cookies.get(cookieName)?.value?.trim());

  if (!hasSessionCookie) {
    const loginUrl = new URL("/login", request.url);
    if (pathname !== "/") {
      loginUrl.searchParams.set("next", `${pathname}${search}`);
    }
    return applyPrivateNoStoreHeaders(NextResponse.redirect(loginUrl));
  }

  return applyPrivateNoStoreHeaders(NextResponse.next());
}

export const config = {
  matcher: [
    // Exclude Next static/image internals, favicon, and direct public file extensions
    // so public static assets keep normal caching while dynamic pages and API routes receive runtime HSTS when HTTPS is guaranteed.
    "/((?!_next/static|_next/image|favicon.ico|.*\\.[a-zA-Z0-9]+$).*)",
  ],
};
