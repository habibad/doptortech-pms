import { z } from "zod";
import { DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE } from "@/lib/constants";
import { ValidationError } from "@/lib/errors";
import type { ApiErrorDetail } from "@/types";

export const nonEmptyStringSchema = z.string().trim().min(1, "Value cannot be empty.");

export const emailSchema = z.string().trim().email("Must be a valid email address.").toLowerCase();

export const idSchema = z
  .string()
  .trim()
  .min(1, "Identifier is required.")
  .max(128, "Identifier is too long.");

export const uuidSchema = z.string().trim().uuid("Identifier must be a valid UUID.");

export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).default(DEFAULT_PAGE_SIZE),
});

export const dateRangeSchema = z
  .object({
    from: z.coerce.date(),
    to: z.coerce.date(),
  })
  .refine((data) => data.from <= data.to, {
    message: "Start date must be on or before end date.",
    path: ["to"],
  });

export type ValidationResult<T> =
  { success: true; data: T } | { success: false; error: ValidationError };

/**
 * Formats Zod validation issues into structured field-level error details.
 */
export function formatZodErrors(error: z.ZodError): ApiErrorDetail[] {
  return error.issues.map((issue) => ({
    field: issue.path.length > 0 ? issue.path.join(".") : undefined,
    message: issue.message,
  }));
}

/**
 * Safely parses unknown input against a Zod schema, returning a typed ValidationError on failure.
 */
export function parseWithSchema<TSchema extends z.ZodType>(
  schema: TSchema,
  input: unknown,
): ValidationResult<z.infer<TSchema>> {
  const result = schema.safeParse(input);

  if (!result.success) {
    return {
      success: false,
      error: new ValidationError("Validation failed", formatZodErrors(result.error)),
    };
  }

  return {
    success: true,
    data: result.data,
  };
}

/**
 * Parses unknown input against a Zod schema and throws ValidationError when invalid.
 */
export function parseOrThrow<TSchema extends z.ZodType>(
  schema: TSchema,
  input: unknown,
): z.infer<TSchema> {
  const result = parseWithSchema(schema, input);

  if (!result.success) {
    throw result.error;
  }

  return result.data;
}
