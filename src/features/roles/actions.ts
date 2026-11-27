"use server";

import type { z } from "zod";

import { SUCCESS_MESSAGES } from "@/constants/messages";
import { PERMISSIONS } from "@/constants/permissions";
import { protectedAction } from "@/server/action";
import { createRole, deleteRole, getRole, setRoleStatus, updateRole } from "@/server/services/roles";
import { createRoleSchema, rolePublicIdSchema, updateRoleSchema } from "@/validations/role";

type Id = z.input<typeof rolePublicIdSchema>;

const getImpl = protectedAction(rolePublicIdSchema, "OK", PERMISSIONS.ROLES.VIEW, (input) => getRole(input.publicId));
const createImpl = protectedAction(createRoleSchema, SUCCESS_MESSAGES.CREATED, PERMISSIONS.ROLES.CREATE, (input, actor) => createRole(actor, input));
const updateImpl = protectedAction(updateRoleSchema, SUCCESS_MESSAGES.UPDATED, PERMISSIONS.ROLES.EDIT, (input, actor) => updateRole(actor, input));
const activateImpl = protectedAction(rolePublicIdSchema, SUCCESS_MESSAGES.ACTIVATED, PERMISSIONS.ROLES.EDIT, (input, actor) => setRoleStatus(actor, input.publicId, true));
const deactivateImpl = protectedAction(rolePublicIdSchema, SUCCESS_MESSAGES.DEACTIVATED, PERMISSIONS.ROLES.EDIT, (input, actor) => setRoleStatus(actor, input.publicId, false));
const deleteImpl = protectedAction(rolePublicIdSchema, SUCCESS_MESSAGES.DELETED, PERMISSIONS.ROLES.DELETE, (input, actor) => deleteRole(actor, input.publicId));

export async function getRoleAction(input: Id) {
  return getImpl(input);
}
export async function createRoleAction(input: z.input<typeof createRoleSchema>) {
  return createImpl(input);
}
export async function updateRoleAction(input: z.input<typeof updateRoleSchema>) {
  return updateImpl(input);
}
export async function activateRoleAction(input: Id) {
  return activateImpl(input);
}
export async function deactivateRoleAction(input: Id) {
  return deactivateImpl(input);
}
export async function deleteRoleAction(input: Id) {
  return deleteImpl(input);
}
