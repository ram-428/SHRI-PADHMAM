"use server";

import type { z } from "zod";

import { SUCCESS_MESSAGES } from "@/constants/messages";
import { PERMISSIONS } from "@/constants/permissions";
import { protectedAction } from "@/server/action";
import { setCompanyLogo, updateOrganization, updatePasswordPolicy, updateSecurityPolicy } from "@/server/services/settings";
import {
  emptyCompanyLogoInputSchema,
  updateOrganizationSettingsSchema,
  updatePasswordPolicySchema,
  updateSecurityPolicySchema,
  uploadCompanyLogoSchema,
} from "@/validations/settings";

const orgImpl = protectedAction(updateOrganizationSettingsSchema, SUCCESS_MESSAGES.UPDATED, PERMISSIONS.MASTER.companies.EDIT, (input, actor) => updateOrganization(actor, input));
const logoImpl = protectedAction(uploadCompanyLogoSchema, SUCCESS_MESSAGES.LOGO_UPDATED, PERMISSIONS.MASTER.companies.EDIT, (input, actor) => setCompanyLogo(actor, input.file));
const removeLogoImpl = protectedAction(emptyCompanyLogoInputSchema, SUCCESS_MESSAGES.LOGO_REMOVED, PERMISSIONS.MASTER.companies.EDIT, (_input, actor) => setCompanyLogo(actor, null));
const securityImpl = protectedAction(updateSecurityPolicySchema, SUCCESS_MESSAGES.SECURITY_POLICY_UPDATED, PERMISSIONS.SECURITY.EDIT, (input, actor) => updateSecurityPolicy(actor, input));
const passwordImpl = protectedAction(updatePasswordPolicySchema, SUCCESS_MESSAGES.PASSWORD_POLICY_UPDATED, PERMISSIONS.SECURITY.EDIT, (input, actor) => updatePasswordPolicy(actor, input));

export async function updateOrganizationSettingsAction(input: z.input<typeof updateOrganizationSettingsSchema>) {
  return orgImpl(input);
}
export async function uploadCompanyLogoAction(input: z.input<typeof uploadCompanyLogoSchema>) {
  return logoImpl(input);
}
export async function removeCompanyLogoAction(input: z.input<typeof emptyCompanyLogoInputSchema>) {
  return removeLogoImpl(input);
}
export async function updateSecurityPolicyAction(input: z.input<typeof updateSecurityPolicySchema>) {
  return securityImpl(input);
}
export async function updatePasswordPolicyAction(input: z.input<typeof updatePasswordPolicySchema>) {
  return passwordImpl(input);
}
