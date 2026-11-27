import { redirect } from "next/navigation";

import { ROUTES } from "@/constants/routes";

/** Two-factor sign-in is not available yet, so there is nothing to verify here. */
export default function VerifyTwoFactorPage() {
  redirect(ROUTES.LOGIN);
}
