import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { PageContainer } from "@/components/layout/page-container";
import { PageHeader } from "@/components/shared/page-header";
import { TABLE_QUERY_KEYS } from "@/constants/pagination";
import { ROUTES } from "@/constants/routes";
import { RolePermissionsWorkspace } from "@/features/role-permissions/components/role-permissions-workspace";
import { PERMISSIONS } from "@/constants/permissions";
import { requirePagePermission } from "@/server/page-auth";
import { getMatrix } from "@/server/services/roles";
import type { RawSearchParams } from "@/types/pagination";

export const metadata: Metadata = { title: "Role Permissions" };

export default async function RolePermissionsPage({ searchParams }: { searchParams: Promise<RawSearchParams> }) {
  const actor = await requirePagePermission(PERMISSIONS.ROLE_PERMISSIONS.VIEW);
  const params = await searchParams;
  const raw = params[TABLE_QUERY_KEYS.ROLE];
  const requested = Array.isArray(raw) ? raw[0] : raw;
  const matrix = await getMatrix(requested);

  if (matrix.selected && matrix.selected.publicId !== requested) {
    redirect(`${ROUTES.ROLE_PERMISSIONS}?${TABLE_QUERY_KEYS.ROLE}=${encodeURIComponent(matrix.selected.publicId)}`);
  }

  return (
    <PageContainer>
      <PageHeader title="Role Permissions" description="Open a module to grant actions on its sub-modules." />
      <RolePermissionsWorkspace key={matrix.selected?.publicId ?? "empty"} matrix={matrix} actorRolePublicId={actor.user.role.publicId} />
    </PageContainer>
  );
}
