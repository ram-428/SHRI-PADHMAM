import type { Metadata } from "next";

import { PageContainer } from "@/components/layout/page-container";
import { PERMISSIONS } from "@/constants/permissions";
import { ManageGoodsReceipts } from "@/features/goods-receipts/components/manage-goods-receipts";
import { getSelectedBranch } from "@/server/branch-context";
import { requirePagePermission } from "@/server/page-auth";
import { grnRights, listGoodsReceipts } from "@/server/services/goods-receipts";

export const metadata: Metadata = { title: "Goods Receipt Notes" };

export default async function GoodsReceiptsPage() {
  const actor = await requirePagePermission(PERMISSIONS.GOODS_RECEIPT.VIEW);
  const [receipts, branch] = await Promise.all([listGoodsReceipts(actor), getSelectedBranch(actor)]);
  return (
    <PageContainer>
      <ManageGoodsReceipts receipts={receipts} branchName={branch.name} rights={grnRights(actor)} />
    </PageContainer>
  );
}
