import type { Metadata } from "next";

import { PageContainer } from "@/components/layout/page-container";
import { PERMISSIONS } from "@/constants/permissions";
import { StockRegister } from "@/features/stock-register/components/stock-register";
import { getSelectedBranch } from "@/server/branch-context";
import { requirePagePermission } from "@/server/page-auth";
import { getStockRegister, stockRights } from "@/server/services/stock-register";
import { DEFAULT_TIME_ZONE } from "@/utils/format";

export const metadata: Metadata = { title: "Stock Register" };

export default async function StockRegisterPage() {
  const actor = await requirePagePermission(PERMISSIONS.STOCK_REGISTER.VIEW);
  const [data, branch] = await Promise.all([getStockRegister(actor), getSelectedBranch(actor)]);
  return (
    <PageContainer>
      <StockRegister
        data={data}
        rights={stockRights(actor)}
        branchName={branch.name}
        today={new Intl.DateTimeFormat("en-CA", { timeZone: DEFAULT_TIME_ZONE }).format(new Date())}
      />
    </PageContainer>
  );
}
