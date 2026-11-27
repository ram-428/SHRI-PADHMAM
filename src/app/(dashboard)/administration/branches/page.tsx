import { redirect } from "next/navigation";

import { ROUTES } from "@/constants/routes";

/** Branches are maintained in Masters › Branch Master. */
export default function BranchesPage() {
  redirect(ROUTES.BRANCHES);
}
