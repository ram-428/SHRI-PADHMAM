import { z } from "zod";

import { SUCCESS_MESSAGES } from "@/constants/messages";
import { ROUTES } from "@/constants/routes";
import { mockAction } from "@/mocks/action";
import { MOCK_LOGIN_CHALLENGE, MOCK_TWO_FACTOR_STATUS } from "@/mocks/data";
import type { AuthenticatorEnrollmentStart } from "@/types/two-factor";
import {
  confirmAuthenticatorEnrollmentSchema,
  confirmEmailOtpEnrollmentSchema,
  confirmSmsOtpEnrollmentSchema,
  disableTwoFactorMethodSchema,
  resendLoginTwoFactorSchema,
  switchLoginTwoFactorMethodSchema,
  verifyLoginTwoFactorSchema,
} from "@/validations/two-factor";

const emptyInputSchema = z.object({}).default({});

/** A 1x1 transparent PNG, standing in for the enrollment QR code. */
const PLACEHOLDER_QR =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";

const codeSent = SUCCESS_MESSAGES.TWO_FACTOR_CODE_SENT;

export const cancelLoginTwoFactorAction = mockAction(emptyInputSchema, "OK", () => ({
  redirectTo: ROUTES.LOGIN as string,
}));

export const verifyLoginTwoFactorAction = mockAction(
  verifyLoginTwoFactorSchema,
  SUCCESS_MESSAGES.TWO_FACTOR_VERIFIED,
  () => ({ redirectTo: ROUTES.DASHBOARD as string }),
);

export const switchLoginTwoFactorMethodAction = mockAction(
  switchLoginTwoFactorMethodSchema,
  "OK",
  (input) => ({ ...MOCK_LOGIN_CHALLENGE, method: input.method }),
);

export const resendLoginTwoFactorEmailAction = mockAction(
  resendLoginTwoFactorSchema,
  codeSent,
  () => ({ ...MOCK_LOGIN_CHALLENGE, method: "EMAIL" as const }),
);

export const resendLoginTwoFactorSmsAction = mockAction(
  resendLoginTwoFactorSchema,
  codeSent,
  () => ({ ...MOCK_LOGIN_CHALLENGE, method: "SMS" as const }),
);

export const getTwoFactorStatusAction = mockAction(
  emptyInputSchema,
  "OK",
  () => MOCK_TWO_FACTOR_STATUS,
);

export const requestEnableEmailOtpAction = mockAction(emptyInputSchema, codeSent, () => null);

export const confirmEnableEmailOtpAction = mockAction(
  confirmEmailOtpEnrollmentSchema,
  SUCCESS_MESSAGES.TWO_FACTOR_EMAIL_ENABLED,
  () => null,
);

export const requestEnableSmsOtpAction = mockAction(emptyInputSchema, codeSent, () => null);

export const confirmEnableSmsOtpAction = mockAction(
  confirmSmsOtpEnrollmentSchema,
  SUCCESS_MESSAGES.TWO_FACTOR_SMS_ENABLED,
  () => null,
);

export const beginAuthenticatorEnrollmentAction = mockAction(
  emptyInputSchema,
  "OK",
  (): AuthenticatorEnrollmentStart => ({
    challengePublicId: "challenge-authenticator-demo",
    qrDataUrl: PLACEHOLDER_QR,
    manualSecret: "JBSWY3DPEHPK3PXP",
  }),
);

export const confirmAuthenticatorEnrollmentAction = mockAction(
  confirmAuthenticatorEnrollmentSchema,
  SUCCESS_MESSAGES.TWO_FACTOR_AUTHENTICATOR_ENABLED,
  () => null,
);

export const requestDisableEmailOtpAction = mockAction(emptyInputSchema, codeSent, () => null);

export const disableEmailOtpAction = mockAction(
  disableTwoFactorMethodSchema,
  SUCCESS_MESSAGES.TWO_FACTOR_EMAIL_DISABLED,
  () => null,
);

export const requestDisableSmsOtpAction = mockAction(emptyInputSchema, codeSent, () => null);

export const disableSmsOtpAction = mockAction(
  disableTwoFactorMethodSchema,
  SUCCESS_MESSAGES.TWO_FACTOR_SMS_DISABLED,
  () => null,
);

export const requestDisableAuthenticatorAction = mockAction(
  emptyInputSchema,
  codeSent,
  () => null,
);

export const disableAuthenticatorAction = mockAction(
  disableTwoFactorMethodSchema,
  SUCCESS_MESSAGES.TWO_FACTOR_AUTHENTICATOR_DISABLED,
  () => null,
);
