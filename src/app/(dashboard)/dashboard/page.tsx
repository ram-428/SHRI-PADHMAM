import type { Metadata } from "next";

import { PageContainer } from "@/components/layout/page-container";
import { ErpOverview } from "@/features/erp/erp-overview";

export const metadata: Metadata = { title: "Dashboard" };

export default function DashboardPage() {
  return (
    <PageContainer>
      <ErpOverview />
    </PageContainer>
  );
}
