import type { Metadata } from "next";

import { PageContainer } from "@/components/layout/page-container";
import { PERMISSIONS } from "@/constants/permissions";
import { ErpOverview } from "@/features/erp/erp-overview";
import { hasPermission } from "@/lib/authorization";
import { getSelectedBranch } from "@/server/branch-context";
import { requirePageActor } from "@/server/page-auth";
import { getAdminSummary } from "@/server/services/dashboard";
import { loadErpSnapshot } from "@/server/services/erp";

export const metadata: Metadata = { title: "Dashboard" };

export default async function DashboardPage() {
  const actor = await requirePageActor();
  const canSeeAdmin = hasPermission(actor, PERMISSIONS.USERS.VIEW);
  const branch = await getSelectedBranch(actor);
  const [erp, admin] = await Promise.all([loadErpSnapshot(actor), canSeeAdmin ? getAdminSummary({ publicId: branch.publicId, code: branch.code }) : Promise.resolve(null)]);
  // Figures come only from saved data of the branch selected in the header.
  const rows = (key: string) => (erp[key]?.rows ?? []).filter((r) => r.branch === branch.name);

  return (
    <PageContainer>
      <ErpOverview
        branchName={branch.name}
        demandRows={rows("demand-tracking:0")}
        mrpRows={rows("mrp-planning:1")}
        stockRows={rows("stock-overview:0")}
        indentHeaders={rows("indents:0")}
        indentLines={rows("indents:1")}
        challanRows={rows("delivery-challans:0")}
        admin={admin}
      />
    </PageContainer>
  );
}
