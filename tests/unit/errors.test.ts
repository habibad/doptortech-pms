import { describe, expect, it } from "vitest";
import { AppError, ValidationError, toSafeErrorPayload } from "@/lib/errors";

describe("error handling utilities", () => {
  it("preserves operational AppError payloads", () => {
    const error = new ValidationError("Invalid input", [
      { field: "email", message: "Must be valid" },
    ]);

    expect(toSafeErrorPayload(error)).toEqual({
      statusCode: 422,
      code: "VALIDATION_ERROR",
      message: "Invalid input",
      details: [{ field: "email", message: "Must be valid" }],
    });
  });

  it("masks unexpected internal errors and stack details", () => {
    const internal = new Error("postgres password authentication failed for secret_user");
    const nonOperational = new AppError({
      message: "Internal DB trace",
      isOperational: false,
    });

    expect(toSafeErrorPayload(internal)).toEqual({
      statusCode: 500,
      code: "INTERNAL_SERVER_ERROR",
      message: "An unexpected error occurred. Please try again later.",
    });

    expect(toSafeErrorPayload(nonOperational).statusCode).toBe(500);
    expect(toSafeErrorPayload(nonOperational).message).not.toContain("Internal DB trace");
  });
});
