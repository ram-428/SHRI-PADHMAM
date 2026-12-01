import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { PageContainer } from "@/components/layout/page-container";
import { TABLE_QUERY_KEYS } from "@/constants/pagination";
import { PERMISSIONS } from "@/constants/permissions";
import { ROUTES } from "@/constants/routes";
import { RECORD_STATUS_VALUES } from "@/constants/status";
import { RolePermissionsList, RolePermissionsWorkspace } from "@/features/role-permissions/components/role-permissions-workspace";
import { hasPermission } from "@/lib/authorization";
import { resolveAllowedValue, resolveSearchTerm } from "@/lib/pagination";
import { requirePagePermission } from "@/server/page-auth";
import { getMatrix, listRoles } from "@/server/services/roles";
import type { RawSearchParams } from "@/types/pagination";

const NEW_ROLE = "new";

export const metadata: Metadata = { title: "Role Permissions" };

export default async function RolePermissionsPage({ searchParams }: { searchParams: Promise<RawSearchParams> }) {
  const actor = await requirePagePermission(PERMISSIONS.ROLE_PERMISSIONS.VIEW);
  const params = await searchParams;
  const raw = params[TABLE_QUERY_KEYS.ROLE];
  const requested = Array.isArray(raw) ? raw[0] : raw;

  if (!requested) {
    const result = await listRoles(params, { assignedOnly: true });
    const isFiltered = Boolean(
      resolveSearchTerm(params) || resolveAllowedValue(params, TABLE_QUERY_KEYS.STATUS, RECORD_STATUS_VALUES),
    );
    return (
      <PageContainer>
        <RolePermissionsList
          items={result.items}
          meta={result.meta}
          isFiltered={isFiltered}
          actorRolePublicId={actor.user.role.publicId}
        />
      </PageContainer>
    );
  }

  if (requested === NEW_ROLE) {
    if (!hasPermission(actor, PERMISSIONS.ROLES.CREATE)) {
      redirect(ROUTES.ROLE_PERMISSIONS);
    }
    const matrix = await getMatrix();
    return (
      <PageContainer>
        <RolePermissionsWorkspace
          mode="create"
          matrix={{ roles: matrix.roles, selected: null, grantedKeys: [], readOnly: false }}
          actorRolePublicId={actor.user.role.publicId}
        />
      </PageContainer>
    );
  }

  const matrix = await getMatrix(requested);
  if (!matrix.selected || matrix.selected.publicId !== requested) {
    redirect(ROUTES.ROLE_PERMISSIONS);
  }

  return (
    <PageContainer>
      <RolePermissionsWorkspace key={matrix.selected.publicId} matrix={matrix} actorRolePublicId={actor.user.role.publicId} />
    </PageContainer>
  );
}
