/**
 * Goods Receipt Note (GRN): the physical receipt of material against an issued purchase order,
 * one delivery schedule line at a time, with batch details, freight and the landed cost.
 * Shared by the server (validation, storage) and the screens.
 */

import { round2 } from "@/features/purchase-orders/definitions";

export const PURCHASE_TYPES = ["Domestic", "Imported"] as const;
export type PurchaseType = (typeof PURCHASE_TYPES)[number];

export const COA_OPTIONS = ["Yes", "No", "Not Applicable"] as const;
export const CERTIFICATE_OPTIONS = [
  "Received along with the consignment",
  "Received through mail",
] as const;
export const FREIGHT_OPTIONS = ["Paid", "To pay"] as const;
export const FREIGHT_BILLING_OPTIONS = [
  "Supplier invoice includes freight",
  "Supplier absorbs freight",
] as const;
export const DELIVERY_OPTIONS = ["Door", "Godown"] as const;

/** UOMs that are counted in whole units. */
export const WHOLE_UOMS: ReadonlySet<string> = new Set(["PCS", "NOS", "BOX"]);

/** The money of one line, before and after the shared charges are spread over the lines. */
export interface GrnLanded {
  base: number;
  duty: number;
  cess: number;
  /** Recorded separately; never part of the landed cost. */
  gst: number;
  freight: number;
  collection: number;
  handling: number;
  /** Landed cost of the line, excluding GST. */
  total: number;
  /** Landed cost per unit received; null when nothing was received. */
  unit: number | null;
}

/** One received delivery schedule line of a purchase order. */
export interface GrnLine {
  /** Position of the line on the purchase order. Together with the order it identifies the schedule line. */
  poLine: number;
  item: string;
  name: string;
  sap: string;
  uom: string;
  /** Expected delivery date of the schedule line. */
  delivery: string;
  /** Quantity ordered on the line. */
  ordered: number;
  /** Quantity still to receive when this receipt was saved, before it. */
  pending: number;
  received: number;
  batch: string;
  mfg: string;
  expiry: string;
  /** Unit price of the order line. */
  rate: number;
  duty: number;
  cess: number;
  gst: number;
  landed: GrnLanded;
}

export interface GrnTotals {
  base: number;
  duty: number;
  cess: number;
  gst: number;
  freight: number;
  collection: number;
  handling: number;
  total: number;
}

export interface GrnListItem {
  publicId: string;
  no: string;
  date: string;
  poNo: string;
  supplierName: string;
  items: number;
  total: number;
  /** "Pending" until inspected, then the QC decision. An inspected receipt can no longer be changed. */
  qcStatus: string;
}

/** The header fields of a receipt that are typed in (shared by the form, the server and the print). */
export interface GrnHeaderFields {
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
}

export interface GrnDetail extends GrnHeaderFields {
  publicId: string;
  /** Company name printed in the header of the receipt. */
  company: string;
  /** Branch (unit) the material was received at. */
  unit: string;
  no: string;
  supplierId: string;
  supplierName: string;
  poPublicId: string;
  poNo: string;
  poDate: string;
  lines: GrnLine[];
  totals: GrnTotals;
  /** "Pending" until inspected, then the QC decision. */
  qcStatus: string;
  history: { action: string; by: string; at: string }[];
  /** Changes on every save; a save based on an older version is refused. */
  version: string;
}

/** Purchase order statuses material can be received against: approved, or already issued. */
export const RECEIVABLE_PO_STATUSES = ["Approved", "Issued"] as const;

/** A schedule line of an approved or issued order that can still receive material. */
export interface GrnPoLine {
  poLine: number;
  item: string;
  name: string;
  sap: string;
  uom: string;
  /** Decimal places the UOM allows. */
  decimals: number;
  delivery: string;
  ordered: number;
  /** Ordered less everything received on other receipts. */
  pending: number;
  rate: number;
}

export interface GrnPo {
  publicId: string;
  no: string;
  date: string;
  supplierId: string;
  lines: GrnPoLine[];
}

export interface GrnSupplier {
  id: string;
  name: string;
}

/** What the receipt form needs besides the receipt itself. */
export interface GrnContext {
  suppliers: GrnSupplier[];
  /** Approved or issued orders with something left to receive. */
  orders: GrnPo[];
  /** Transporters used on earlier receipts, offered as suggestions. */
  transporters: string[];
}

export interface GrnRights {
  create: boolean;
  edit: boolean;
  export: boolean;
}

// ---------------------------------------------------------------- quantities and costs

export const roundQty = (n: number) => Math.round((n + Number.EPSILON) * 1e6) / 1e6;

const nonNegative = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
};

/** Received against the quantity expected: "Short 10", "Excess 5" or "—". */
export function shortExcess(expected: number, received: number | null): { text: string; kind: "" | "short" | "excess" } {
  if (received === null || !Number.isFinite(received)) return { text: "—", kind: "" };
  const diff = roundQty(received - expected);
  if (diff === 0) return { text: "—", kind: "" };
  return diff < 0 ? { text: `Short ${-diff}`, kind: "short" } : { text: `Excess ${diff}`, kind: "excess" };
}

export interface CostLineInput {
  received: number;
  rate: number;
  duty: number;
  cess: number;
  gst: number;
}

export interface CostHeaderInput {
  freight: string;
  freightBilled: string;
  freightAmount: number;
  delivery: string;
  collection: number;
  handling: number;
}

/**
 * Landed cost of a receipt. Freight counts when the buyer pays it (To Pay) or when the supplier's
 * invoice charges it; collection only for Godown pickup. The shared charges are spread over the
 * received lines by their base value (equally when every base is zero). GST is recorded but never
 * added to the landed cost.
 */
export function costCalc(
  header: CostHeaderInput,
  lines: readonly CostLineInput[],
): { lines: GrnLanded[]; totals: GrnTotals } {
  const rows: GrnLanded[] = lines.map((l) => {
    const qty = nonNegative(l.received);
    return {
      base: round2(qty * nonNegative(l.rate)),
      duty: qty ? round2(nonNegative(l.duty)) : 0,
      cess: qty ? round2(nonNegative(l.cess)) : 0,
      gst: qty ? round2(nonNegative(l.gst)) : 0,
      freight: 0,
      collection: 0,
      handling: 0,
      total: 0,
      unit: null,
    };
  });
  const active = rows.map((r, i) => ({ r, i })).filter(({ i }) => nonNegative(lines[i]!.received) > 0);
  const base = round2(active.reduce((sum, { r }) => sum + r.base, 0));

  const freight =
    header.freight === "To pay" ||
    (header.freight === "Paid" && header.freightBilled === "Supplier invoice includes freight")
      ? round2(nonNegative(header.freightAmount))
      : 0;
  const shared: [keyof Pick<GrnLanded, "freight" | "collection" | "handling">, number][] = [
    ["freight", freight],
    ["collection", header.delivery === "Godown" ? round2(nonNegative(header.collection)) : 0],
    ["handling", round2(nonNegative(header.handling))],
  ];
  for (const [key, value] of shared) {
    const eligible = base > 0 ? active.filter(({ r }) => r.base > 0) : active;
    let allocated = 0;
    eligible.forEach(({ r }, n) => {
      const share =
        n === eligible.length - 1
          ? round2(value - allocated)
          : round2(value * (base > 0 ? r.base / base : 1 / eligible.length));
      r[key] = Math.max(0, Math.min(round2(value - allocated), share));
      allocated = round2(allocated + r[key]);
    });
  }
  for (const [i, r] of rows.entries()) {
    r.total = round2(r.base + r.duty + r.cess + r.freight + r.collection + r.handling);
    const qty = nonNegative(lines[i]!.received);
    r.unit = qty ? round2(r.total / qty) : null;
  }
  const sum = (k: keyof GrnTotals) => round2(rows.reduce((s, r) => s + r[k], 0));
  return {
    lines: rows,
    totals: {
      base: sum("base"),
      duty: sum("duty"),
      cess: sum("cess"),
      gst: sum("gst"),
      freight: sum("freight"),
      collection: sum("collection"),
      handling: sum("handling"),
      total: sum("total"),
    },
  };
}

/** How the freight was treated, in words (printed on the receipt). */
export function freightNote(h: Pick<GrnHeaderFields, "freight" | "freightBilled">): string {
  if (h.freight === "Paid")
    return h.freightBilled === "Supplier invoice includes freight"
      ? "Supplier-paid, charged in supplier invoice"
      : h.freightBilled === "Supplier absorbs freight"
        ? "Supplier-paid, not charged to buyer"
        : "Supplier-paid, billing not specified";
  return h.freight === "To pay" ? "Buyer-paid (To Pay)" : "Not specified";
}

export const grnMoney = (n: number | null | undefined) =>
  n === null || n === undefined
    ? "—"
    : n.toLocaleString("en-IN", { style: "currency", currency: "INR" });

/** "32,500.00" — Indian grouping with two decimals and no currency sign. */
export const grnAmount = (n: number | null | undefined) =>
  n === null || n === undefined || !Number.isFinite(n)
    ? ""
    : n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const grnQty = (n: number) => n.toLocaleString("en-IN", { maximumFractionDigits: 6 });

/** Default name of a saved receipt PDF. */
export const grnPdfName = (no: string, supplier: string) =>
  [no.replace(/-/g, ""), supplier]
    .filter(Boolean)
    .join("_")
    .replace(/[\\/:*?"<>|]+/g, " ")
    .trim();
