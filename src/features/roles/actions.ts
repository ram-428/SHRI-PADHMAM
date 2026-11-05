import { SUCCESS_MESSAGES } from "@/constants/messages";
import { mockAction } from "@/mocks/action";
import { MOCK_ROLES } from "@/mocks/data";
import { createRoleSchema, rolePublicIdSchema, updateRoleSchema } from "@/validations/role";

const firstRole = MOCK_ROLES[0]!;

export const getRoleAction = mockAction(
  rolePublicIdSchema,
  "OK",
  (input) => MOCK_ROLES.find((role) => role.publicId === input.publicId) ?? firstRole,
);
export const createRoleAction = mockAction(createRoleSchema, SUCCESS_MESSAGES.CREATED, () => ({ publicId: `role-new-${Date.now()}` }));
export const updateRoleAction = mockAction(updateRoleSchema, SUCCESS_MESSAGES.UPDATED, (input) => ({ publicId: input.publicId }));
export const activateRoleAction = mockAction(rolePublicIdSchema, SUCCESS_MESSAGES.ACTIVATED, () => null);
export const deactivateRoleAction = mockAction(rolePublicIdSchema, SUCCESS_MESSAGES.DEACTIVATED, () => null);
export const deleteRoleAction = mockAction(rolePublicIdSchema, SUCCESS_MESSAGES.DELETED, () => null);
