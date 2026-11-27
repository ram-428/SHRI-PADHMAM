"use server";

import type { z } from "zod";

import { SUCCESS_MESSAGES } from "@/constants/messages";
import { PERMISSIONS } from "@/constants/permissions";
import { protectedAction } from "@/server/action";
import { saveRolePermissions } from "@/server/services/roles";
import { saveRolePermissionsSchema } from "@/validations/role-permissions";

const saveImpl = protectedAction(saveRolePermissionsSchema, SUCCESS_MESSAGES.PERMISSIONS_SAVED, PERMISSIONS.ROLE_PERMISSIONS.EDIT, (input, actor) =>
  saveRolePermissions(actor, input.rolePublicId, input.keys),
);

export async function saveRolePermissionsAction(input: z.input<typeof saveRolePermissionsSchema>) {
  return saveImpl(input);
}
