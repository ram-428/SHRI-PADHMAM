import { redirect } from "next/navigation";

import { masterHref } from "@/features/masters/definitions";

/** Company details are maintained in Masters › Company Master. */
export default function CompanyDetailsPage() {
  redirect(masterHref("companies"));
}
