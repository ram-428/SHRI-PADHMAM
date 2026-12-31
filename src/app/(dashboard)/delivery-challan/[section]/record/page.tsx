import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import type { ReactNode } from "react";

import { PageContainer } from "@/components/layout/page-container";
import { PERMISSIONS } from "@/constants/permissions";
import { ChallanView } from "@/features/delivery-challan/components/challan-view";
import { ContractorForm } from "@/features/delivery-challan/components/contractor-form";
import { CpoForm } from "@/features/delivery-challan/components/cpo-form";
import { HistoricalForm } from "@/features/delivery-challan/components/historical-form";
import { InwardForm } from "@/features/delivery-challan/components/inward-form";
import { PackingForm } from "@/features/delivery-challan/components/packing-form";
import { ReturnForm } from "@/features/delivery-challan/components/return-form";
import {
  SECTION_TITLES,
  isSection,
  recordHref,
  sectionHref,
  type DocModel,
  type Section,
} from "@/features/delivery-challan/definitions";
import { hasPermission } from "@/lib/authorization";
import { NotFoundError } from "@/lib/errors";
import { requirePagePermission } from "@/server/page-auth";
import {
  contractorDcView,
  findContractorDc,
  findInward,
  getContractorContext,
  getInwardContext,
  inwardView,
} from "@/server/services/delivery/contractor";
import { customerPoView, findCustomerPo, getCpoContext } from "@/server/services/delivery/customer-po";
import { todayIso } from "@/server/services/delivery/shared";
import {
  findPurchaseReturn,
  getReturnContext,
  purchaseReturnView,
} from "@/server/services/delivery/purchase-returns";
import {
  findPackingList,
  getHistoricalContext,
  getPackingContext,
  packingListView,
  salesDcView,
} from "@/server/services/delivery/sales";
import type { ActorContext } from "@/types/session";

type Params = Record<string, string | string[] | undefined>;
type Props = { params: Promise<{ section: string }>; searchParams: Promise<Params> };
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { section } = await params;
  return { title: isSection(section) ? SECTION_TITLES[section] : "Delivery Challan" };
}

const PERMISSION = {
  sales: PERMISSIONS.SALES_DC,
  "purchase-returns": PERMISSIONS.PURCHASE_RETURN,
  returnable: PERMISSIONS.CONTRACTOR_DC,
  inward: PERMISSIONS.CONTRACTOR_INWARD,
  "packing-lists": PERMISSIONS.PACKING_LIST,
  "customer-po": PERMISSIONS.CUSTOMER_PO,
} as const;

const VIEWS: Record<Section, (actor: ActorContext, id: string) => Promise<DocModel>> = {
  sales: salesDcView,
  "purchase-returns": purchaseReturnView,
  returnable: contractorDcView,
  inward: inwardView,
  "packing-lists": packingListView,
  "customer-po": customerPoView,
};

/** The new or edit form of a module. `id` is "" for a new record. */
async function form(section: Section, actor: ActorContext, id: string, dcId: string): Promise<ReactNode> {
  const today = todayIso();
  // A different record, or a newer copy of it, is a fresh form.
  switch (section) {
    case "sales":
      return <HistoricalForm context={await getHistoricalContext(actor)} />;
    case "customer-po": {
      const po = id ? await findCustomerPo(actor, id) : null;
      return (
        <CpoForm
          key={id || "new"}
          today={today}
          context={await getCpoContext(actor)}
          initial={po && { no: po.no, customerId: po.customerId, address: po.address }}
        />
      );
    }
    case "packing-lists": {
      const d = id ? await findPackingList(actor, id) : null;
      return (
        <PackingForm
          key={d ? d.updatedAt.toISOString() : "new"}
          today={today}
          context={await getPackingContext(actor)}
          initial={
            d && {
              publicId: d.publicId,
              version: d.updatedAt.toISOString(),
              no: d.no,
              date: d.date,
              customerId: d.customerId,
              warehouse: d.warehouse,
              indentNo: d.indentNo,
              gst: d.gst,
              invoiceNo: d.invoiceNo,
              invoiceDate: d.invoiceDate,
              transporterId: d.transporterId ?? "",
              transporter: d.transporter,
              truck: d.truck,
              driver: d.driver,
              mobile: d.mobile,
              rows: d.rows.map(({ item, batch, boxes, unitsPerBox }) => ({ item, batch, boxes, unitsPerBox })),
            }
          }
        />
      );
    }
    case "purchase-returns": {
      const d = id ? await findPurchaseReturn(actor, id) : null;
      return (
        <ReturnForm
          key={d ? d.updatedAt.toISOString() : "new"}
          today={today}
          context={await getReturnContext(actor)}
          initial={
            d && {
              publicId: d.publicId,
              version: d.updatedAt.toISOString(),
              no: d.no,
              date: d.date,
              supplierId: d.supplierId,
              grnPublicId: d.grnPublicId,
              transporter: d.transporter,
              truck: d.truck,
              purpose: d.purpose,
              remarks: d.remarks,
              lines: d.lines.map(({ poLine, qty }) => ({ poLine, qty })),
            }
          }
        />
      );
    }
    case "returnable": {
      const d = id ? await findContractorDc(actor, id) : null;
      return (
        <ContractorForm
          key={d ? d.updatedAt.toISOString() : "new"}
          today={today}
          context={await getContractorContext(actor)}
          initial={
            d && {
              publicId: d.publicId,
              version: d.updatedAt.toISOString(),
              no: d.no,
              date: d.date,
              dueDate: d.dueDate,
              contractorId: d.contractorId,
              indentNo: d.indentNo,
              productItem: d.productItem ?? "",
              workOrder: d.workOrder,
              purpose: d.purpose,
              operation: d.operation,
              wastage: d.wastage,
              transporterId: d.transporterId ?? "",
              transporter: d.transporter,
              truck: d.truck,
              remarks: d.remarks,
              instructions: d.instructions,
              // Stock batches of the same raw material are shown as one row.
              lines: [...d.lines.reduce((m, l) => m.set(l.item, (m.get(l.item) ?? 0) + l.qty), new Map<string, number>())].map(
                ([item, qty]) => ({ item, qty: Math.round(qty * 1000) / 1000 }),
              ),
              outputItem: d.output.item,
              expected: d.output.expected,
            }
          }
        />
      );
    }
    case "inward": {
      const d = id ? await findInward(actor, id) : null;
      return (
        <InwardForm
          key={d ? d.updatedAt.toISOString() : dcId || "new"}
          today={today}
          dcId={dcId}
          challans={await getInwardContext(actor, d?.publicId)}
          initial={
            d && {
              publicId: d.publicId,
              version: d.updatedAt.toISOString(),
              no: d.no,
              date: d.date,
              dcPublicId: d.dcPublicId,
              contractorDocNo: d.contractorDocNo,
              contractorDocDate: d.contractorDocDate,
              receivedQty: d.receivedQty,
              remarks: d.remarks,
              lines: d.lines.map(({ lotId, consumed, returned, rejected, scrap }) => ({
                lotId,
                consumed,
                returned,
                rejected,
                scrap,
              })),
            }
          }
        />
      );
    }
  }
}

/** No id: a new record. With an id: the record, its print sheet, or its form when `mode=edit`. */
export default async function ChallanRecordPage({ params, searchParams }: Props) {
  const { section } = await params;
  if (!isSection(section)) notFound();
  const actor = await requirePagePermission(PERMISSION[section].VIEW);
  const query = await searchParams;
  const id = first(query.id);
  const mode = first(query.mode);

  try {
    let content: ReactNode;
    if (!id) {
      if (!hasPermission(actor, PERMISSION[section].CREATE)) redirect(sectionHref(section));
      content = await form(section, actor, "", first(query.dc));
    } else {
      const doc = await VIEWS[section](actor, id);
      if (mode === "edit") {
        // Only a record that offers editing opens its form.
        if (!doc.actions.includes("edit") && !doc.actions.includes("revise")) redirect(recordHref(section, id));
        content = await form(section, actor, id, "");
      } else {
        content = <ChallanView key={doc.version} section={section} doc={doc} print={mode === "print"} today={todayIso()} />;
      }
    }
    return <PageContainer>{content}</PageContainer>;
  } catch (error) {
    if (error instanceof NotFoundError) notFound();
    throw error;
  }
}
