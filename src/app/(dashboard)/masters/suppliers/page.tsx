import type { Metadata } from "next";

import { PageContainer } from "@/components/layout/page-container";
import { SupplierMaster } from "@/features/mfg/masters/supplier-master";

export const metadata: Metadata = { title: "Suppliers & Paper Rates" };

export default function Page() {
  return (
    <PageContainer>
      <SupplierMaster />
    </PageContainer>
  );
}
