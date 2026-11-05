import type { Metadata } from "next";

import { PageContainer } from "@/components/layout/page-container";
import { PlanWorkspace } from "@/features/mfg/planning/plan-workspace";

export const metadata: Metadata = { title: "Purchase Plan" };

export default async function PurchasePlanDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ mode?: string; tab?: string }>;
}) {
  const { id } = await params;
  const { mode, tab } = await searchParams;
  return (
    <PageContainer>
      <PlanWorkspace key={id} id={id} mode={mode === "edit" ? "edit" : "view"} initialTab={tab} />
    </PageContainer>
  );
}
