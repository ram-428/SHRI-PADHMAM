import type { Metadata } from "next";

import { PageContainer } from "@/components/layout/page-container";
import { RateHistory } from "@/features/mfg/masters/rate-history";

export const metadata: Metadata = { title: "Paper Rate History" };

export default function Page() {
  return (
    <PageContainer>
      <RateHistory />
    </PageContainer>
  );
}
