import type { Metadata } from "next";

import { PageContainer } from "@/components/layout/page-container";
import { CostingWorkspace } from "@/features/mfg/costing/costing-workspace";

export const metadata: Metadata = { title: "New Costing" };

export default function NewCostingPage() {
  return (
    <PageContainer>
      <CostingWorkspace mode="create" />
    </PageContainer>
  );
}
