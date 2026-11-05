import { SUCCESS_MESSAGES } from "@/constants/messages";
import { mockAction } from "@/mocks/action";
import { emptyProfileInputSchema, uploadAvatarSchema } from "@/validations/profile";

export const uploadAvatarAction = mockAction(
  uploadAvatarSchema,
  SUCCESS_MESSAGES.AVATAR_UPDATED,
  (input) => ({ avatarUrl: URL.createObjectURL(input.file) }),
);

export const removeAvatarAction = mockAction(
  emptyProfileInputSchema,
  SUCCESS_MESSAGES.AVATAR_REMOVED,
  () => ({ avatarUrl: null }),
);
