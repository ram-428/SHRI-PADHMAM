import type { Metadata } from "next";

import { PageContainer } from "@/components/layout/page-container";
import { PageHeader } from "@/components/shared/page-header";
import { TABLE_QUERY_KEYS } from "@/constants/pagination";
import { RECORD_STATUS_VALUES } from "@/constants/status";
import { UsersWorkspace } from "@/features/users/components/users-workspace";
import { resolveAllowedValue, resolveQueryValue, resolveSearchTerm } from "@/lib/pagination";
import { PERMISSIONS } from "@/constants/permissions";
import { getSelectedBranch } from "@/server/branch-context";
import { requirePagePermission } from "@/server/page-auth";
import { getAssignmentOptions, listUsers } from "@/server/services/users";
import type { RawSearchParams } from "@/types/pagination";

export const metadata: Metadata = { title: "Users" };

export default async function UsersPage({ searchParams }: { searchParams: Promise<RawSearchParams> }) {
  const actor = await requirePagePermission(PERMISSIONS.USERS.VIEW);
  const params = await searchParams;
  const branch = await getSelectedBranch(actor);
  const [result, options] = await Promise.all([listUsers(params, branch.publicId), getAssignmentOptions(actor)]);
  const search = resolveSearchTerm(params);
  const status = resolveAllowedValue(params, TABLE_QUERY_KEYS.STATUS, RECORD_STATUS_VALUES);
  const rolePublicId = resolveQueryValue(params, TABLE_QUERY_KEYS.ROLE);

  return (
    <PageContainer>
      <PageHeader title="Users" description={`Users of ${branch.name} (branch selected in the header). Manage accounts, branch and role assignments.`} />
      <UsersWorkspace
        items={result.items}
        meta={result.meta}
        isFiltered={Boolean(search || status || rolePublicId)}
        actorUserPublicId={actor.user.publicId}
        actorIsSuperAdmin={actor.user.role.isSuperAdmin}
        options={options}
        workspaceBranchPublicId={branch.publicId}
        exportFilters={{
          branchPublicId: branch.publicId,
          ...(search ? { search } : {}),
          ...(status ? { status } : {}),
          ...(rolePublicId ? { rolePublicId } : {}),
        }}
      />
    </PageContainer>
  );
}
