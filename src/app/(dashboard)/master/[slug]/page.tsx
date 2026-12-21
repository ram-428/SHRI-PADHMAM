import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { ROUTES } from "@/constants/routes";

import { PageContainer } from "@/components/layout/page-container";
import { masterPermission } from "@/constants/permissions";
import { MasterWorkspace } from "@/features/masters/components/master-workspace";
import { NumberingWorkspace } from "@/features/masters/components/numbering-workspace";
import { MASTER_DEFS, isMasterSlug, type SpecRow } from "@/features/masters/definitions";
import { hasPermission } from "@/lib/authorization";
import { getSelectedBranch } from "@/server/branch-context";
import { requirePagePermission } from "@/server/page-auth";
import { getLookups, getMasterContext, listMaster, listNumbering } from "@/server/services/masters";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  return { title: isMasterSlug(slug) ? MASTER_DEFS[slug].title : "Masters" };
}

export default async function MasterPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!isMasterSlug(slug)) notFound();
  if (slug === "companies") redirect(ROUTES.SETTINGS_COMPANY);
  const actor = await requirePagePermission(masterPermission(slug, "view"));

  if (slug === "number-settings") {
    const [rows, ctx] = await Promise.all([listNumbering(actor), getMasterContext(actor)]);
    return (
      <PageContainer>
        <NumberingWorkspace
          rows={rows}
          ctx={ctx}
          canEdit={hasPermission(actor, masterPermission("number-settings", "edit"))}
        />
      </PageContainer>
    );
  }

  const branch = await getSelectedBranch(actor);
  const [records, lookups, mappings] = await Promise.all([
    listMaster(slug, branch.code),
    getLookups(branch.code),
    slug === "items" ? listMaster("item-characteristics", branch.code) : Promise.resolve([]),
  ]);
  // Item Master shows each item's mapped characteristics (read-only) when you open it.
  const itemCharacteristics = Object.fromEntries(
    mappings.map((m) => [
      String(m.item),
      { mappingId: m.id, specifications: (m.specifications ?? []) as SpecRow[] },
    ]),
  );
  // Every master has its own permissions (the Branch master uses the Branches ones). A company
  // is never created or deleted here.
  const canCreate = slug !== "companies" && hasPermission(actor, masterPermission(slug, "create"));
  const canEdit = hasPermission(actor, masterPermission(slug, "edit"));
  const canDelete = slug !== "companies" && hasPermission(actor, masterPermission(slug, "delete"));

  return (
    <PageContainer>
      <MasterWorkspace
        key={slug}
        slug={slug}
        records={records}
        lookups={lookups}
        canCreate={canCreate}
        canEdit={canEdit}
        canDelete={canDelete}
        itemCharacteristics={slug === "items" ? itemCharacteristics : undefined}
      />
    </PageContainer>
  );
}
