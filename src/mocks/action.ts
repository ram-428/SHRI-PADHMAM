import type { z } from "zod";

import { ERROR_MESSAGES } from "@/constants/messages";
import { ERROR_CODES, type FieldError } from "@/lib/errors";
import { failure, success, type ActionResult } from "@/types/api";

/**
 * Stand-in for the former server-action wrapper. It still validates input against
 * the form schema so field errors behave, then reports success without saving
 * anything — there is no backend behind these actions.
 */
export function mockAction<TSchema extends z.ZodType, TOutput>(
  schema: TSchema,
  successMessage: string,
  produce: (input: z.output<TSchema>) => TOutput,
): (raw: z.input<TSchema>) => Promise<ActionResult<TOutput>> {
  return async (raw) => {
    const parsed = schema.safeParse(raw);

    if (!parsed.success) {
      const errors: FieldError[] = parsed.error.issues.map((issue) => ({
        field: issue.path.map((segment) => String(segment)).join(".") || "root",
        message: issue.message,
      }));
      return failure(ERROR_MESSAGES.VALIDATION, ERROR_CODES.VALIDATION, errors);
    }

    return success(produce(parsed.data as z.output<TSchema>), successMessage);
  };
}
