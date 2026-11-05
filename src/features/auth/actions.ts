"use server";

import { cookies } from "next/headers";
import { z } from "zod";

import { SESSION_COOKIE_NAME } from "@/constants/auth";
import { SUCCESS_MESSAGES } from "@/constants/messages";
import { ROUTES } from "@/constants/routes";
import { mockAction } from "@/mocks/action";
import {
  changePasswordSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
  signInSchema,
} from "@/validations/auth";

const emptyInputSchema = z.object({}).default({});

const SESSION_MAX_AGE_SECONDS = 60 * 60 * 12;

function sessionCookieOptions(maxAge: number) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    path: "/",
    // `__Host-` cookies are ignored unless Secure and Path=/ are both set.
    // The same flags are required to expire one, or the browser keeps it.
    secure: process.env.NODE_ENV === "production",
    maxAge,
  };
}

async function setSessionCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, "1", sessionCookieOptions(SESSION_MAX_AGE_SECONDS));
}

async function clearSessionCookie(): Promise<void> {
  const cookieStore = await cookies();
  const expired = sessionCookieOptions(0);
  cookieStore.set(SESSION_COOKIE_NAME, "", expired);
  // Older live sessions used the non-host name. Expire that too.
  if (SESSION_COOKIE_NAME !== "erp.session") {
    cookieStore.set("erp.session", "", expired);
  }
}

const signIn = mockAction(signInSchema, "Signed in.", () => ({
  requiresTwoFactor: false,
  mustChangePassword: false,
  redirectTo: ROUTES.DASHBOARD as string,
}));

const signOut = mockAction(emptyInputSchema, "Signed out.", () => ({
  redirectTo: ROUTES.LOGIN as string,
}));

const changePassword = mockAction(changePasswordSchema, SUCCESS_MESSAGES.PASSWORD_CHANGED, () => ({
  redirectTo: ROUTES.DASHBOARD as string,
}));

const forgotPassword = mockAction(forgotPasswordSchema, SUCCESS_MESSAGES.PASSWORD_RESET_SENT, () => null);

const resetPassword = mockAction(resetPasswordSchema, SUCCESS_MESSAGES.PASSWORD_RESET, () => ({
  redirectTo: ROUTES.LOGIN as string,
}));

export async function signInAction(input: z.input<typeof signInSchema>) {
  const result = await signIn(input);
  if (result.success) {
    await setSessionCookie();
  }
  return result;
}

export async function signOutAction(input: z.input<typeof emptyInputSchema>) {
  const result = await signOut(input);
  if (result.success) {
    await clearSessionCookie();
  }
  return result;
}

export async function changePasswordAction(input: z.input<typeof changePasswordSchema>) {
  return changePassword(input);
}

export async function forgotPasswordAction(input: z.input<typeof forgotPasswordSchema>) {
  return forgotPassword(input);
}

export async function resetPasswordAction(input: z.input<typeof resetPasswordSchema>) {
  return resetPassword(input);
}
