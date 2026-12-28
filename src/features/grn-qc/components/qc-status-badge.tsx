import { Badge } from "@/components/ui/badge";

import { QC_TONE, type QcStatus } from "../definitions";

export function QcStatusBadge({ status }: { status: string }) {
  const tone = QC_TONE[status as QcStatus] ?? "neutral";
  return (
    <Badge variant={tone}>
      <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
      {status === "Pending" ? "Inspection Pending" : status}
    </Badge>
  );
}
