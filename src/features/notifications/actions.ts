"use server";

import type { z } from "zod";

import { protectedAction } from "@/server/action";
import { getNotifications, markNotificationsRead } from "@/server/services/dashboard";
import { emptyNotificationInputSchema, notificationPublicIdSchema } from "@/validations/notification";

type Empty = z.input<typeof emptyNotificationInputSchema>;

const listImpl = protectedAction(emptyNotificationInputSchema, "OK", null, (_input, actor) => getNotifications(actor));
const readImpl = protectedAction(notificationPublicIdSchema, "OK", null, (input, actor) => markNotificationsRead(actor, input.publicId));
const readAllImpl = protectedAction(emptyNotificationInputSchema, "OK", null, (_input, actor) => markNotificationsRead(actor, null));

export async function listMyNotificationsAction(input: Empty) {
  return listImpl(input);
}
export async function markNotificationReadAction(input: z.input<typeof notificationPublicIdSchema>) {
  return readImpl(input);
}
export async function markAllNotificationsReadAction(input: Empty) {
  return readAllImpl(input);
}
