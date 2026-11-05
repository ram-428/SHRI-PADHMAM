import type { Metadata } from "next";

import { PageContainer } from "@/components/layout/page-container";
import { PlanList } from "@/features/mfg/planning/plan-list";

export const metadata: Metadata = { title: "Purchase Planning & Indent" };

export default function PurchasePlanningPage() {
  return (
    <PageContainer>
      <PlanList />
    </PageContainer>
  );
}
