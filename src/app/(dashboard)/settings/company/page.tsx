import type { Metadata } from "next";

import { PageContainer } from "@/components/layout/page-container";
import { PageHeader } from "@/components/shared/page-header";
import { PERMISSIONS } from "@/constants/permissions";
import { CompanyProfileForm } from "@/features/settings/components/company-profile-form";
import { hasPermission } from "@/lib/authorization";
import { requirePagePermission } from "@/server/page-auth";
import { listMaster } from "@/server/services/masters";

export const metadata: Metadata = { title: "Company Profile" };

export default async function CompanyProfilePage() {
  const actor = await requirePagePermission(PERMISSIONS.COMPANY.VIEW);
  const [company] = await listMaster("companies", actor.user.branch.code);
  const values = Object.fromEntries(
    Object.entries(company ?? {}).map(([key, value]) => [key, value == null ? "" : String(value)]),
  );

  return (
    <PageContainer className="max-w-3xl">
      <PageHeader
        title="Company Profile"
        description="Registered company details and the numbering year used on documents."
      />
      <CompanyProfileForm
        values={values}
        canEdit={hasPermission(actor, PERMISSIONS.COMPANY.EDIT)}
      />
    </PageContainer>
  );
}
