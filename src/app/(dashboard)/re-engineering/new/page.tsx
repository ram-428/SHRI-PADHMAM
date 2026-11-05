import type { Metadata } from "next";

import { PageContainer } from "@/components/layout/page-container";
import { ReengNew } from "@/features/mfg/reeng/reeng-new";

export const metadata: Metadata = { title: "New Re-Engineering" };

export default async function NewReengineeringPage({ searchParams }: { searchParams: Promise<{ costing?: string }> }) {
  const { costing } = await searchParams;
  return (
    <PageContainer>
      <ReengNew costingId={costing} />
    </PageContainer>
  );
}
