import type { Metadata } from "next";

import { PageContainer } from "@/components/layout/page-container";
import { PageHeader } from "@/components/shared/page-header";

import { CompanyLogoCard } from "@/features/settings/components/company-logo-card";
import { GeneralSettingsForm } from "@/features/settings/components/general-settings-form";

import { getOrganizationSettings } from "@/mocks/queries";


export const metadata: Metadata = { title: "Company Details" };

export default async function CompanyDetailsPage() {
  const settings = await getOrganizationSettings();
  const canEdit = true;

  return (
    <PageContainer>
      <PageHeader
        title="Company Details"
        description="Company identity, contact details and the logo shown in the sidebar."
      />
      <div className="space-y-5">
        <CompanyLogoCard companyName={settings.name} logoUrl={settings.logoUrl} canEdit={canEdit} />
        <GeneralSettingsForm settings={settings} canEdit={canEdit} />
      </div>
    </PageContainer>
  );
}
