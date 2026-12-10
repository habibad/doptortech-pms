import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { getAuthEnv } from "@/lib/env";

const PUBLIC_AUTH_ROUTES = new Set(["/login", "/forgot-password", "/reset-password"]);

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  if (PUBLIC_AUTH_ROUTES.has(pathname)) {
    return NextResponse.next();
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
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    // Exclude API routes, Next static/image internals, favicon, and direct public file extensions.
    "/((?!api|_next/static|_next/image|favicon.ico|.*\\.[a-zA-Z0-9]+$).*)",
  ],
};
