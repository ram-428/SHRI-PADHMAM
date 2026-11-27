"use server";

import type { z } from "zod";

import { SUCCESS_MESSAGES } from "@/constants/messages";
import { protectedAction } from "@/server/action";
import { setAvatar } from "@/server/services/settings";
import { emptyProfileInputSchema, uploadAvatarSchema } from "@/validations/profile";

const uploadImpl = protectedAction(uploadAvatarSchema, SUCCESS_MESSAGES.AVATAR_UPDATED, null, (input, actor) => setAvatar(actor, input.file));
const removeImpl = protectedAction(emptyProfileInputSchema, SUCCESS_MESSAGES.AVATAR_REMOVED, null, (_input, actor) => setAvatar(actor, null));

export async function uploadAvatarAction(input: z.input<typeof uploadAvatarSchema>) {
  return uploadImpl(input);
}
export async function removeAvatarAction(input: z.input<typeof emptyProfileInputSchema>) {
  return removeImpl(input);
}
