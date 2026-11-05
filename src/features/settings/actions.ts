import { SUCCESS_MESSAGES } from "@/constants/messages";
import { mockAction } from "@/mocks/action";
import {
  emptyCompanyLogoInputSchema,
  updateOrganizationSettingsSchema,
  updatePasswordPolicySchema,
  updateSecurityPolicySchema,
  uploadCompanyLogoSchema,
} from "@/validations/settings";

export const updateOrganizationSettingsAction = mockAction(
  updateOrganizationSettingsSchema,
  SUCCESS_MESSAGES.UPDATED,
  () => null,
);

export const uploadCompanyLogoAction = mockAction(
  uploadCompanyLogoSchema,
  SUCCESS_MESSAGES.LOGO_UPDATED,
  (input) => ({ logoUrl: URL.createObjectURL(input.file) }),
);

export const removeCompanyLogoAction = mockAction(
  emptyCompanyLogoInputSchema,
  SUCCESS_MESSAGES.LOGO_REMOVED,
  () => ({ logoUrl: null }),
);

export const updateSecurityPolicyAction = mockAction(
  updateSecurityPolicySchema,
  SUCCESS_MESSAGES.SECURITY_POLICY_UPDATED,
  (input) => input,
);

export const updatePasswordPolicyAction = mockAction(
  updatePasswordPolicySchema,
  SUCCESS_MESSAGES.PASSWORD_POLICY_UPDATED,
  (input) => input,
);
