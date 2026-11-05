import type { Metadata } from "next";

import { PageContainer } from "@/components/layout/page-container";
import { PageHeader } from "@/components/shared/page-header";
import { AppearanceSettings } from "@/features/settings/components/appearance-settings";

export const metadata: Metadata = { title: "General Settings" };

export default async function GeneralSettingsPage() {
  return (
    <PageContainer className="max-w-3xl">
      <PageHeader
        title="General Settings"
        description="Screen theme and accent colour for the console."
      />
      <AppearanceSettings />
    </PageContainer>
  );
}
