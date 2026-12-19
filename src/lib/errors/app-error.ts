import type { ApiErrorDetail } from "@/types";

export class AppError extends Error {
  readonly code: string;
  readonly statusCode: number;
  readonly details?: ApiErrorDetail[];
  readonly isOperational: boolean;

  constructor(options: {
    message: string;
    name?: string;
    code?: string;
    statusCode?: number;
    details?: ApiErrorDetail[];
    isOperational?: boolean;
    cause?: unknown;
  }) {
    super(options.message, { cause: options.cause });
    this.name = options.name ?? (new.target.name || "AppError");
    this.code = options.code ?? "INTERNAL_ERROR";
    this.statusCode = options.statusCode ?? 500;
    this.details = options.details;
    this.isOperational = options.isOperational ?? true;
  }
}

export class BadRequestError extends AppError {
  constructor(message = "Bad request", details?: ApiErrorDetail[]) {
    super({ message, name: "BadRequestError", code: "BAD_REQUEST", statusCode: 400, details });
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = "Authentication required") {
    super({ message, name: "UnauthorizedError", code: "UNAUTHORIZED", statusCode: 401 });
  }
}

export class ForbiddenError extends AppError {
  constructor(message = "You do not have permission to perform this action") {
    super({ message, name: "ForbiddenError", code: "FORBIDDEN", statusCode: 403 });
  }
}

export class NotFoundError extends AppError {
  constructor(message = "Requested resource was not found") {
    super({ message, name: "NotFoundError", code: "NOT_FOUND", statusCode: 404 });
  }
}

export class ConflictError extends AppError {
  constructor(message = "Resource conflict") {
    super({ message, name: "ConflictError", code: "CONFLICT", statusCode: 409 });
  }
}

export class TooManyRequestsError extends AppError {
  readonly retryAfterSeconds?: number;

  constructor(
    message = "Too many attempts. Please try again later.",
    retryAfterSeconds?: number,
  ) {
    super({ message, name: "TooManyRequestsError", code: "RATE_LIMIT_EXCEEDED", statusCode: 429 });
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export class ValidationError extends AppError {
  constructor(message = "Validation failed", details?: ApiErrorDetail[]) {
    super({ message, name: "ValidationError", code: "VALIDATION_ERROR", statusCode: 422, details });
  }
}

export class ServiceUnavailableError extends AppError {
  constructor(message = "Service is temporarily unavailable") {
    super({ message, name: "ServiceUnavailableError", code: "SERVICE_UNAVAILABLE", statusCode: 503 });
  }
}

export interface SafeErrorPayload {
  statusCode: number;
  code: string;
  message: string;
  details?: ApiErrorDetail[];
}

/**
 * Maps unknown errors into safe, client-facing payloads without leaking stack traces or internals.
 */
export function toSafeErrorPayload(error: unknown): SafeErrorPayload {
  if (error instanceof AppError && error.isOperational) {
    return {
      statusCode: error.statusCode,
      code: error.code,
      message: error.message,
      details: error.details,
    };
  }

  return {
    statusCode: 500,
    code: "INTERNAL_SERVER_ERROR",
    message: "An unexpected error occurred. Please try again later.",
  };
}

export interface LogServerErrorMeta {
  context?: string;
  requestId?: string;
  method?: string;
  path?: string;
}

export interface StructuredErrorLogEntry {
  timestamp: string;
  level: "error";
  context: string;
  requestId?: string;
  errorName: string;
  code: string;
  statusCode: number;
  message: string;
  method?: string;
  path?: string;
}

function scrubSensitiveLogText(raw: string): string {
  return raw
    .replace(
      /\b(postgres(?:ql)?):\/\/([^:\s/@]+):([^@\s/]+)@/gi,
      "$1://$2:[REDACTED]@",
    )
    .replace(
      /\b(password|passwd|pass|secret|token|cookie|set-cookie|authorization|api[-_]?key)\s*[:=]\s*\S+/gi,
      "$1=[REDACTED]",
    )
    .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, "Bearer [REDACTED]")
    .replace(/[\r\n]+/g, " ")
    .trim()
    .slice(0, 500);
}

export function buildStructuredErrorLogEntry(
  error: unknown,
  contextOrMeta?: string | LogServerErrorMeta,
): StructuredErrorLogEntry {
  const meta: LogServerErrorMeta =
    typeof contextOrMeta === "string"
      ? { context: contextOrMeta }
      : (contextOrMeta ?? {});

  const isAppErr = error instanceof AppError;
  const errorName = error instanceof Error ? error.name : "NonErrorFailure";
  const code = isAppErr ? error.code : "INTERNAL_SERVER_ERROR";
  const statusCode = isAppErr ? error.statusCode : 500;
  const rawMessage =
    error instanceof Error ? error.message : "Non-error failure encountered.";

  return {
    timestamp: new Date().toISOString(),
    level: "error",
    context: meta.context ?? "server-error",
    ...(meta.requestId ? { requestId: meta.requestId } : {}),
    errorName,
    code,
    statusCode,
    message: scrubSensitiveLogText(rawMessage) || "Unhandled server error.",
    ...(meta.method ? { method: meta.method } : {}),
    ...(meta.path ? { path: meta.path } : {}),
  };
}

/**
 * Logs structured, redacted server errors without exposing credentials, tokens, cookies, or stack trace spam.
 */
export function logServerError(
  error: unknown,
  contextOrMeta?: string | LogServerErrorMeta,
): void {
  const entry = buildStructuredErrorLogEntry(error, contextOrMeta);
  console.error(JSON.stringify(entry));
}
