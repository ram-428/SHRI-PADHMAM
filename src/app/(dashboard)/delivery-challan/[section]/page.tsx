import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { PageContainer } from "@/components/layout/page-container";
import { PERMISSIONS } from "@/constants/permissions";
import { ChallanList } from "@/features/delivery-challan/components/challan-list";
import { SECTION_TITLES, isSection, type Section } from "@/features/delivery-challan/definitions";
import { hasPermission } from "@/lib/authorization";
import { getSelectedBranch } from "@/server/branch-context";
import { requirePagePermission } from "@/server/page-auth";
import { listContractorDcs, listInwards } from "@/server/services/delivery/contractor";
import { listCustomerPos } from "@/server/services/delivery/customer-po";
import { listPurchaseReturns } from "@/server/services/delivery/purchase-returns";
import { listPackingLists, listSalesDcs } from "@/server/services/delivery/sales";

const SECTION_CONFIG = {
  sales: { permissions: PERMISSIONS.SALES_DC, list: listSalesDcs },
  "purchase-returns": { permissions: PERMISSIONS.PURCHASE_RETURN, list: listPurchaseReturns },
  returnable: { permissions: PERMISSIONS.CONTRACTOR_DC, list: listContractorDcs },
  inward: { permissions: PERMISSIONS.CONTRACTOR_INWARD, list: listInwards },
  "packing-lists": { permissions: PERMISSIONS.PACKING_LIST, list: listPackingLists },
  "customer-po": { permissions: PERMISSIONS.CUSTOMER_PO, list: listCustomerPos },
} satisfies Record<Section, unknown>;

type Props = { params: Promise<{ section: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { section } = await params;
  return { title: isSection(section) ? SECTION_TITLES[section] : "Delivery Challan" };
}

export default async function ChallanListPage({ params }: Props) {
  const { section } = await params;
  if (!isSection(section)) notFound();
  const { permissions, list } = SECTION_CONFIG[section];
  const actor = await requirePagePermission(permissions.VIEW);
  const [model, branch] = await Promise.all([list(actor), getSelectedBranch(actor)]);

  // The Sales DC page offers the Packing Lists that can be converted now.
  const convertible =
    section === "sales" &&
    hasPermission(actor, PERMISSIONS.SALES_DC.CREATE) &&
    hasPermission(actor, PERMISSIONS.PACKING_LIST.VIEW)
      ? (await listPackingLists(actor)).rows
          .filter((r) => r.convertBlock === "")
          .map((r) => ({ id: r.id, name: `${r.cells[0]} · ${r.party}` }))
      : [];

  return (
    <PageContainer>
      <ChallanList
        key={section}
        section={section}
        model={model}
        branchName={branch.name}
        canCreate={hasPermission(actor, permissions.CREATE)}
        canExport={hasPermission(actor, permissions.EXPORT)}
        convertible={convertible}
      />
    </PageContainer>
  );
}
