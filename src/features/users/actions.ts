import { SUCCESS_MESSAGES } from "@/constants/messages";
import { ROUTES } from "@/constants/routes";
import { mockAction } from "@/mocks/action";
import { MOCK_BRANCHES, MOCK_ROLES, MOCK_USERS } from "@/mocks/data";
import { mockExport } from "@/mocks/entity-actions";
import type { CreateUserResult } from "@/types/user";
import {
  createUserSchema,
  exportUsersSchema,
  updateUserSchema,
  userPublicIdSchema,
} from "@/validations/user";

const firstUser = MOCK_USERS[0]!;

export const getUserAction = mockAction(
  userPublicIdSchema,
  "OK",
  (input) => MOCK_USERS.find((user) => user.publicId === input.publicId) ?? firstUser,
);

export const createUserAction = mockAction(
  createUserSchema,
  SUCCESS_MESSAGES.CREATED,
  (input): CreateUserResult => {
    const role = MOCK_ROLES.find((r) => r.publicId === input.rolePublicId) ?? MOCK_ROLES[1]!;
    const branch =
      MOCK_BRANCHES.find((b) => b.publicId === input.branchPublicId) ?? MOCK_BRANCHES[0]!;

    return {
      ...firstUser,
      publicId: `user-new-${Date.now()}`,
      firstName: input.firstName,
      lastName: input.lastName,
      email: input.email,
      isSuperAdmin: role.isSuperAdmin,
      role: { publicId: role.publicId, name: role.name, slug: role.slug, isSuperAdmin: role.isSuperAdmin, status: role.status },
      branch: { publicId: branch.publicId, code: branch.code, name: branch.name, status: branch.status },
      mustChangePassword: true,
      mailDelivered: false,
      loginUrl: ROUTES.LOGIN,
      temporaryPassword: "Temp#Pass123",
    };
  },
);

export const updateUserAction = mockAction(updateUserSchema, SUCCESS_MESSAGES.UPDATED, (input) => ({ publicId: input.publicId }));
export const activateUserAction = mockAction(userPublicIdSchema, SUCCESS_MESSAGES.ACTIVATED, () => null);
export const deactivateUserAction = mockAction(userPublicIdSchema, SUCCESS_MESSAGES.DEACTIVATED, () => null);
export const deleteUserAction = mockAction(userPublicIdSchema, SUCCESS_MESSAGES.DELETED, () => null);
export const sendUserPasswordResetAction = mockAction(userPublicIdSchema, SUCCESS_MESSAGES.PASSWORD_RESET_LINK_SENT, () => null);

export const exportUsersAction = mockAction(exportUsersSchema, SUCCESS_MESSAGES.EXPORTED, () =>
  mockExport(
    "users",
    ["Employee code", "First name", "Last name", "Email", "Role", "Branch", "Status"],
    MOCK_USERS.map((u) => [u.employeeCode, u.firstName, u.lastName, u.email, u.role.name, u.branch.name, u.status]),
  ),
);
