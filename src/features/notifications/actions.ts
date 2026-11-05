import { mockAction } from "@/mocks/action";
import { MOCK_NOTIFICATIONS } from "@/mocks/data";
import {
  emptyNotificationInputSchema,
  notificationPublicIdSchema,
} from "@/validations/notification";

export const listMyNotificationsAction = mockAction(
  emptyNotificationInputSchema,
  "OK",
  () => MOCK_NOTIFICATIONS,
);

export const markNotificationReadAction = mockAction(
  notificationPublicIdSchema,
  "OK",
  () => MOCK_NOTIFICATIONS,
);

export const markAllNotificationsReadAction = mockAction(
  emptyNotificationInputSchema,
  "OK",
  () => MOCK_NOTIFICATIONS,
);
