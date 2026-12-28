import { PERMISSIONS } from "@/constants/permissions";
import { DATE_PATTERN } from "@/features/customer-indent/definitions";
import {
  CERTIFICATE_OPTIONS,
  COA_OPTIONS,
  DELIVERY_OPTIONS,
  FREIGHT_BILLING_OPTIONS,
  FREIGHT_OPTIONS,
  PURCHASE_TYPES,
  RECEIVABLE_PO_STATUSES,
  WHOLE_UOMS,
  costCalc,
  roundQty,
  type GrnContext,
  type GrnDetail,
  type GrnLine,
  type GrnListItem,
  type GrnPo,
  type GrnRights,
} from "@/features/goods-receipts/definitions";
import { decimalPlaces, uomDecimals } from "@/features/masters/definitions";
import { assertPermission, hasPermission } from "@/lib/authorization";
import { NotFoundError, ValidationError } from "@/lib/errors";
import type { ActorContext } from "@/types/session";
import { DEFAULT_TIME_ZONE } from "@/utils/format";

import { audit } from "../audit";
import { getSelectedBranch } from "../branch-context";
import { newPublicId } from "../crypto";
import { db } from "../db";
import type { GoodsReceiptDoc, PurchaseOrderDoc } from "../models";
import { getMasterContext, listMaster } from "./masters";

const text = (v: unknown) => String(v ?? "").trim();

/** A business-rule failure shown to the user as-is. */
const fail = (message: string): never => {
  throw new ValidationError(message, { fieldErrors: [{ field: "root", message }] });
};

const STALE = "This goods receipt was changed by someone else. Reload the page and try again.";
const MAX_AMOUNT = 1e9;

export function grnRights(actor: ActorContext): GrnRights {
  return {
    create: hasPermission(actor, PERMISSIONS.GOODS_RECEIPT.CREATE),
    edit: hasPermission(actor, PERMISSIONS.GOODS_RECEIPT.EDIT),
    export: hasPermission(actor, PERMISSIONS.GOODS_RECEIPT.EXPORT),
  };
}

const actorName = (actor: ActorContext) => `${actor.user.firstName} ${actor.user.lastName}`.trim();
const todayIso = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: DEFAULT_TIME_ZONE }).format(new Date());

// ---------------------------------------------------------------- balances

/** Quantity received so far on each line of an order, over every receipt but `exceptGrn`. */
async function receivedByLine(
  poPublicId: string,
  exceptGrn?: string,
): Promise<Map<number, number>> {
  const receipts = await (await db()).goodsReceipts.find({ poPublicId }).toArray();
  const received = new Map<number, number>();
  for (const r of receipts) {
    if (r.publicId === exceptGrn) continue;
    for (const l of r.lines) received.set(l.poLine, roundQty((received.get(l.poLine) ?? 0) + l.received));
  }
  return received;
}

export async function decimalsOf(branchCode: string) {
  const uoms = await listMaster("uoms", branchCode);
  const list = uoms.map((u) => ({ symbol: text(u.symbol), decimals: Number(u.decimals ?? 3) }));
  return (uom: string) => (WHOLE_UOMS.has(uom.toUpperCase()) ? 0 : uomDecimals(list, uom));
}

/**
 * Issued orders of the branch that still have something to receive. When a receipt is being
 * changed, `editing` is left out of the balances, so its own quantities can be re-entered, and
 * its order is offered even if it has nothing else left.
 */
export async function getGrnContext(actor: ActorContext, editing?: string): Promise<GrnContext> {
  assertPermission(actor, PERMISSIONS.GOODS_RECEIPT.VIEW);
  const branch = await getSelectedBranch(actor);
  const col = await db();
  const [orders, decimals, own] = await Promise.all([
    col.purchaseOrders.find({ branchCode: branch.code, status: { $in: [...RECEIVABLE_PO_STATUSES] } }).sort({ createdAt: -1 }).toArray(),
    decimalsOf(branch.code),
    editing ? col.goodsReceipts.findOne({ publicId: editing, branchCode: branch.code }) : null,
  ]);
  const receipts = await col.goodsReceipts
    .find({ branchCode: branch.code, poPublicId: { $in: orders.map((o) => o.publicId) } })
    .toArray();

  const eligible: GrnPo[] = [];
  for (const o of orders) {
    const received = new Map<number, number>();
    for (const r of receipts) {
      if (r.poPublicId !== o.publicId || r.publicId === editing) continue;
      for (const l of r.lines)
        received.set(l.poLine, roundQty((received.get(l.poLine) ?? 0) + l.received));
    }
    const lines = o.lines
      .map((l, poLine) => ({
        poLine,
        item: l.item,
        name: l.name,
        sap: l.sap ?? "",
        uom: l.uom,
        decimals: decimals(l.uom),
        delivery: l.delivery,
        ordered: l.qty,
        pending: roundQty(l.qty - (received.get(poLine) ?? 0)),
        rate: l.rate,
      }))
      .filter((l) => l.pending > 0);
    if (lines.length || o.publicId === own?.poPublicId)
      eligible.push({ publicId: o.publicId, no: o.no, date: o.date, supplierId: o.supplierId, lines });
  }

  const used = await col.goodsReceipts
    .find({ branchCode: branch.code, transporter: { $ne: "" } })
    .project<{ transporter: string }>({ transporter: 1 })
    .toArray();
  return {
    suppliers: [...new Map(orders.map((o) => [o.supplierId, o.supplier.name])).entries()]
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    orders: eligible,
    transporters: [...new Set(used.map((u) => u.transporter))].sort(),
  };
}

// ---------------------------------------------------------------- reads

/** Receipts of the branch selected in the header, newest first. */
export async function listGoodsReceipts(actor: ActorContext): Promise<GrnListItem[]> {
  assertPermission(actor, PERMISSIONS.GOODS_RECEIPT.VIEW);
  const branch = await getSelectedBranch(actor);
  const col = await db();
  const [docs, qc] = await Promise.all([
    col.goodsReceipts.find({ branchCode: branch.code }).sort({ createdAt: -1, seq: -1 }).toArray(),
    col.grnQc
      .find({ branchCode: branch.code })
      .project<{ grnPublicId: string; decision: string }>({ grnPublicId: 1, decision: 1 })
      .toArray(),
  ]);
  const decided = new Map(qc.map((q) => [q.grnPublicId, q.decision]));
  return docs.map((d) => ({
    qcStatus: decided.get(d.publicId) ?? "Pending",
    publicId: d.publicId,
    no: d.no,
    date: d.date,
    poNo: d.poNo,
    supplierName: d.supplierName,
    items: d.lines.length,
    total: d.totals.total,
  }));
}

async function findReceipt(actor: ActorContext, publicId: string): Promise<GoodsReceiptDoc> {
  const branch = await getSelectedBranch(actor);
  const doc = await (await db()).goodsReceipts.findOne({ publicId, branchCode: branch.code });
  if (!doc) throw new NotFoundError();
  return doc;
}

export async function getGoodsReceipt(actor: ActorContext, publicId: string): Promise<GrnDetail> {
  assertPermission(actor, PERMISSIONS.GOODS_RECEIPT.VIEW);
  const d = await findReceipt(actor, publicId);
  const [organization, branch, qc] = await Promise.all([
    (await db()).organization.findOne({}),
    getSelectedBranch(actor),
    (await db()).grnQc.findOne({ grnPublicId: d.publicId }),
  ]);
  return {
    qcStatus: qc?.decision ?? "Pending",
    publicId: d.publicId,
    company: organization?.name ?? "",
    unit: branch.name,
    no: d.no,
    date: d.date,
    supplierId: d.supplierId,
    supplierName: d.supplierName,
    poPublicId: d.poPublicId,
    poNo: d.poNo,
    poDate: d.poDate,
    documentNo: d.documentNo,
    documentDate: d.documentDate,
    gateNo: d.gateNo,
    gateDate: d.gateDate,
    boxCount: d.boxCount,
    coaEnclosed: d.coaEnclosed,
    certificate: d.certificate,
    transporter: d.transporter,
    freight: d.freight,
    freightBilled: d.freightBilled,
    freightAmount: d.freightAmount,
    delivery: d.delivery,
    collection: d.collection,
    handling: d.handling,
    lrNo: d.lrNo,
    lrDate: d.lrDate,
    lrDetails: d.lrDetails,
    purchaseType: d.purchaseType,
    lines: d.lines.map((l) => ({ ...l, landed: { ...l.landed } })),
    totals: { ...d.totals },
    history: d.history.map((h) => ({ action: h.action, by: h.by, at: h.at.toISOString() })),
    version: d.updatedAt.toISOString(),
  };
}

// ---------------------------------------------------------------- save

export interface GrnLineInput {
  poLine: number;
  received: number;
  batch: string;
  mfg: string;
  expiry: string;
  /** null = not entered. */
  duty: number | null;
  cess: number | null;
  gst: number | null;
}

export interface SaveGrnInput {
  /** Existing receipt to change; null to create. */
  publicId: string | null;
  /** `version` of the receipt being changed. */
  version: string | null;
  poPublicId: string;
  date: string;
  documentNo: string;
  documentDate: string;
  gateNo: string;
  gateDate: string;
  boxCount: string;
  coaEnclosed: string;
  certificate: string;
  transporter: string;
  freight: string;
  freightBilled: string;
  freightAmount: number;
  delivery: string;
  collection: number;
  handling: number;
  lrNo: string;
  lrDate: string;
  lrDetails: string;
  purchaseType: string;
  lines: GrnLineInput[];
}

const oneOf = (value: string, allowed: readonly string[]) => value === "" || allowed.includes(value);
const validDate = (v: string) => DATE_PATTERN.test(v) && !Number.isNaN(Date.parse(v));

/** Checks a receipt against its purchase order and prices the lines. */
async function build(
  actor: ActorContext,
  input: SaveGrnInput,
  existing: GoodsReceiptDoc | null,
): Promise<{ po: PurchaseOrderDoc; fields: Omit<GoodsReceiptDoc, "publicId" | "no" | "branchCode" | "year" | "seq" | "history" | "createdBy" | "createdAt" | "updatedAt"> }> {
  const branch = await getSelectedBranch(actor);
  const po = await (await db()).purchaseOrders.findOne({
    publicId: input.poPublicId,
    branchCode: branch.code,
  });
  if (!po) return fail("Choose an approved purchase order.");
  if (existing && existing.poPublicId !== po.publicId)
    fail("The purchase order of a saved receipt cannot be changed.");
  if (!(RECEIVABLE_PO_STATUSES as readonly string[]).includes(po.status))
    return fail(`A purchase order that is ${po.status.toLowerCase()} cannot receive material.`);

  if (!validDate(input.date)) fail("Enter a valid GRN date.");
  if (input.date < po.date) fail("The GRN date must not be before the PO date.");
  if (input.date > todayIso()) fail("The GRN date must not be in the future.");
  for (const [label, value] of [
    ["DC / Invoice date", input.documentDate],
    ["Gate entry date", input.gateDate],
    ["LR date", input.lrDate],
  ] as const)
    if (value && !validDate(value)) fail(`Enter a valid ${label}.`);

  const boxCount = text(input.boxCount);
  if (boxCount && !/^\d{1,9}$/.test(boxCount)) fail("No. of boxes must be a whole number.");
  if (!oneOf(input.coaEnclosed, COA_OPTIONS)) fail("Choose a valid COA / COI option.");
  if (!oneOf(input.certificate, CERTIFICATE_OPTIONS)) fail("Choose a valid test certificate option.");
  if (!oneOf(input.freight, FREIGHT_OPTIONS)) fail("Choose Paid or To Pay for freight.");
  if (!oneOf(input.freightBilled, FREIGHT_BILLING_OPTIONS)) fail("Choose a valid freight treatment.");
  if (!oneOf(input.delivery, DELIVERY_OPTIONS)) fail("Choose Door or Godown delivery.");
  if (!PURCHASE_TYPES.includes(input.purchaseType as (typeof PURCHASE_TYPES)[number]))
    fail("Select Domestic or Imported in Purchase Type.");

  for (const [label, value] of [
    ["Freight amount", input.freightAmount],
    ["Collection charge", input.collection],
    ["Handling charge", input.handling],
  ] as const)
    if (!(value >= 0) || value > MAX_AMOUNT) fail(`${label} must be zero or more.`);
  const freight = input.freight;
  const freightBilled = freight === "Paid" ? input.freightBilled : "";
  const freightAmount = freight && !(freight === "Paid" && freightBilled === "Supplier absorbs freight") ? input.freightAmount : 0;
  if (input.freightAmount > 0 && !freight) fail("Select Paid or To Pay for freight.");
  if (freight === "Paid" && input.freightAmount > 0 && !freightBilled)
    fail("Select whether supplier-paid freight is included in the supplier invoice or absorbed by the supplier.");
  if (freight === "To pay" && !input.delivery)
    fail("Select Door or Godown delivery for To Pay freight.");
  if (input.collection > 0 && input.delivery !== "Godown")
    fail("Collection charge is applicable to Godown delivery only.");
  const collection = input.delivery === "Godown" ? input.collection : 0;

  if (!input.lines.length) fail("Add at least one item.");
  if (existing) {
    const before = existing.lines.map((l) => l.poLine).sort();
    const now = input.lines.map((l) => l.poLine).sort();
    if (before.length !== now.length || before.some((n, i) => n !== now[i]))
      fail("The items of a saved receipt cannot be added or removed.");
  }
  const [received, decimals] = await Promise.all([
    receivedByLine(po.publicId, existing?.publicId),
    decimalsOf(branch.code),
  ]);
  const seen = new Set<number>();
  const lines: GrnLine[] = input.lines.map((l, i) => {
    const poLine = po.lines[l.poLine];
    const who = `Row ${i + 1}`;
    if (!Number.isInteger(l.poLine) || !poLine) return fail(`${who}: choose an item and its delivery date.`);
    if (seen.has(l.poLine)) fail(`${who}: this delivery schedule is already on the receipt.`);
    seen.add(l.poLine);
    const pending = roundQty(poLine.qty - (received.get(l.poLine) ?? 0));
    if (!(l.received > 0) || l.received > MAX_AMOUNT) fail(`${who}: enter the received quantity.`);
    const places = decimals(poLine.uom);
    if (decimalPlaces(l.received) > places)
      fail(places === 0 ? `${who}: ${poLine.uom} takes whole numbers only.` : `${who}: ${poLine.uom} allows up to ${places} decimal places.`);
    if (l.received > pending)
      fail(`${who}: received quantity exceeds the outstanding quantity for ${poLine.name} (${pending} ${poLine.uom}).`);
    const batch = text(l.batch);
    if (batch.length > 80) fail(`${who}: the batch number is too long.`);
    for (const [label, value] of [["manufacturing date", l.mfg], ["expiry date", l.expiry]] as const)
      if (value && !validDate(value)) fail(`${who}: enter a valid ${label}.`);
    if (l.mfg && l.expiry && l.expiry < l.mfg) fail(`${who}: the expiry date must be on or after the manufacturing date.`);
    for (const [label, value] of [["Duty", l.duty], ["Cess", l.cess], ["GST", l.gst]] as const)
      if (value !== null && (!(value >= 0) || value > MAX_AMOUNT)) fail(`${who}: ${label} must be zero or more.`);
    if (input.purchaseType === "Imported" && (l.duty === null || l.cess === null))
      fail(`${who}: enter both Duty and Cess for imported material (enter 0 if not applicable).`);
    return {
      poLine: l.poLine,
      item: poLine.item,
      name: poLine.name,
      sap: poLine.sap ?? "",
      uom: poLine.uom,
      delivery: poLine.delivery,
      ordered: poLine.qty,
      pending,
      received: l.received,
      batch,
      mfg: l.mfg,
      expiry: l.expiry,
      rate: poLine.rate,
      duty: l.duty ?? 0,
      cess: l.cess ?? 0,
      gst: l.gst ?? 0,
      landed: { base: 0, duty: 0, cess: 0, gst: 0, freight: 0, collection: 0, handling: 0, total: 0, unit: null },
    };
  });

  const cost = costCalc(
    { freight, freightBilled, freightAmount, delivery: input.delivery, collection, handling: input.handling },
    lines,
  );
  lines.forEach((l, i) => (l.landed = cost.lines[i]!));

  return {
    po,
    fields: {
      date: input.date,
      supplierId: po.supplierId,
      supplierName: po.supplier.name,
      poPublicId: po.publicId,
      poNo: po.no,
      poDate: po.date,
      documentNo: text(input.documentNo).slice(0, 150),
      documentDate: input.documentDate,
      gateNo: text(input.gateNo).slice(0, 80),
      gateDate: input.gateDate,
      boxCount,
      coaEnclosed: input.coaEnclosed,
      certificate: input.certificate,
      transporter: text(input.transporter).slice(0, 120),
      freight,
      freightBilled,
      freightAmount,
      delivery: input.delivery,
      collection,
      handling: input.handling,
      lrNo: text(input.lrNo).slice(0, 80),
      lrDate: input.lrDate,
      lrDetails: text(input.lrDetails).slice(0, 400),
      purchaseType: input.purchaseType,
      lines,
      totals: cost.totals,
    },
  };
}

/** Next document number sequence for the branch and numbering year (never below the configured start). */
async function nextSequence(branchCode: string, year: string): Promise<number> {
  const col = await db();
  const start =
    Number(
      (await col.master("number-settings").findOne({ branch: branchCode, document: "GR" }))
        ?.startSerial ?? 1,
    ) || 1;
  const last = await col.goodsReceipts.find({ branchCode, year }).sort({ seq: -1 }).limit(1).toArray();
  return Math.max(start, (last[0]?.seq ?? 0) + 1);
}

export async function saveGoodsReceipt(
  actor: ActorContext,
  input: SaveGrnInput,
): Promise<{ publicId: string; no: string }> {
  assertPermission(
    actor,
    input.publicId ? PERMISSIONS.GOODS_RECEIPT.EDIT : PERMISSIONS.GOODS_RECEIPT.CREATE,
  );
  const col = await db();
  const existing = input.publicId ? await findReceipt(actor, input.publicId) : null;
  if (existing && existing.updatedAt.toISOString() !== input.version) fail(STALE);
  if (existing && (await col.grnQc.countDocuments({ grnPublicId: existing.publicId })))
    fail("This receipt has been inspected (GRN QC) and can no longer be changed.");

  const { fields } = await build(actor, input, existing);
  const now = new Date();

  if (existing) {
    const entry = { action: "Receipt details updated", by: actorName(actor), at: now };
    const result = await col.goodsReceipts.updateOne(
      { publicId: existing.publicId, updatedAt: existing.updatedAt },
      { $set: { ...fields, updatedAt: now }, $push: { history: entry } },
    );
    if (!result.matchedCount) fail(STALE);
    await audit(actor, "UPDATE", "Goods Receipt", existing.publicId, `Updated goods receipt ${existing.no}`);
    return { publicId: existing.publicId, no: existing.no };
  }

  const [branch, { numberingYear: year }] = await Promise.all([
    getSelectedBranch(actor),
    getMasterContext(actor),
  ]);
  const publicId = newPublicId("grn");
  for (let attempt = 0; ; attempt += 1) {
    const seq = await nextSequence(branch.code, year);
    const no = `${branch.code}-GRN-${year}-${String(seq).padStart(5, "0")}`;
    try {
      await col.goodsReceipts.insertOne({
        publicId,
        no,
        branchCode: branch.code,
        year,
        seq,
        history: [{ action: "Goods receipt recorded", by: actorName(actor), at: now }],
        createdBy: actor.user.publicId,
        createdAt: now,
        updatedAt: now,
        ...fields,
      });
      await audit(actor, "CREATE", "Goods Receipt", publicId, `Recorded goods receipt ${no} against ${fields.poNo}`);
      return { publicId, no };
    } catch (error) {
      // Two people saving at once picked the same number: take the next one.
      if ((error as { code?: number }).code === 11000 && attempt < 4) continue;
      throw error;
    }
  }
}
