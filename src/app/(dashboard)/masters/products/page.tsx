import type { Metadata } from "next";

import { PageContainer } from "@/components/layout/page-container";
import { ProductMaster } from "@/features/mfg/masters/product-master";

export const metadata: Metadata = { title: "Customer SKU Master" };

export default function Page() {
  return (
    <PageContainer>
      <ProductMaster />
    </PageContainer>
  );
}
