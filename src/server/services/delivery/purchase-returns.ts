/** Supplier returns against an inspected goods receipt: QC-rejected material first, then stock. */
import { PERMISSIONS } from "@/constants/permissions";
import {
  qtyByUom,
  type DocModel,
  type ListModel,
  type ReturnContext,
  type ReturnInput,
} from "@/features/delivery-challan/definitions";
import { roundQty } from "@/features/goods-receipts/definitions";
import { stockLotId } from "@/features/stock-register/definitions";
import { hasPermission } from "@/lib/authorization";
import { NotFoundError } from "@/lib/errors";
import type { ActorContext } from "@/types/session";
import { formatDate } from "@/utils/format";

import { audit } from "../../audit";
import { newPublicId } from "../../crypto";
import { db } from "../../db";
import { listMaster } from "../masters";
import { loadLots, postStockMoves } from "../stock-register";
import {
  STALE,
  actorName,
  addressOf,
  companyHeader,
  fail,
  insertNumbered,
  scope,
  text,
  todayIso,
  validDate,
} from "./shared";

const P = PERMISSIONS.PURCHASE_RETURN;

async function loadContext(branchCode: string): Promise<ReturnContext> {
  const col = await db();
  const [inspections, receipts, returns, { lots }, suppliers] = await Promise.all([
    col.grnQc.find({ branchCode }).sort({ createdAt: -1 }).toArray(),
    col.goodsReceipts.find({ branchCode }).toArray(),
    col.purchaseReturns.find({ branchCode, status: "Released" }).toArray(),
    loadLots(branchCode),
    listMaster("suppliers", branchCode),
  ]);
  const receiptById = new Map(receipts.map((r) => [r.publicId, r]));
  const available = new Map(lots.map((l) => [l.id, l.available]));
  const sentBack = new Map<string, number>();
  for (const r of returns)
    for (const l of r.lines) {
      const id = stockLotId(r.grnPublicId, l.poLine);
      sentBack.set(id, roundQty((sentBack.get(id) ?? 0) + l.fromRejected));
    }
  const grns = inspections.flatMap((q) => {
    const receipt = receiptById.get(q.grnPublicId);
    if (!receipt) return [];
    const lines = q.lines.map((l) => {
      const id = stockLotId(q.grnPublicId, l.poLine);
      const rejected = roundQty(Math.max(0, l.rejected - (sentBack.get(id) ?? 0)));
      return {
        poLine: l.poLine,
        item: l.item,
        name: l.name,
        uom: l.uom,
        rejected,
        returnable: roundQty(rejected + (available.get(id) ?? 0)),
      };
    });
    return [
      {
        publicId: q.grnPublicId,
        no: receipt.no,
        date: receipt.date,
        supplierId: receipt.supplierId,
        documentNo: receipt.documentNo,
        documentDate: receipt.documentDate,
        rejectedOpen: lines.some((l) => l.rejected > 0),
        lines: lines.filter((l) => l.returnable > 0),
      },
    ];
  });
  const withGrn = new Set(grns.filter((g) => g.lines.length).map((g) => g.supplierId));
  return {
    suppliers: suppliers
      .filter((s) => withGrn.has(s.id))
      .map((s) => ({
        id: s.id,
        name: text(s.name),
        address: addressOf({
          address1: s.corpAddress1,
          address2: s.corpAddress2,
          city: s.corpCity,
          district: s.corpDistrict,
          state: s.corpState,
          pincode: s.corpPincode,
        }),
      })),
    grns,
  };
}

export async function getReturnContext(actor: ActorContext) {
  const branch = await scope(actor, P.VIEW);
  return loadContext(branch.code);
}

export async function findPurchaseReturn(actor: ActorContext, publicId: string) {
  const branch = await scope(actor, P.VIEW);
  const doc = await (await db()).purchaseReturns.findOne({ publicId, branchCode: branch.code });
  if (!doc) throw new NotFoundError();
  return doc;
}

export async function listPurchaseReturns(actor: ActorContext): Promise<ListModel> {
  const branch = await scope(actor, P.VIEW);
  const docs = await (await db()).purchaseReturns
    .find({ branchCode: branch.code })
    .sort({ createdAt: -1 })
    .toArray();
  return {
    columns: [
      { label: "DC No." },
      { label: "Date" },
      { label: "GRN No." },
      { label: "Supplier Invoice / DC No." },
      { label: "Supplier" },
      { label: "Quantity" },
    ],
    rows: docs.map((d) => ({
      id: d.publicId,
      cells: [d.no, formatDate(d.date), d.grnNo, d.documentNo || "—", d.supplierName, qtyByUom(d.lines)],
      status: d.status,
      party: d.supplierName,
      date: d.date,
      canEdit: d.status === "Draft" && hasPermission(actor, P.EDIT),
    })),
  };
}

export async function purchaseReturnView(actor: ActorContext, publicId: string): Promise<DocModel> {
  const d = await findPurchaseReturn(actor, publicId);
  return {
    publicId,
    no: d.no,
    heading: "Purchase Return Delivery Challan",
    status: d.status,
    version: d.updatedAt.toISOString(),
    company: await companyHeader(d.branchCode),
    fields: [
      ["Date", formatDate(d.date)],
      ["Supplier / Consignee", d.supplierName],
      ["Supplier Address", d.address],
      ["GRN No.", d.grnNo],
      ["Original Invoice / DC No.", d.documentNo],
      ["Original Invoice / DC Date", d.documentDate ? formatDate(d.documentDate) : ""],
      ["Transporter", d.transporter],
      ["Vehicle No.", d.truck],
      ["Reason", d.purpose],
      ["Remarks", d.remarks],
    ],
    tables: [
      {
        title: "Purchase return items",
        columns: [{ label: "Item" }, { label: "UOM" }, { label: "Return Qty", align: "right" }],
        rows: d.lines.map((l) => [l.name, l.uom, String(l.qty)]),
      },
    ],
    notes: [],
    actions: d.status === "Draft" && hasPermission(actor, P.EDIT) ? ["edit"] : [],
    printBlock: d.status === "Draft" ? "Release the purchase return before printing." : null,
    link: { href: `/goods-receipts/receipt?id=${d.grnPublicId}`, label: "View original GRN" },
  };
}

export async function savePurchaseReturn(actor: ActorContext, input: ReturnInput) {
  const branch = await scope(actor, input.publicId ? P.EDIT : P.CREATE);
  const col = await db();
  const existing = input.publicId ? await findPurchaseReturn(actor, input.publicId) : null;
  if (existing) {
    if (existing.status !== "Draft") fail("A released purchase return cannot be changed.");
    if (existing.updatedAt.toISOString() !== input.version) fail(STALE);
  }
  if (!validDate(input.date) || input.date > todayIso()) fail("Enter a valid DC date, not after today.");
  if (!text(input.purpose)) fail("Enter the reason for the purchase return.");
  const context = await loadContext(branch.code);
  const grn = context.grns.find((g) => g.publicId === input.grnPublicId);
  if (!grn) return fail("Select an inspected goods receipt.");
  const supplier = context.suppliers.find((s) => s.id === grn.supplierId);
  if (!supplier) return fail("Nothing is left to return on this goods receipt.");
  if (new Set(input.lines.map((l) => l.poLine)).size !== input.lines.length)
    fail("Each item can appear only once.");
  const lines = input.lines
    .filter((l) => l.qty !== 0)
    .map((l) => {
      const source = grn.lines.find((g) => g.poLine === l.poLine);
      if (!source) return fail("All items must belong to the selected goods receipt.");
      if (!(l.qty > 0)) return fail(`${source.name}: enter a return quantity above zero.`);
      if (l.qty > source.returnable)
        return fail(`${source.name}: only ${source.returnable} ${source.uom} can be returned.`);
      const fromRejected = Math.min(l.qty, source.rejected);
      return {
        poLine: l.poLine,
        item: source.item,
        name: source.name,
        uom: source.uom,
        qty: l.qty,
        fromRejected,
        fromStock: roundQty(l.qty - fromRejected),
      };
    });
  if (!lines.length) fail("Enter a return quantity for at least one item.");

  const now = new Date();
  const fields = {
    date: input.date,
    supplierId: supplier.id,
    supplierName: supplier.name,
    address: supplier.address,
    grnPublicId: grn.publicId,
    grnNo: grn.no,
    documentNo: grn.documentNo,
    documentDate: grn.documentDate,
    transporter: text(input.transporter),
    truck: text(input.truck),
    purpose: text(input.purpose),
    remarks: text(input.remarks),
    lines,
    updatedAt: now,
  };

  // Saved as a draft first; releasing moves the stock and only then marks it released.
  let publicId: string;
  let no: string;
  let updatedAt = now;
  if (existing) {
    const result = await col.purchaseReturns.updateOne(
      { publicId: existing.publicId, updatedAt: existing.updatedAt },
      { $set: fields },
    );
    if (!result.matchedCount) fail(STALE);
    ({ publicId, no } = existing);
  } else {
    publicId = newPublicId("prd");
    ({ no } = await insertNumbered(actor, col.purchaseReturns, "PRDC", {
      publicId,
      status: "Draft",
      createdByName: actorName(actor),
      createdAt: now,
      ...fields,
    }));
  }
  if (input.release) {
    const released = await col.purchaseReturns.updateOne(
      { publicId, status: "Draft", updatedAt },
      { $set: { status: "Released", updatedAt: (updatedAt = new Date()) } },
    );
    if (!released.matchedCount) fail(STALE);
    try {
      await postStockMoves(
        actor,
        "Purchase Return",
        no,
        input.date,
        lines.filter((l) => l.fromStock > 0).map((l) => ({ lotId: stockLotId(grn.publicId, l.poLine), qty: l.fromStock })),
      );
    } catch (error) {
      await col.purchaseReturns.updateOne({ publicId }, { $set: { status: "Draft" } });
      throw error;
    }
  }
  await audit(
    actor,
    existing ? "UPDATE" : "CREATE",
    "Purchase Return DC",
    publicId,
    `${input.release ? "Released" : "Saved draft"} ${no}`,
  );
  return { publicId, no };
}
