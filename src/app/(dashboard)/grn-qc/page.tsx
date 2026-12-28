import type { Metadata } from "next";

import { PageContainer } from "@/components/layout/page-container";
import { PERMISSIONS } from "@/constants/permissions";
import { ManageGrnQc } from "@/features/grn-qc/components/manage-grn-qc";
import { getSelectedBranch } from "@/server/branch-context";
import { requirePagePermission } from "@/server/page-auth";
import { listGrnQc, qcRights } from "@/server/services/grn-qc";

export const metadata: Metadata = { title: "GRN QC" };

export default async function GrnQcPage() {
  const actor = await requirePagePermission(PERMISSIONS.GRN_QC.VIEW);
  const [receipts, branch] = await Promise.all([listGrnQc(actor), getSelectedBranch(actor)]);
  return (
    <PageContainer>
      <ManageGrnQc receipts={receipts} branchName={branch.name} rights={qcRights(actor)} />
    </PageContainer>
  );
}
