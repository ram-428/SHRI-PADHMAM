import type { Metadata } from "next";

import { PageContainer } from "@/components/layout/page-container";
import { StockData } from "@/features/mfg/planning/stock-data";

export const metadata: Metadata = { title: "Stock Data" };

export default async function StockDataPage({ searchParams }: { searchParams: Promise<{ plan?: string; tab?: string }> }) {
  const { plan, tab } = await searchParams;
  return (
    <PageContainer>
      <StockData planId={plan} initialTab={tab} />
    </PageContainer>
  );
}
