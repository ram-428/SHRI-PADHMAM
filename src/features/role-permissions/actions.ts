import { SUCCESS_MESSAGES } from "@/constants/messages";
import type { PermissionKey } from "@/constants/permissions";
import { mockAction } from "@/mocks/action";
import { saveRolePermissionsSchema } from "@/validations/role-permissions";

export const saveRolePermissionsAction = mockAction(
  saveRolePermissionsSchema,
  SUCCESS_MESSAGES.PERMISSIONS_SAVED,
  (input) => ({ grantedKeys: input.keys as PermissionKey[] }),
);
