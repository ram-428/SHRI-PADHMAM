import type { Metadata } from "next";

import { PageContainer } from "@/components/layout/page-container";
import { ErpScreen } from "@/features/erp/erp-screen";

export const metadata: Metadata = { title: "Branches" };

export default function BranchesPage() {
  return (
    <PageContainer>
      <ErpScreen slug="branches" />
    </PageContainer>
  );
}
