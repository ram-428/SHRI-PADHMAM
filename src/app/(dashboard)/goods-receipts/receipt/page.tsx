import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { PageContainer } from "@/components/layout/page-container";
import { PERMISSIONS } from "@/constants/permissions";
import { ROUTES } from "@/constants/routes";
import { GoodsReceiptForm } from "@/features/goods-receipts/components/goods-receipt-form";
import { GoodsReceiptPrint } from "@/features/goods-receipts/components/goods-receipt-print";
import { GoodsReceiptView } from "@/features/goods-receipts/components/goods-receipt-view";
import { hasPermission } from "@/lib/authorization";
import { NotFoundError } from "@/lib/errors";
import { getSelectedBranch } from "@/server/branch-context";
import { db } from "@/server/db";
import { requirePagePermission } from "@/server/page-auth";
import {
  getGoodsReceipt,
  getGrnContext,
  grnRights,
} from "@/server/services/goods-receipts";
import { DEFAULT_TIME_ZONE } from "@/utils/format";

export const metadata: Metadata = { title: "Goods Receipt Note" };

type Params = Record<string, string | string[] | undefined>;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

/** No id: a new receipt. With an id: the receipt, or its form / print sheet with `mode`. */
export default async function GoodsReceiptPage({ searchParams }: { searchParams: Promise<Params> }) {
  const actor = await requirePagePermission(PERMISSIONS.GOODS_RECEIPT.VIEW);
  const params = await searchParams;
  const id = first(params.id);
  const mode = first(params.mode);
  const rights = grnRights(actor);

  const detail = id
    ? await getGoodsReceipt(actor, id).catch((error: unknown) => {
        if (error instanceof NotFoundError) notFound();
        throw error;
      })
    : null;
  if (!detail && !rights.create) redirect(ROUTES.GOODS_RECEIPTS);

  if (detail && mode === "print") {
    return (
      <PageContainer>
        <GoodsReceiptPrint grn={detail} />
      </PageContainer>
    );
  }
  if (detail && !(mode === "edit" && rights.edit && detail.qcStatus === "Pending")) {
    return (
      <PageContainer>
        <GoodsReceiptView
          grn={detail}
          rights={rights}
          qcView={hasPermission(actor, PERMISSIONS.GRN_QC.VIEW)}
          qcEnter={hasPermission(actor, PERMISSIONS.GRN_QC.CREATE)}
        />
      </PageContainer>
    );
  }

  const [context, branch, organization] = await Promise.all([
    getGrnContext(actor, detail?.publicId),
    getSelectedBranch(actor),
    db().then((col) => col.organization.findOne({})),
  ]);
  return (
    <PageContainer>
      <GoodsReceiptForm
        // A different receipt, or a newer copy of it, is a fresh form.
        key={detail ? `${detail.publicId}|${detail.version}` : first(params.po) || "new"}
        context={context}
        detail={detail}
        initialPo={first(params.po)}
        today={new Intl.DateTimeFormat("en-CA", { timeZone: DEFAULT_TIME_ZONE }).format(new Date())}
        company={organization?.name ?? ""}
        unit={branch.name}
      />
    </PageContainer>
  );
}
