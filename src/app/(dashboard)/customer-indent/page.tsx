import type { Metadata } from "next";

import { PageContainer } from "@/components/layout/page-container";
import { PERMISSIONS } from "@/constants/permissions";
import { ManageIndents } from "@/features/customer-indent/components/manage-indents";
import { hasPermission } from "@/lib/authorization";
import { getSelectedBranch } from "@/server/branch-context";
import { requirePagePermission } from "@/server/page-auth";
import { listIndents } from "@/server/services/customer-indents";

export const metadata: Metadata = { title: "Manage Indents" };

export default async function ManageIndentsPage() {
  const actor = await requirePagePermission(PERMISSIONS.CUSTOMER_INDENT.VIEW);
  const [indents, branch] = await Promise.all([listIndents(actor), getSelectedBranch(actor)]);
  return (
    <PageContainer>
      <ManageIndents
        indents={indents}
        branchName={branch.name}
        canCreate={hasPermission(actor, PERMISSIONS.CUSTOMER_INDENT.CREATE)}
        canEdit={hasPermission(actor, PERMISSIONS.CUSTOMER_INDENT.EDIT)}
        canDelete={hasPermission(actor, PERMISSIONS.CUSTOMER_INDENT.DELETE)}
      />
    </PageContainer>
  );
}
