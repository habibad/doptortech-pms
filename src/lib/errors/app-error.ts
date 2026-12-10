import type { ApiErrorDetail } from "@/types";

export class AppError extends Error {
  readonly code: string;
  readonly statusCode: number;
  readonly details?: ApiErrorDetail[];
  readonly isOperational: boolean;

  constructor(options: {
    message: string;
    code?: string;
    statusCode?: number;
    details?: ApiErrorDetail[];
    isOperational?: boolean;
    cause?: unknown;
  }) {
    super(options.message, { cause: options.cause });
    this.name = new.target.name;
    this.code = options.code ?? "INTERNAL_ERROR";
    this.statusCode = options.statusCode ?? 500;
    this.details = options.details;
    this.isOperational = options.isOperational ?? true;
  }
}

export class BadRequestError extends AppError {
  constructor(message = "Bad request", details?: ApiErrorDetail[]) {
    super({ message, code: "BAD_REQUEST", statusCode: 400, details });
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = "Authentication required") {
    super({ message, code: "UNAUTHORIZED", statusCode: 401 });
  }
}

export class ForbiddenError extends AppError {
  constructor(message = "You do not have permission to perform this action") {
    super({ message, code: "FORBIDDEN", statusCode: 403 });
  }
}

export class NotFoundError extends AppError {
  constructor(message = "Requested resource was not found") {
    super({ message, code: "NOT_FOUND", statusCode: 404 });
  }
}

export class ConflictError extends AppError {
  constructor(message = "Resource conflict") {
    super({ message, code: "CONFLICT", statusCode: 409 });
  }
}

export class TooManyRequestsError extends AppError {
  readonly retryAfterSeconds?: number;

  constructor(
    message = "Too many attempts. Please try again later.",
    retryAfterSeconds?: number,
  ) {
    super({ message, code: "RATE_LIMIT_EXCEEDED", statusCode: 429 });
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export class ValidationError extends AppError {
  constructor(message = "Validation failed", details?: ApiErrorDetail[]) {
    super({ message, code: "VALIDATION_ERROR", statusCode: 422, details });
  }
}

export class ServiceUnavailableError extends AppError {
  constructor(message = "Service is temporarily unavailable") {
    super({ message, code: "SERVICE_UNAVAILABLE", statusCode: 503 });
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

/**
 * Logs errors on the server without exposing sensitive configuration or stack traces to clients.
 */
export function logServerError(error: unknown, context?: string): void {
  const prefix = context ? `[${context}]` : "[server-error]";

  if (error instanceof Error) {
    console.error(`${prefix} ${error.name}: ${error.message}`);
    return;
  }

  console.error(`${prefix} Non-error failure encountered.`);
}
