import type { Metadata } from "next";

import { PageContainer } from "@/components/layout/page-container";
import { PageHeader } from "@/components/shared/page-header";
import { TABLE_QUERY_KEYS } from "@/constants/pagination";
import { RECORD_STATUS_VALUES } from "@/constants/status";
import { RolesWorkspace } from "@/features/roles/components/roles-workspace";
import { resolveAllowedValue, resolveSearchTerm } from "@/lib/pagination";
import { PERMISSIONS } from "@/constants/permissions";
import { requirePagePermission } from "@/server/page-auth";
import { listRoles } from "@/server/services/roles";

export const metadata: Metadata = { title: "Roles" };

export default async function RolesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const actor = await requirePagePermission(PERMISSIONS.ROLES.VIEW);
  const params = await searchParams;
  const result = await listRoles(params);
  const isFiltered = Boolean(resolveSearchTerm(params) || resolveAllowedValue(params, TABLE_QUERY_KEYS.STATUS, RECORD_STATUS_VALUES));

  return (
    <PageContainer>
      <PageHeader title="Roles" description="Define the roles that determine what each user can do." />
      <RolesWorkspace items={result.items} meta={result.meta} isFiltered={isFiltered} actorRolePublicId={actor.user.role.publicId} />
    </PageContainer>
  );
}
