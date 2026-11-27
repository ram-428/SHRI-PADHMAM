import type { Metadata } from "next";

import { PageContainer } from "@/components/layout/page-container";
import { PageHeader } from "@/components/shared/page-header";

import { CompanyLogoCard } from "@/features/settings/components/company-logo-card";
import { GeneralSettingsForm } from "@/features/settings/components/general-settings-form";

import { PERMISSIONS } from "@/constants/permissions";
import { hasPermission } from "@/lib/authorization";
import { requirePagePermission } from "@/server/page-auth";
import { getOrganizationSettings } from "@/server/services/settings";


export const metadata: Metadata = { title: "Company Details" };

export default async function CompanyDetailsPage() {
  const actor = await requirePagePermission(PERMISSIONS.COMPANY_DETAILS.VIEW);
  const settings = await getOrganizationSettings();
  const canEdit = hasPermission(actor, PERMISSIONS.COMPANY_DETAILS.EDIT);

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
