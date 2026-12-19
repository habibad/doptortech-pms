import { NextResponse } from "next/server";
import { TooManyRequestsError, logServerError, toSafeErrorPayload } from "@/lib/errors";
import { generateCorrelationId } from "@/lib/utils";
import type { ApiErrorResponse, ApiSuccessResponse } from "@/types";

/**
 * Builds a standardized typed API success envelope.
 */
export function createApiSuccess<T>(
  data: T,
  requestId = generateCorrelationId(),
): ApiSuccessResponse<T> {
  return {
    success: true,
    data,
    meta: {
      timestamp: new Date().toISOString(),
      requestId,
    },
  };
}

/**
 * Builds a standardized typed API error envelope from an unknown failure without exposing internals.
 */
export function createApiError(
  error: unknown,
  requestId = generateCorrelationId(),
): { statusCode: number; body: ApiErrorResponse } {
  const safe = toSafeErrorPayload(error);

  return {
    statusCode: safe.statusCode,
    body: {
      success: false,
      error: {
        code: safe.code,
        message: safe.message,
        ...(safe.details ? { details: safe.details } : {}),
      },
      meta: {
        timestamp: new Date().toISOString(),
        requestId,
      },
    },
  };
}

/**
 * Returns a NextResponse with a standardized success JSON payload.
 */
export function jsonSuccess<T>(
  data: T,
  status = 200,
  requestId = generateCorrelationId(),
): NextResponse<ApiSuccessResponse<T>> {
  return NextResponse.json(createApiSuccess(data, requestId), {
    status,
    headers: {
      "Cache-Control": "private, no-store",
      Pragma: "no-cache",
      Vary: "Cookie",
    },
  });
}

/**
 * Logs a server error safely and returns a sanitized NextResponse JSON error payload.
 */
export function jsonError(
  error: unknown,
  context?: string,
  requestId = generateCorrelationId(),
): NextResponse<ApiErrorResponse> {
  logServerError(error, { context, requestId });
  const { statusCode, body } = createApiError(error, requestId);
  const headers: Record<string, string> = {
    "Cache-Control": "private, no-store",
    Pragma: "no-cache",
    Vary: "Cookie",
  };
  if (error instanceof TooManyRequestsError && error.retryAfterSeconds !== undefined) {
    headers["Retry-After"] = String(Math.max(1, Math.ceil(error.retryAfterSeconds)));
  }
  return NextResponse.json(body, { status: statusCode, headers });
}
