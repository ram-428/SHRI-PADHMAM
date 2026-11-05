import type { Metadata } from "next";

import { PageContainer } from "@/components/layout/page-container";
import { PlanWorkspace } from "@/features/mfg/planning/plan-workspace";

export const metadata: Metadata = { title: "New Purchase Plan" };

export default function NewPurchasePlanPage() {
  return (
    <PageContainer>
      <PlanWorkspace mode="create" />
    </PageContainer>
  );
}
