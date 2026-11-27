import type { z } from "zod";

import { ERROR_MESSAGES } from "@/constants/messages";
import type { PermissionKey } from "@/constants/permissions";
import { assertPermission, requireActor } from "@/lib/authorization";
import { AppError, ERROR_CODES, type FieldError } from "@/lib/errors";
import { failure, success, type ActionResult } from "@/types/api";
import type { ActorContext } from "@/types/session";

import { getActor } from "./session";

function validationFailure(error: z.ZodError) {
  const errors: FieldError[] = error.issues.map((issue) => ({
    field: issue.path.map((segment) => String(segment)).join(".") || "root",
    message: issue.message,
  }));
  return failure(ERROR_MESSAGES.VALIDATION, ERROR_CODES.VALIDATION, errors);
}

function errorResult(error: unknown) {
  if (error instanceof AppError) {
    if (error.internalDetail) console.warn(`[action] ${error.code}: ${error.internalDetail}`);
    return failure(error.message, error.code, error.fieldErrors);
  }
  // Duplicate key from a unique index.
  if (typeof error === "object" && error !== null && (error as { code?: number }).code === 11000) {
    return failure(ERROR_MESSAGES.CONFLICT, ERROR_CODES.CONFLICT);
  }
  console.error("[action] unexpected error", error);
  return failure(ERROR_MESSAGES.GENERIC, ERROR_CODES.INTERNAL);
}

/**
 * Wraps a server action: validates input with the form's zod schema, resolves the
 * signed-in actor, checks permissions, and turns thrown errors into the standard
 * ActionResult envelope. Pass `permission: null` for any signed-in user.
 */
export function protectedAction<TSchema extends z.ZodType, TOutput>(
  schema: TSchema,
  successMessage: string,
  permission: PermissionKey | readonly PermissionKey[] | null,
  handler: (input: z.output<TSchema>, actor: ActorContext) => Promise<TOutput>,
): (raw: z.input<TSchema>) => Promise<ActionResult<TOutput>> {
  return async (raw) => {
    const parsed = schema.safeParse(raw);
    if (!parsed.success) return validationFailure(parsed.error);
    try {
      const actor = await getActor();
      const allowed = permission ? assertPermission(actor, permission) : requireActor(actor);
      return success(await handler(parsed.data as z.output<TSchema>, allowed), successMessage);
    } catch (error) {
      return errorResult(error);
    }
  };
}

/** Same envelope for actions used before sign-in (login, password reset). */
export function publicAction<TSchema extends z.ZodType, TOutput>(
  schema: TSchema,
  successMessage: string,
  handler: (input: z.output<TSchema>) => Promise<TOutput>,
): (raw: z.input<TSchema>) => Promise<ActionResult<TOutput>> {
  return async (raw) => {
    const parsed = schema.safeParse(raw);
    if (!parsed.success) return validationFailure(parsed.error);
    try {
      return success(await handler(parsed.data as z.output<TSchema>), successMessage);
    } catch (error) {
      return errorResult(error);
    }
  };
}
