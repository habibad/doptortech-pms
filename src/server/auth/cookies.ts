import "server-only";
import { cookies } from "next/headers";
import type { NextResponse } from "next/server";
import { getAuthEnv } from "@/lib/env.server";

export function buildSessionCookieOptions(expiresAt?: Date) {
  const authEnv = getAuthEnv();

  return {
    httpOnly: true,
    sameSite: "lax" as const,
    path: "/",
    secure: authEnv.cookieSecure,
    ...(expiresAt ? { expires: expiresAt } : {}),
  };
}

export function setSessionCookieOnResponse(
  response: NextResponse,
  rawToken: string,
  expiresAt: Date,
): void {
  const authEnv = getAuthEnv();
  response.cookies.set(authEnv.cookieName, rawToken, buildSessionCookieOptions(expiresAt));
}

export function clearSessionCookieOnResponse(response: NextResponse): void {
  const authEnv = getAuthEnv();
  response.cookies.set(authEnv.cookieName, "", {
    ...buildSessionCookieOptions(new Date(0)),
    maxAge: 0,
  });
}

export async function readSessionCookieFromHeaders(): Promise<string | null> {
  const authEnv = getAuthEnv();
  const cookieStore = await cookies();
  const value = cookieStore.get(authEnv.cookieName)?.value?.trim();
  return value ? value : null;
}

export function getConfiguredSessionCookieName(): string {
  return getAuthEnv().cookieName;
}
