import type { Metadata } from "next";

import { PageContainer } from "@/components/layout/page-container";
import { CostingWorkspace } from "@/features/mfg/costing/costing-workspace";

export const metadata: Metadata = { title: "Costing" };

export default async function CostingDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ mode?: string }>;
}) {
  const { id } = await params;
  const { mode } = await searchParams;
  return (
    <PageContainer>
      <CostingWorkspace key={id} id={id} mode={mode === "edit" ? "edit" : "view"} />
    </PageContainer>
  );
}
