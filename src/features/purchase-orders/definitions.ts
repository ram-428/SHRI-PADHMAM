/**
 * Purchase Order: an order on a supplier for the items mapped to them, taken through
 * Draft → Pending Approval → Approved → Issued. Shared by the server (validation,
 * storage) and the screens.
 */

import { SUPPLIER_TERMS } from "@/features/masters/definitions";

export const PO_STATUSES = [
  "Draft",
  "Pending Approval",
  "Approved",
  "Issued",
  "Rejected",
  "Cancelled",
] as const;
export type PoStatus = (typeof PO_STATUSES)[number];

export const SHIP_CATEGORIES = ["Company", "Subcontractor"] as const;
export type ShipCategory = (typeof SHIP_CATEGORIES)[number];

/** Vendor, Bill To, Ship To or issuer, as printed on the order. */
export interface PoParty {
  /** Identifies the master record the details were copied from. */
  key: string;
  name: string;
  address: string;
  city: string;
  state: string;
  pin: string;
  country: string;
  gst: string;
  phone: string;
  email: string;
}

/** The party's address as one line, shown under its name in the order screens. */
export const addressText = (p: PoParty | undefined) =>
  p
    ? [
        p.address,
        p.city,
        p.state,
        p.pin,
        p.gst && `GSTIN: ${p.gst}`,
        p.phone && `Phone: ${p.phone}`,
      ]
        .filter(Boolean)
        .join(", ") || "No address recorded in the master."
    : "";

/** One characteristic of an item and its Standard, from Item Characteristics Mapping. */
export interface PoSpec {
  characteristic: string;
  standard: string;
}

export interface PoLine {
  /** Item Master code. */
  item: string;
  name: string;
  /** SAP FER Code of the item. Older orders do not have it stored; it is filled in when they are read. */
  sap?: string;
  uom: string;
  qty: number;
  rate: number;
  delivery: string;
  /** The item's specification details (characteristics and Standards) printed on the order. */
  specs?: PoSpec[];
}

/** The user who prepared the order; their contact details are printed in its header. */
export interface PoContact {
  name: string;
  email: string;
  phone: string;
}

export interface PoTerm {
  title: string;
  text: string;
}

export interface PoHistory {
  action: string;
  by: string;
  at: string;
  reason: string;
}

export interface PoListItem {
  publicId: string;
  no: string;
  date: string;
  supplierId: string;
  supplierName: string;
  /** Latest expected delivery date among the lines. */
  delivery: string;
  total: number;
  status: PoStatus;
}

/** Everything the printed order shows. */
export interface PoDocumentData {
  no: string | null;
  date: string;
  status: PoStatus;
  issuer: PoParty;
  supplier: PoParty;
  billTo: PoParty;
  shipTo: PoParty;
  lines: PoLine[];
  total: number;
  terms: PoTerm[];
  specification: string;
  /** "Mode of Despatch" under Comments. */
  despatchMode: string;
  /** Older orders could carry a free-text note instead of dates; it is printed under the schedule. */
  deliveryNote: string;
  /** Who created the order. */
  contact: PoContact;
}

export interface PoDetail extends PoDocumentData {
  publicId: string;
  no: string;
  requisition: string;
  supplierId: string;
  shipCategory: ShipCategory;
  history: PoHistory[];
  /** Changes on every save; an action based on an older version is refused. */
  version: string;
}

export interface PoPrice {
  price: string;
  effectiveFrom: string;
  priceHistory: { price: string; effectiveFrom: string; effectiveTo: string }[];
}

/** An item the supplier is mapped to (Supplier–Item Mapping). */
export interface PoSupplierItem extends PoPrice {
  item: string;
  name: string;
  sap: string;
  specs: PoSpec[];
  uom: string;
  /** Decimal places allowed by the item's UOM. */
  decimals: number;
  /** Lead time in days. */
  lead: number;
  /** Minimum order quantity from Supplier–Item Mapping, in the item's UOM; 0 when there is none. */
  moq: number;
}

export interface PoSupplier {
  id: string;
  party: PoParty;
  /** The payment row of the terms, from the Supplier Master. */
  paymentTerm: PoTerm;
  /** The supplier's Terms and Conditions as printed on its orders (payment line included). */
  terms: PoTerm[];
  items: PoSupplierItem[];
}

/** What the order form needs from the Masters. */
export interface PoContext {
  issuer: PoParty;
  suppliers: PoSupplier[];
  billTo: PoParty[];
  shipTo: Record<ShipCategory, PoParty[]>;
  /** Pre-selected Bill To / Ship To: the branch chosen in the header. */
  defaultParty: string;
  /** The signed-in user: the contact printed on an order they create. */
  author: PoContact;
}

export interface PoRights {
  create: boolean;
  edit: boolean;
  approve: boolean;
}

// ---------------------------------------------------------------- workflow

export const PO_ACTIONS = {
  submit: {
    label: "Submit for Approval",
    from: ["Draft", "Rejected"],
    to: "Pending Approval",
    done: "Submitted for approval",
  },
  approve: { label: "Approve", from: ["Pending Approval"], to: "Approved", done: "Approved" },
  reject: { label: "Reject", from: ["Pending Approval"], to: "Rejected", done: "Rejected" },
  issue: { label: "Issue PO", from: ["Approved"], to: "Issued", done: "Issued to supplier" },
  cancel: {
    label: "Cancel PO",
    from: ["Draft", "Pending Approval", "Approved", "Issued", "Rejected"],
    to: "Cancelled",
    done: "Cancelled",
  },
} as const satisfies Record<
  string,
  { label: string; from: readonly PoStatus[]; to: PoStatus; done: string }
>;
export type PoAction = keyof typeof PO_ACTIONS;

export const needsReason = (action: PoAction) => action === "reject" || action === "cancel";

/** Whether the user's permissions cover this step, whatever the order's status. */
function permitted(action: PoAction, status: PoStatus, rights: PoRights): boolean {
  if (action === "submit") return rights.create || rights.edit;
  if (action === "issue") return rights.edit;
  if (action === "cancel" && status === "Draft") return rights.edit || rights.approve;
  return rights.approve;
}

export function allowedActions(status: PoStatus, rights: PoRights): PoAction[] {
  return (Object.keys(PO_ACTIONS) as PoAction[]).filter(
    (a) =>
      (PO_ACTIONS[a].from as readonly PoStatus[]).includes(status) && permitted(a, status, rights),
  );
}

/**
 * A draft, a rejected or an approved order can be changed. Changing an approved one takes it
 * back to Draft (or to Pending Approval when submitted), so it is approved again before issue.
 */
export const isEditable = (status: PoStatus) =>
  status === "Draft" || status === "Rejected" || status === "Approved";

// ---------------------------------------------------------------- amounts and dates

export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/** Keeps only what a quantity or price can be: digits, plus one decimal point when `decimals` > 0. */
export function cleanNumber(raw: string, decimals: number): string {
  const [whole = "", ...rest] = raw.replace(/[^\d.]/g, "").split(".");
  if (!rest.length || decimals <= 0) return whole;
  return `${whole}.${rest.join("").slice(0, decimals)}`;
}

/**
 * The total quantity of each item on an order must reach the Minimum Order Quantity (MOQ) set for
 * it in Supplier–Item Mapping. An item ordered on several lines (split deliveries) counts once, with
 * the quantities added up. Returns the message for the first item that falls short, or null.
 */
export function moqShortfall(
  lines: readonly { item: string; qty: number }[],
  items: readonly Pick<PoSupplierItem, "item" | "name" | "uom" | "moq">[],
): string | null {
  const totals = new Map<string, number>();
  for (const l of lines)
    if (l.item) totals.set(l.item, (totals.get(l.item) ?? 0) + (Number(l.qty) || 0));
  for (const [code, sum] of totals) {
    const item = items.find((x) => x.item === code);
    const total = Math.round(sum * 1e6) / 1e6;
    if (item && item.moq > 0 && total < item.moq)
      return `${item.name}: the total quantity ordered (${total} ${item.uom}) is below the Minimum Order Quantity (MOQ) of ${item.moq} ${item.uom} set in Supplier–Item Mapping.`;
  }
  return null;
}

export const lineAmount = (qty: number, rate: number) =>
  Number.isFinite(qty) && Number.isFinite(rate) ? round2(qty * rate) : 0;

export const orderTotal = (lines: readonly { qty: number; rate: number }[]) =>
  round2(lines.reduce((sum, l) => sum + lineAmount(l.qty, l.rate), 0));

export const money = (n: number) =>
  n.toLocaleString("en-IN", { style: "currency", currency: "INR" });

export function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return "";
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** The mapped price in force on a date; "" when none was. */
export function priceOn(mapped: PoPrice, date: string): string {
  if (!date || !mapped.effectiveFrom || mapped.effectiveFrom <= date) return mapped.price;
  return (
    mapped.priceHistory.find((h) => h.effectiveFrom <= date && date <= h.effectiveTo)?.price ?? ""
  );
}

// ---------------------------------------------------------------- printed wording

/** The payment row is titled by how the supplier is paid. */
export const PAYMENT_TITLES: readonly string[] = ["Credit Days", "Payment Terms"];

/**
 * The terms of a purchase order from a supplier's Terms and Conditions (the Supplier Master;
 * a term the supplier does not have yet falls back to the standard wording). Blank terms are
 * left out, and `payment` is the Credit Days / Payment Terms line that follows GST.
 */
export function supplierTerms(source: Record<string, unknown>, payment: PoTerm): PoTerm[] {
  const rows: PoTerm[] = [];
  for (const t of SUPPLIER_TERMS) {
    const value = source[t.key];
    const textValue = (typeof value === "string" ? value : t.default).trim();
    if (textValue) rows.push({ title: t.title, text: textValue });
    if (t.key === "termGst") rows.push(payment);
  }
  return rows;
}

/** The standard terms, for an order whose supplier is not chosen yet. */
export const standardTerms = (): PoTerm[] =>
  supplierTerms({}, paymentTerm("Credit / Delayed Payment", "30", ""));

export function paymentTerm(type: string, creditDays: string, advancePercent: string): PoTerm {
  if (type === "Advance Payment")
    return {
      title: "Payment Terms",
      text: advancePercent ? `${advancePercent}% advance payment` : "Advance payment",
    };
  return {
    title: "Credit Days",
    text: creditDays ? `${creditDays} Days from the date of Invoice` : "From the date of Invoice",
  };
}

export const DEFAULT_SPECIFICATION =
  "As per SC Johnson's Standard Specification\nShelf life should be Min. 12 Months";

export const PO_NOTE =
  "PLEASE ENSURE STRICT COMPLIANCE OF ALL THE PARAMETERS GIVEN AS PER THE SPECIFICATION SHEET\nNOTE THAT DESPATCHES ARE NOT TO BE EFFECTED IF THE PRODUCT DOES NOT COMPLY WITH SPECIFICATION.";

const MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");

/** "2026-12-21" → "21-Dec-2026": the date format used everywhere on a purchase order. */
export const poDate = (iso: string) => shortDate(iso, true);

/** An ISO timestamp as "21-Dec-2026, 03:05 pm" (shown in the order's history). */
export function poDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const hour = d.getHours();
  const date = shortDate(
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`,
    true,
  );
  return `${date}, ${String(hour % 12 || 12).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")} ${hour < 12 ? "am" : "pm"}`;
}

/** "2026-12-08" → "08-Dec", or "08-Dec-2026" with the year. */
export function shortDate(iso: string, withYear = false): string {
  const [year, month, day] = iso.split("-");
  const name = MONTHS[Number(month) - 1];
  if (!year || !name || !day) return "";
  return withYear ? `${day}-${name}-${year}` : `${day}-${name}`;
}

/** A row of the Despatch Schedule: a product, the quantity, and the date it is to reach us by. */
export interface PoScheduleRow {
  name: string;
  qty: number;
  uom: string;
  date: string;
}

/**
 * The Despatch Schedule exactly as entered while preparing the order: one row per line, in the
 * same order, with that line's expected delivery date. An item split over several dates shows
 * once per date.
 */
export function despatchSchedule(
  lines: readonly Pick<PoLine, "name" | "qty" | "uom" | "delivery">[],
): PoScheduleRow[] {
  return lines.map((l) => ({ name: l.name, qty: l.qty, uom: l.uom, date: poDate(l.delivery) }));
}

/** Default name of the saved PDF, e.g. "SPI2627160_Liquitint PG Red". */
export function pdfFileName(no: string, firstItem: string): string {
  return [no.replace(/-/g, ""), firstItem]
    .filter(Boolean)
    .join("_")
    .replace(/[\\/:*?"<>|]+/g, " ")
    .trim();
}
