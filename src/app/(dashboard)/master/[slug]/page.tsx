import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { PageContainer } from "@/components/layout/page-container";
import { PERMISSIONS } from "@/constants/permissions";
import { MasterWorkspace } from "@/features/masters/components/master-workspace";
import { NumberingWorkspace } from "@/features/masters/components/numbering-workspace";
import { MASTER_DEFS, isMasterSlug, type SpecRow } from "@/features/masters/definitions";
import { hasPermission } from "@/lib/authorization";
import { getSelectedBranch } from "@/server/branch-context";
import { requirePagePermission } from "@/server/page-auth";
import { getLookups, getMasterContext, listMaster, listNumbering } from "@/server/services/masters";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  return { title: isMasterSlug(slug) ? MASTER_DEFS[slug].title : "Masters" };
}

export default async function MasterPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!isMasterSlug(slug)) notFound();
  const actor = await requirePagePermission(PERMISSIONS.MASTERS.VIEW);

  if (slug === "number-settings") {
    const [rows, ctx] = await Promise.all([listNumbering(actor), getMasterContext(actor)]);
    return (
      <PageContainer>
        <NumberingWorkspace rows={rows} ctx={ctx} canEdit={hasPermission(actor, PERMISSIONS.MASTERS.EDIT)} />
      </PageContainer>
    );
  }

  const branch = await getSelectedBranch(actor);
  const [records, lookups, mappings] = await Promise.all([listMaster(slug, branch.code), getLookups(), slug === "items" ? listMaster("item-characteristics") : Promise.resolve([])]);
  // Item Master shows each item's mapped characteristics (read-only) when you open it.
  const itemCharacteristics = Object.fromEntries(mappings.map((m) => [String(m.item), { mappingId: m.id, specifications: (m.specifications ?? []) as SpecRow[] }]));
  // Company and Branch keep their own permissions (they are shared with Settings and user assignment).
  const canCreate = slug === "companies" ? false : slug === "branches" ? hasPermission(actor, PERMISSIONS.BRANCHES.CREATE) : hasPermission(actor, PERMISSIONS.MASTERS.CREATE);
  const canEdit = slug === "companies" ? hasPermission(actor, PERMISSIONS.COMPANY_DETAILS.EDIT) : slug === "branches" ? hasPermission(actor, PERMISSIONS.BRANCHES.EDIT) : hasPermission(actor, PERMISSIONS.MASTERS.EDIT);
  const canDelete = slug === "companies" ? false : slug === "branches" ? hasPermission(actor, PERMISSIONS.BRANCHES.DELETE) : hasPermission(actor, PERMISSIONS.MASTERS.DELETE);

  return (
    <PageContainer>
      <MasterWorkspace key={slug} slug={slug} records={records} lookups={lookups} canCreate={canCreate} canEdit={canEdit} canDelete={canDelete} itemCharacteristics={slug === "items" ? itemCharacteristics : undefined} />
    </PageContainer>
  );
}
