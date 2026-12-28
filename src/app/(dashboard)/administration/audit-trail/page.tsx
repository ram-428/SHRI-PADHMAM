import type { Metadata } from "next";

import { PageContainer } from "@/components/layout/page-container";
import { PERMISSIONS } from "@/constants/permissions";
import { AuditTrail } from "@/features/audit-trail/components/audit-trail";
import { requirePagePermission } from "@/server/page-auth";
import { listAuditTrail } from "@/server/services/audit-trail";

export const metadata: Metadata = { title: "Audit Trail" };

export default async function AuditTrailPage() {
  const actor = await requirePagePermission(PERMISSIONS.AUDIT_LOGS.VIEW);
  return (
    <PageContainer>
      <AuditTrail rows={await listAuditTrail(actor)} />
    </PageContainer>
  );
}
