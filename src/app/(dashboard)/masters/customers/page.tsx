import type { Metadata } from "next";

import { PageContainer } from "@/components/layout/page-container";
import { CustomerMaster } from "@/features/mfg/masters/customer-master";

export const metadata: Metadata = { title: "Customer Master" };

export default function Page() {
  return (
    <PageContainer>
      <CustomerMaster />
    </PageContainer>
  );
}
