import type { Metadata } from "next";

import { PageContainer } from "@/components/layout/page-container";
import { ParametersMaster } from "@/features/mfg/masters/parameters-master";

export const metadata: Metadata = { title: "Calculation Parameters" };

export default function Page() {
  return (
    <PageContainer>
      <ParametersMaster />
    </PageContainer>
  );
}
