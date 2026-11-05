import type { Metadata } from "next";

import { PageContainer } from "@/components/layout/page-container";
import { CostingList } from "@/features/mfg/costing/costing-list";

export const metadata: Metadata = { title: "Costing" };

export default function CostingPage() {
  return (
    <PageContainer>
      <CostingList />
    </PageContainer>
  );
}
