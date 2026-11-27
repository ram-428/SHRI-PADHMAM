import { DEFAULT_PASSWORD_POLICY } from "@/constants/password-policy";
import { InternalError } from "@/lib/errors";
import { emptyToNull, normalizeCode } from "@/lib/normalize";
import type { CompanyBrand, OrganizationSettings, PasswordPolicySettings, SecurityPolicy } from "@/types/settings";
import type { ActorContext } from "@/types/session";
import type { TwoFactorStatus } from "@/types/two-factor";
import type { UpdateOrganizationSettingsInput, UpdatePasswordPolicyInput, UpdateSecurityPolicyInput } from "@/validations/settings";

import { audit } from "../audit";
import { db } from "../db";
import { deleteFile, fileUrl, saveFile } from "../files";
import type { OrganizationDoc } from "../models";

async function org(): Promise<OrganizationDoc> {
  const doc = await (await db()).organization.findOne({});
  if (!doc) throw new InternalError({ internalDetail: "organization document missing" });
  return doc;
}

export async function getOrganizationSettings(): Promise<OrganizationSettings> {
  const o = await org();
  return {
    publicId: o.publicId,
    name: o.name,
    legalName: o.legalName,
    code: o.code,
    email: o.email,
    phone: o.phone,
    taxId: o.taxId,
    addressLine: o.addressLine,
    city: o.city,
    state: o.state,
    postalCode: o.postalCode,
    country: o.country,
    logoUrl: fileUrl(o.logoFileId),
    status: o.status,
    updatedAt: o.updatedAt.toISOString(),
  };
}

export async function getCompanyBrand(): Promise<CompanyBrand> {
  const o = await org();
  return { name: o.name, logoUrl: fileUrl(o.logoFileId) };
}

export async function getPasswordPolicy(): Promise<PasswordPolicySettings> {
  return { policy: (await org()).passwordPolicy ?? DEFAULT_PASSWORD_POLICY };
}

export async function getSecurityPolicy(): Promise<SecurityPolicy> {
  return { inactivityDeactivateAfterDays: (await org()).inactivityDeactivateAfterDays };
}

export async function updateOrganization(actor: ActorContext, input: UpdateOrganizationSettingsInput): Promise<null> {
  await (await db()).organization.updateOne(
    {},
    {
      $set: {
        name: input.name,
        legalName: emptyToNull(input.legalName),
        code: normalizeCode(input.code),
        email: emptyToNull(input.email),
        phone: emptyToNull(input.phone),
        taxId: emptyToNull(input.taxId),
        addressLine: emptyToNull(input.addressLine),
        city: emptyToNull(input.city),
        state: emptyToNull(input.state),
        postalCode: emptyToNull(input.postalCode),
        country: emptyToNull(input.country),
        updatedAt: new Date(),
      },
    },
  );
  await audit(actor, "UPDATE", "Organization", (await org()).publicId, "Updated company details");
  return null;
}

export async function setCompanyLogo(actor: ActorContext, file: File | null): Promise<{ logoUrl: string | null }> {
  const current = await org();
  const fileId = file ? await saveFile(file) : null;
  await (await db()).organization.updateOne({}, { $set: { logoFileId: fileId, updatedAt: new Date() } });
  await deleteFile(current.logoFileId);
  await audit(actor, "UPDATE", "Organization", current.publicId, file ? "Updated company logo" : "Removed company logo");
  return { logoUrl: fileUrl(fileId) };
}

export async function updateSecurityPolicy(actor: ActorContext, input: UpdateSecurityPolicyInput) {
  await (await db()).organization.updateOne({}, { $set: { inactivityDeactivateAfterDays: input.inactivityDeactivateAfterDays, updatedAt: new Date() } });
  await audit(actor, "UPDATE", "Organization", null, `Inactive-account policy: ${input.inactivityDeactivateAfterDays ?? "off"} days`);
  return input;
}

export async function updatePasswordPolicy(actor: ActorContext, input: UpdatePasswordPolicyInput) {
  await (await db()).organization.updateOne({}, { $set: { passwordPolicy: input.policy, updatedAt: new Date() } });
  await audit(actor, "UPDATE", "Organization", null, `Password policy: ${input.policy}`);
  return input;
}

export async function setAvatar(actor: ActorContext, file: File | null): Promise<{ avatarUrl: string | null }> {
  const col = await db();
  const user = await col.users.findOne({ publicId: actor.user.publicId });
  const fileId = file ? await saveFile(file) : null;
  await col.users.updateOne({ publicId: actor.user.publicId }, { $set: { avatarFileId: fileId, updatedAt: new Date() } });
  await deleteFile(user?.avatarFileId);
  return { avatarUrl: fileUrl(fileId) };
}

/** Two-factor sign-in is not wired to the database yet; every method reports as off. */
export async function getTwoFactorStatus(actor: ActorContext): Promise<TwoFactorStatus> {
  const user = await (await db()).users.findOne({ publicId: actor.user.publicId });
  const phone = user?.phone ?? null;
  return {
    emailOtpEnabled: false,
    smsOtpEnabled: false,
    authenticatorEnabled: false,
    email: actor.user.email,
    phone,
    phoneMasked: phone ? `${phone.slice(0, 3)} ••••• ${phone.slice(-5)}` : null,
  };
}
