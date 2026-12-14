import type { Metadata } from "next";

import { PageContainer } from "@/components/layout/page-container";
import { PERMISSIONS } from "@/constants/permissions";
import { ManagePurchaseOrders } from "@/features/purchase-orders/components/manage-purchase-orders";
import { hasPermission } from "@/lib/authorization";
import { getSelectedBranch } from "@/server/branch-context";
import { requirePagePermission } from "@/server/page-auth";
import { listPurchaseOrders } from "@/server/services/purchase-orders";

export const metadata: Metadata = { title: "Purchase Orders" };

export default async function PurchaseOrdersPage() {
  const actor = await requirePagePermission(PERMISSIONS.PURCHASE_ORDER.VIEW);
  const [orders, branch] = await Promise.all([
    listPurchaseOrders(actor),
    getSelectedBranch(actor),
  ]);
  return (
    <PageContainer>
      <ManagePurchaseOrders
        orders={orders}
        branchName={branch.name}
        canCreate={hasPermission(actor, PERMISSIONS.PURCHASE_ORDER.CREATE)}
        canEdit={hasPermission(actor, PERMISSIONS.PURCHASE_ORDER.EDIT)}
        canExport={hasPermission(actor, PERMISSIONS.PURCHASE_ORDER.EXPORT)}
      />
    </PageContainer>
  );
}
