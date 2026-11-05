import type { Metadata } from "next";

import { PageContainer } from "@/components/layout/page-container";
import { ReengWorkspace } from "@/features/mfg/reeng/reeng-workspace";

export const metadata: Metadata = { title: "Re-Engineering" };

export default async function ReengineeringDetailPage({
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
      <ReengWorkspace key={id} revisionId={id} mode={mode === "edit" ? "edit" : "view"} initialTab={tab} />
    </PageContainer>
  );
}
