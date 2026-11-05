import type { Metadata } from "next";

import { PageContainer } from "@/components/layout/page-container";
import { IndentList } from "@/features/mfg/planning/indent-list";

export const metadata: Metadata = { title: "Purchase Indents" };

export default function Page() {
  return (
    <PageContainer>
      <IndentList />
    </PageContainer>
  );
}
