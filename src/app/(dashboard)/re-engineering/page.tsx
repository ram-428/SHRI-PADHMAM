import type { Metadata } from "next";

import { PageContainer } from "@/components/layout/page-container";
import { ReengList } from "@/features/mfg/reeng/reeng-list";

export const metadata: Metadata = { title: "Quality Re-Engineering" };

export default function ReengineeringPage() {
  return (
    <PageContainer>
      <ReengList />
    </PageContainer>
  );
}
