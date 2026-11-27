"use server";

import { z } from "zod";

import { SUCCESS_MESSAGES } from "@/constants/messages";
import { protectedAction, publicAction } from "@/server/action";
import { changePassword, forgotPassword, resetPassword, signIn, signOut } from "@/server/services/auth";
import { getActor } from "@/server/session";
import { changePasswordSchema, forgotPasswordSchema, resetPasswordSchema, signInSchema } from "@/validations/auth";

const emptyInputSchema = z.object({}).default({});

const signInImpl = publicAction(signInSchema, "Signed in.", signIn);
const signOutImpl = publicAction(emptyInputSchema, "Signed out.", async () => signOut(await getActor().catch(() => null)));
const changePasswordImpl = protectedAction(changePasswordSchema, SUCCESS_MESSAGES.PASSWORD_CHANGED, null, (input, actor) => changePassword(actor, input));
const forgotPasswordImpl = publicAction(forgotPasswordSchema, SUCCESS_MESSAGES.PASSWORD_RESET_SENT, (input) => forgotPassword(input.email));
const resetPasswordImpl = publicAction(resetPasswordSchema, SUCCESS_MESSAGES.PASSWORD_RESET, resetPassword);

export async function signInAction(input: z.input<typeof signInSchema>) {
  return signInImpl(input);
}

export async function signOutAction(input: z.input<typeof emptyInputSchema>) {
  return signOutImpl(input);
}

export async function changePasswordAction(input: z.input<typeof changePasswordSchema>) {
  return changePasswordImpl(input);
}

export async function forgotPasswordAction(input: z.input<typeof forgotPasswordSchema>) {
  return forgotPasswordImpl(input);
}

export async function resetPasswordAction(input: z.input<typeof resetPasswordSchema>) {
  return resetPasswordImpl(input);
}
