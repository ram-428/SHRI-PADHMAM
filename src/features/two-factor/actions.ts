import { ROUTES } from "@/constants/routes";
import { ERROR_CODES } from "@/lib/errors";
import { failure, success, type ActionResult } from "@/types/api";
import type { AuthenticatorEnrollmentStart, LoginTwoFactorChallenge, TwoFactorStatus } from "@/types/two-factor";

/**
 * Two-factor sign-in is not connected to the backend yet. Every action refuses
 * honestly instead of pretending a code was sent or a method was turned on.
 */
const MESSAGE = "Two-factor sign-in is not available yet. It will be enabled in a later release.";

function unavailable<T>() {
  return async (_input?: unknown): Promise<ActionResult<T>> => {
    void _input;
    return failure(MESSAGE, ERROR_CODES.FORBIDDEN);
  };
}

/** Leaving the verification page always goes back to sign-in. */
export async function cancelLoginTwoFactorAction(_input?: unknown): Promise<ActionResult<{ redirectTo: string }>> {
  void _input;
  return success({ redirectTo: ROUTES.LOGIN as string }, "OK");
}

export const verifyLoginTwoFactorAction = unavailable<{ redirectTo: string }>();
export const switchLoginTwoFactorMethodAction = unavailable<LoginTwoFactorChallenge>();
export const resendLoginTwoFactorEmailAction = unavailable<LoginTwoFactorChallenge>();
export const resendLoginTwoFactorSmsAction = unavailable<LoginTwoFactorChallenge>();
export const getTwoFactorStatusAction = unavailable<TwoFactorStatus>();

export const requestEnableEmailOtpAction = unavailable<null>();
export const confirmEnableEmailOtpAction = unavailable<null>();
export const requestEnableSmsOtpAction = unavailable<null>();
export const confirmEnableSmsOtpAction = unavailable<null>();
export const beginAuthenticatorEnrollmentAction = unavailable<AuthenticatorEnrollmentStart>();
export const confirmAuthenticatorEnrollmentAction = unavailable<null>();

export const requestDisableEmailOtpAction = unavailable<null>();
export const disableEmailOtpAction = unavailable<null>();
export const requestDisableSmsOtpAction = unavailable<null>();
export const disableSmsOtpAction = unavailable<null>();
export const requestDisableAuthenticatorAction = unavailable<null>();
export const disableAuthenticatorAction = unavailable<null>();
