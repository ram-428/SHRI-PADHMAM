import type { Metadata } from "next";

import { PageContainer } from "@/components/layout/page-container";
import { MaterialBomMaster } from "@/features/mfg/masters/material-bom-master";

export const metadata: Metadata = { title: "Raw Materials & BOM" };

export default function Page() {
  return (
    <PageContainer>
      <MaterialBomMaster />
    </PageContainer>
  );
}
