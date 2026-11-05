import type { Metadata } from "next";

import { PageContainer } from "@/components/layout/page-container";
import { PageHeader } from "@/components/shared/page-header";
import { TABLE_QUERY_KEYS } from "@/constants/pagination";
import { RECORD_STATUS_VALUES } from "@/constants/status";
import { UsersWorkspace } from "@/features/users/components/users-workspace";
import { resolveAllowedValue, resolveQueryValue, resolveSearchTerm } from "@/lib/pagination";
import { MOCK_ACTOR } from "@/mocks/data";
import { getAssignmentOptions, listUsers } from "@/mocks/queries";
import type { RawSearchParams } from "@/types/pagination";

export const metadata: Metadata = { title: "Users" };

export default async function UsersPage({ searchParams }: { searchParams: Promise<RawSearchParams> }) {
  const params = await searchParams;
  const [result, options] = await Promise.all([listUsers(params), getAssignmentOptions()]);
  const search = resolveSearchTerm(params);
  const status = resolveAllowedValue(params, TABLE_QUERY_KEYS.STATUS, RECORD_STATUS_VALUES);
  const rolePublicId = resolveQueryValue(params, TABLE_QUERY_KEYS.ROLE);

  return (
    <PageContainer>
      <PageHeader title="Users" description="Manage user accounts, branch assignments and role assignments." />
      <UsersWorkspace
        items={result.items}
        meta={result.meta}
        isFiltered={Boolean(search || status || rolePublicId)}
        actorUserPublicId={MOCK_ACTOR.user.publicId}
        actorIsSuperAdmin={MOCK_ACTOR.user.role.isSuperAdmin}
        options={options}
        workspaceBranchPublicId={MOCK_ACTOR.user.branch.publicId}
        exportFilters={{
          ...(search ? { search } : {}),
          ...(status ? { status } : {}),
          ...(rolePublicId ? { rolePublicId } : {}),
        }}
      />
    </PageContainer>
  );
}
