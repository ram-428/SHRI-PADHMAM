import { redirect } from "next/navigation";

import { sectionHref } from "@/features/delivery-challan/definitions";

export default function DeliveryChallanPage() {
  redirect(sectionHref("sales"));
}
