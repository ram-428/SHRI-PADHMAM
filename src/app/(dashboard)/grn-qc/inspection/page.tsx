import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { PageContainer } from "@/components/layout/page-container";
import { PERMISSIONS } from "@/constants/permissions";
import { ROUTES } from "@/constants/routes";
import { QcInspection } from "@/features/grn-qc/components/qc-inspection";
import { NotFoundError } from "@/lib/errors";
import { requirePagePermission } from "@/server/page-auth";
import { getQcSheet, qcRights } from "@/server/services/grn-qc";
import { DEFAULT_TIME_ZONE } from "@/utils/format";

export const metadata: Metadata = { title: "Incoming Inspection" };

type Params = Record<string, string | string[] | undefined>;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

/** The inspection report of one receipt (`?id=`): entry while pending, read-only after. */
export default async function InspectionPage({ searchParams }: { searchParams: Promise<Params> }) {
  const actor = await requirePagePermission(PERMISSIONS.GRN_QC.VIEW);
  const id = first((await searchParams).id);
  if (!id) redirect(ROUTES.GRN_QC);
  const sheet = await getQcSheet(actor, id).catch((error: unknown) => {
    if (error instanceof NotFoundError) notFound();
    throw error;
  });
  return (
    <PageContainer>
      <QcInspection
        // A decided receipt is a fresh form (read-only).
        key={`${sheet.publicId}|${sheet.status}`}
        sheet={sheet}
        rights={qcRights(actor)}
        today={new Intl.DateTimeFormat("en-CA", { timeZone: DEFAULT_TIME_ZONE }).format(new Date())}
      />
    </PageContainer>
  );
}
