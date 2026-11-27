import { isTemporaryPasswordExpired } from "@/constants/auth";
import { ERROR_MESSAGES } from "@/constants/messages";
import { DEFAULT_PASSWORD_POLICY, findPasswordPolicyViolation, getPasswordPolicyRules } from "@/constants/password-policy";
import { ROUTES } from "@/constants/routes";
import { NotFoundError, UnauthorizedError, ValidationError } from "@/lib/errors";
import { normalizeCode, normalizeEmail } from "@/lib/normalize";
import type { ActorContext } from "@/types/session";
import type { ChangePasswordInput, ResetPasswordInput, SignInInput } from "@/validations/auth";

import { audit } from "../audit";
import { hashPassword, newToken, sha256, verifyPassword } from "../crypto";
import { db } from "../db";
import type { UserDoc } from "../models";
import { emailLayout, escapeHtml, sendMail } from "../mail";
import { endAllSessions, endSession, startSession } from "../session";

const MAX_FAILED_LOGINS = 5;
const LOCK_MINUTES = 15;
const RESET_LINK_MINUTES = 60;
const appUrl = () => process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
const who = (u: UserDoc) => ({ name: `${u.firstName} ${u.lastName}`, email: u.email, publicId: u.publicId });

async function assertPasswordPolicy(password: string, field: string) {
  const org = await (await db()).organization.findOne({});
  const message = findPasswordPolicyViolation(password, getPasswordPolicyRules(org?.passwordPolicy ?? DEFAULT_PASSWORD_POLICY));
  if (message) throw new ValidationError(ERROR_MESSAGES.VALIDATION, { fieldErrors: [{ field, message }] });
}

const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Email (or employee code) + password sign-in with lockout after repeated
 * failures and the organisation's inactivity policy.
 */
export async function signIn(input: SignInInput) {
  const col = await db();
  const identifier = input.email.trim();
  // Accounts are created against the email address. An employee code still works,
  // matched without case or separators so "EMP0001" and "emp0001" are the same person.
  const user = await col.users.findOne(
    identifier.includes("@")
      ? { email: normalizeEmail(identifier) }
      : { employeeCode: { $regex: `^${escapeRegex(normalizeCode(identifier))}$`, $options: "i" } },
  );
  const fail = async (message: string = ERROR_MESSAGES.INVALID_CREDENTIALS) => {
    await audit(null, "LOGIN_FAILED", "User", user?.publicId ?? null, `Failed sign-in for ${identifier}`, user ? who(user) : undefined);
    throw new UnauthorizedError(message);
  };

  if (!user) {
    await verifyPassword(input.password, "scrypt$AAAAAAAAAAAAAAAAAAAAAA$AAAA"); // keep timing similar for unknown accounts
    return fail();
  }
  if (user.lockedUntil && user.lockedUntil > new Date()) return fail(ERROR_MESSAGES.RATE_LIMITED);
  if (!(await verifyPassword(input.password, user.passwordHash))) {
    const failed = user.failedLoginCount + 1;
    await col.users.updateOne({ publicId: user.publicId }, { $set: { failedLoginCount: failed, lockedUntil: failed >= MAX_FAILED_LOGINS ? new Date(Date.now() + LOCK_MINUTES * 60_000) : null } });
    return fail();
  }
  if (user.status !== "ACTIVE") return fail(ERROR_MESSAGES.ACCOUNT_INACTIVE);

  const [org, role] = await Promise.all([col.organization.findOne({}), col.roles.findOne({ publicId: user.rolePublicId })]);
  const days = org?.inactivityDeactivateAfterDays;
  const lastSeen = user.lastLoginAt ?? user.createdAt;
  if (days && !role?.isSuperAdmin && Date.now() - lastSeen.getTime() > days * 86_400_000) {
    await col.users.updateOne({ publicId: user.publicId }, { $set: { status: "INACTIVE", updatedAt: new Date() } });
    await audit(null, "DEACTIVATE", "User", user.publicId, `Deactivated after ${days} days without sign-in`, who(user));
    return fail(ERROR_MESSAGES.ACCOUNT_INACTIVE);
  }
  if (role?.status !== "ACTIVE") return fail(ERROR_MESSAGES.ACCOUNT_INACTIVE);

  if (isTemporaryPasswordExpired(user.mustChangePassword, user.temporaryPasswordExpiresAt)) {
    return fail(ERROR_MESSAGES.TEMPORARY_PASSWORD_EXPIRED);
  }
  await col.users.updateOne({ publicId: user.publicId }, { $set: { failedLoginCount: 0, lockedUntil: null, lastLoginAt: new Date() } });
  await startSession(user.publicId);
  await audit(null, "LOGIN", "User", user.publicId, "Signed in", who(user));
  return {
    requiresTwoFactor: false,
    mustChangePassword: user.mustChangePassword,
    redirectTo: (user.mustChangePassword ? ROUTES.CHANGE_PASSWORD : ROUTES.DASHBOARD) as string,
  };
}

export async function signOut(actor: ActorContext | null) {
  await endSession();
  if (actor) await audit(actor, "LOGOUT", "User", actor.user.publicId, "Signed out");
  return { redirectTo: ROUTES.LOGIN as string };
}

export async function changePassword(actor: ActorContext, input: ChangePasswordInput) {
  const col = await db();
  const user = await col.users.findOne({ publicId: actor.user.publicId });
  if (!user) throw new NotFoundError();
  if (!(await verifyPassword(input.currentPassword, user.passwordHash))) {
    throw new ValidationError(ERROR_MESSAGES.VALIDATION, { fieldErrors: [{ field: "currentPassword", message: "Your current password is incorrect." }] });
  }
  await assertPasswordPolicy(input.newPassword, "newPassword");
  await col.users.updateOne({ publicId: user.publicId }, { $set: { passwordHash: await hashPassword(input.newPassword), mustChangePassword: false, temporaryPasswordExpiresAt: null, updatedAt: new Date() } });
  await audit(actor, "PASSWORD_CHANGED", "User", user.publicId, "Changed own password");
  return { redirectTo: ROUTES.DASHBOARD as string };
}

/**
 * Creates a one-hour reset link and emails it to the user. Returns whether the
 * email was accepted by the SMTP server. Without SMTP the link is written to the
 * server log instead.
 */
export async function createPasswordResetLink(user: UserDoc): Promise<{ link: string; delivered: boolean }> {
  const token = newToken();
  const now = new Date();
  await (await db()).passwordResets.insertOne({ tokenHash: sha256(token), userPublicId: user.publicId, createdAt: now, expiresAt: new Date(now.getTime() + RESET_LINK_MINUTES * 60_000), usedAt: null });
  const link = `${appUrl()}${ROUTES.RESET_PASSWORD}?token=${token}`;
  const delivered = await sendMail({
    to: user.email,
    subject: "Reset your password",
    text: `Hello ${user.firstName},

Use this link to set a new password (valid for ${RESET_LINK_MINUTES} minutes):
${link}

If you did not ask for this, you can ignore this email.`,
    html: emailLayout(
      "Reset your password",
      [`Hello ${escapeHtml(user.firstName)},`, `Use the button below to set a new password. The link is valid for ${RESET_LINK_MINUTES} minutes and can be used once.`],
      { label: "Set a new password", href: link },
      "If you did not ask for a password reset, you can ignore this email — your password stays the same.",
    ),
  });
  if (!delivered) console.warn(`[auth] Password reset link for ${user.email} (valid ${RESET_LINK_MINUTES} min): ${link}`);
  return { link, delivered };
}

/** Always reports success so the form does not reveal which emails have accounts. */
export async function forgotPassword(email: string): Promise<null> {
  const user = await (await db()).users.findOne({ email: email.toLowerCase(), status: "ACTIVE" });
  if (user) {
    await createPasswordResetLink(user);
    await audit(null, "PASSWORD_RESET_REQUESTED", "User", user.publicId, "Requested a password reset", who(user));
  }
  return null;
}

export async function resetPassword(input: ResetPasswordInput) {
  const col = await db();
  const reset = await col.passwordResets.findOne({ tokenHash: sha256(input.token), usedAt: null, expiresAt: { $gt: new Date() } });
  const user = reset ? await col.users.findOne({ publicId: reset.userPublicId, status: "ACTIVE" }) : null;
  if (!reset || !user) throw new ValidationError(ERROR_MESSAGES.PASSWORD_RESET_INVALID);
  await assertPasswordPolicy(input.newPassword, "newPassword");
  await col.users.updateOne({ publicId: user.publicId }, { $set: { passwordHash: await hashPassword(input.newPassword), mustChangePassword: false, temporaryPasswordExpiresAt: null, failedLoginCount: 0, lockedUntil: null, updatedAt: new Date() } });
  await endAllSessions(user.publicId);
  await audit(null, "PASSWORD_RESET_COMPLETED", "User", user.publicId, "Reset password with an emailed link", who(user));
  return { redirectTo: ROUTES.LOGIN as string };
}
