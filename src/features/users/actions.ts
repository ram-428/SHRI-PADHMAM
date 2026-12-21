"use server";

import type { z } from "zod";

import { SUCCESS_MESSAGES } from "@/constants/messages";
import { PERMISSIONS } from "@/constants/permissions";
import { protectedAction } from "@/server/action";
import { createUser, deleteUser, exportUsers, getUser, sendUserPasswordReset, setUserStatus, updateUser } from "@/server/services/users";
import { createUserSchema, exportUsersSchema, updateUserSchema, userPublicIdSchema } from "@/validations/user";

type Id = z.input<typeof userPublicIdSchema>;

const getImpl = protectedAction(userPublicIdSchema, "OK", PERMISSIONS.USERS.VIEW, (input, actor) => getUser(actor, input.publicId));
const createImpl = protectedAction(createUserSchema, SUCCESS_MESSAGES.CREATED, PERMISSIONS.USERS.CREATE, (input, actor) => createUser(actor, input));
const updateImpl = protectedAction(updateUserSchema, SUCCESS_MESSAGES.UPDATED, PERMISSIONS.USERS.EDIT, (input, actor) => updateUser(actor, input));
const activateImpl = protectedAction(userPublicIdSchema, SUCCESS_MESSAGES.ACTIVATED, PERMISSIONS.USERS.EDIT, (input, actor) => setUserStatus(actor, input.publicId, true));
const deactivateImpl = protectedAction(userPublicIdSchema, SUCCESS_MESSAGES.DEACTIVATED, PERMISSIONS.USERS.EDIT, (input, actor) => setUserStatus(actor, input.publicId, false));
const deleteImpl = protectedAction(userPublicIdSchema, SUCCESS_MESSAGES.DELETED, PERMISSIONS.USERS.DELETE, (input, actor) => deleteUser(actor, input.publicId));
const resetImpl = protectedAction(userPublicIdSchema, SUCCESS_MESSAGES.PASSWORD_RESET_LINK_SENT, PERMISSIONS.USERS.EDIT, (input, actor) => sendUserPasswordReset(actor, input.publicId));
const exportImpl = protectedAction(exportUsersSchema, SUCCESS_MESSAGES.EXPORTED, PERMISSIONS.USERS.EXPORT, (input, actor) => exportUsers(actor, input));

export async function getUserAction(input: Id) {
  return getImpl(input);
}
export async function createUserAction(input: z.input<typeof createUserSchema>) {
  return createImpl(input);
}
export async function updateUserAction(input: z.input<typeof updateUserSchema>) {
  return updateImpl(input);
}
export async function activateUserAction(input: Id) {
  return activateImpl(input);
}
export async function deactivateUserAction(input: Id) {
  return deactivateImpl(input);
}
export async function deleteUserAction(input: Id) {
  return deleteImpl(input);
}
export async function sendUserPasswordResetAction(input: Id) {
  return resetImpl(input);
}
export async function exportUsersAction(input: z.input<typeof exportUsersSchema>) {
  return exportImpl(input);
}
