import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { SESSION_COOKIE_NAME } from "@/constants/auth";
import { ROUTES } from "@/constants/routes";

/** Guests land on sign-in. A session continues to the dashboard. */
export default async function RootPage() {
  const cookieStore = await cookies();
  redirect(cookieStore.get(SESSION_COOKIE_NAME)?.value ? ROUTES.DASHBOARD : ROUTES.LOGIN);
}
