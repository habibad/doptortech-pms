import "server-only";
import { NextResponse } from "next/server";
import { BadRequestError } from "@/lib/errors";

/**
 * Parses a JSON HTTP request body safely, throwing BadRequestError on malformed JSON.
 */
export async function parseJsonBody(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    throw new BadRequestError("Invalid JSON request body.");
  }
}

/**
 * Sets standard non-cacheable headers on sensitive authentication responses.
 */
export function withNoStoreHeaders(response: NextResponse): NextResponse {
  response.headers.set("Cache-Control", "no-store, no-cache, must-revalidate, private");
  response.headers.set("Pragma", "no-cache");
  return response;
}
