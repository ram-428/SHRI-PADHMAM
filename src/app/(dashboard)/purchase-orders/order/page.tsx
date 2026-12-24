import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { PageContainer } from "@/components/layout/page-container";
import { PERMISSIONS } from "@/constants/permissions";
import { ROUTES } from "@/constants/routes";
import { PurchaseOrderForm } from "@/features/purchase-orders/components/purchase-order-form";
import { PurchaseOrderPrint } from "@/features/purchase-orders/components/purchase-order-print";
import { PurchaseOrderView } from "@/features/purchase-orders/components/purchase-order-view";
import { isEditable } from "@/features/purchase-orders/definitions";
import { hasPermission } from "@/lib/authorization";
import { NotFoundError } from "@/lib/errors";
import { requirePagePermission } from "@/server/page-auth";
import { getPoContext, getPurchaseOrder, poRights } from "@/server/services/purchase-orders";
import { DEFAULT_TIME_ZONE } from "@/utils/format";

export const metadata: Metadata = { title: "Purchase Order" };

type Params = Record<string, string | string[] | undefined>;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

/** No id: a new order. With an id: the order, or its form when `mode=edit` is allowed. */
export default async function PurchaseOrderPage({
  searchParams,
}: {
  searchParams: Promise<Params>;
}) {
  const actor = await requirePagePermission(PERMISSIONS.PURCHASE_ORDER.VIEW);
  const params = await searchParams;
  const id = first(params.id);
  const rights = poRights(actor);

  const detail = id
    ? await getPurchaseOrder(actor, id).catch((error: unknown) => {
        if (error instanceof NotFoundError) notFound();
        throw error;
      })
    : null;

  const editing = detail
    ? first(params.mode) === "edit" && rights.edit && isEditable(detail.status)
    : true;
  if (!detail && !rights.create) redirect(ROUTES.PURCHASE_ORDERS);

  return (
    <PageContainer>
      {detail && first(params.mode) === "print" ? (
        <PurchaseOrderPrint order={detail} />
      ) : editing ? (
        <PurchaseOrderForm
          // A different order, or a newer copy of it, is a fresh form.
          key={detail ? `${detail.publicId}|${detail.version}` : "new"}
          context={await getPoContext(actor)}
          detail={detail}
          today={new Intl.DateTimeFormat("en-CA", { timeZone: DEFAULT_TIME_ZONE }).format(
            new Date(),
          )}
        />
      ) : (
        <PurchaseOrderView
          order={detail!}
          rights={rights}
          canReceive={hasPermission(actor, PERMISSIONS.GOODS_RECEIPT.CREATE)}
        />
      )}
    </PageContainer>
  );
}
