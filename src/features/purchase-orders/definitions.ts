/**
 * Purchase Order: an order on a supplier for the items mapped to them, taken through
 * Draft → Pending Approval → Approved → Issued. Shared by the server (validation,
 * storage) and the screens.
 */

export const PO_STATUSES = [
  "Draft",
  "Pending Approval",
  "Approved",
  "Issued",
  "Rejected",
  "Cancelled",
] as const;
export type PoStatus = (typeof PO_STATUSES)[number];

export const SHIP_CATEGORIES = ["Company", "Customer", "Subcontractor"] as const;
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
    ? [p.address, p.city, p.state, p.pin, p.gst && `GSTIN: ${p.gst}`, p.phone && `Phone: ${p.phone}`]
        .filter(Boolean)
        .join(", ") || "No address recorded in the master."
    : "";

export interface PoLine {
  /** Item Master code. */
  item: string;
  name: string;
  uom: string;
  qty: number;
  rate: number;
  delivery: string;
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
  /** "To reach us by on or before"; blank prints the expected delivery dates. */
  deliveryNote: string;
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
  uom: string;
  /** Decimal places allowed by the item's UOM. */
  decimals: number;
  /** Lead time in days. */
  lead: number;
}

export interface PoSupplier {
  id: string;
  party: PoParty;
  /** The payment row of the terms, from the Supplier Master. */
  paymentTerm: PoTerm;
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

const STANDARD_TERMS: readonly PoTerm[] = [
  {
    title: "Quality",
    text: "i) Material should be free from dust/rust\nii) Online rejection shall be reported time to time and the rejected materials will be returned back to you duly invoiced",
  },
  { title: "Packing", text: "As per the standard packaging, cost included in the basic price" },
  { title: "Forwarding", text: "As per INCO Terms agreed - Exw/FCA" },
  { title: "Delivery", text: "To the shipping address" },
  { title: "Insurance", text: "By Us" },
  { title: "Freight", text: "Courier charges extra at actuals, shall be included in the invoice" },
  { title: "GST", text: "18%" },
  { title: "Credit Days", text: "30 Days from the date of Invoice" },
  {
    title: "Documents",
    text: "Invoice Cum Delivery Challan - Triplicate copies should be sent along with the consignment\nPack List - Should be sent along with the consignment\nCertificate of Analysis/Test Report - Should be sent along with the consignment",
  },
  {
    title: "Validity",
    text: "The Buyer reserves the right to cancel or amend this order or any part thereof without assigning any reason at any time.",
  },
];

export const standardTerms = (): PoTerm[] => STANDARD_TERMS.map((t) => ({ ...t }));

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

/** "2026-12-08" → "08-Dec", or "08-Dec-2026" with the year. */
export function shortDate(iso: string, withYear = false): string {
  const [year, month, day] = iso.split("-");
  const name = MONTHS[Number(month) - 1];
  if (!year || !name || !day) return "";
  return withYear ? `${day}-${name}-${year}` : `${day}-${name}`;
}

/** Rows of the Delivery Schedule box: what, and by when. */
export function deliverySchedule(
  lines: readonly Pick<PoLine, "name" | "delivery">[],
  note: string,
): [string, string][] {
  if (note) return [["As listed above", note]];
  const dates = [...new Set(lines.map((l) => l.delivery))];
  if (dates.length <= 1) return [["As listed above", shortDate(dates[0] ?? "", true)]];
  // Different dates: say which product is due when.
  return lines.map((l) => [l.name, shortDate(l.delivery, true)]);
}

/** Default name of the saved PDF, e.g. "SPI2627160_Liquitint PG Red". */
export function pdfFileName(no: string, firstItem: string): string {
  return [no.replace(/-/g, ""), firstItem]
    .filter(Boolean)
    .join("_")
    .replace(/[\\/:*?"<>|]+/g, " ")
    .trim();
}
