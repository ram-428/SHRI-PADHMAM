/**
 * Delivery Challan (V24): Customer Purchase Order rates, Packing Lists, Sales DC, Purchase Return,
 * Contractor Returnable DC and Contractor Material Inward. Shared by the server and the screens.
 */

import { roundQty } from "@/features/goods-receipts/definitions";
import { money, round2 } from "@/features/purchase-orders/definitions";

export const SECTIONS = [
  "sales",
  "purchase-returns",
  "returnable",
  "inward",
  "packing-lists",
  "customer-po",
] as const;
export type Section = (typeof SECTIONS)[number];
export const isSection = (v: string): v is Section => (SECTIONS as readonly string[]).includes(v);

export const SECTION_TITLES: Readonly<Record<Section, string>> = {
  sales: "Sales DC",
  "purchase-returns": "Purchase Return DC",
  returnable: "Contractor Returnable DC",
  inward: "Contractor Material Inward",
  "packing-lists": "Packing List",
  "customer-po": "Customer Purchase Order",
};

export const sectionHref = (section: Section) => `/delivery-challan/${section}`;
export const recordHref = (section: Section, id?: string, mode?: "edit" | "print") => {
  const query = new URLSearchParams();
  if (id) query.set("id", id);
  if (mode) query.set("mode", mode);
  const q = query.toString();
  return `${sectionHref(section)}/record${q ? `?${q}` : ""}`;
};

// ---------------------------------------------------------------- customer rates

export interface RateRevision {
  no: string;
  seq: number;
  customerId: string;
  /** "YYYY-MM-DD" from which these rates apply. */
  effectiveFrom: string;
  reference: string;
  items: readonly { item: string; rate: number }[];
}

export interface AppliedRate {
  rate: number;
  poNo: string;
  reference: string;
  effectiveFrom: string;
}

/**
 * The unit rate of a customer's product on a date: the latest revision that has started and lists
 * the product. It stays in force until a newer one starts; on the same date the later entry wins.
 */
export function applicableRate(
  revisions: readonly RateRevision[],
  customerId: string,
  item: string,
  onDate: string,
): AppliedRate | null {
  let best: { revision: RateRevision; rate: number } | null = null;
  for (const revision of revisions) {
    if (revision.customerId !== customerId || revision.effectiveFrom > onDate) continue;
    const line = revision.items.find((i) => i.item === item);
    if (!line) continue;
    const newer =
      !best ||
      revision.effectiveFrom > best.revision.effectiveFrom ||
      (revision.effectiveFrom === best.revision.effectiveFrom && revision.seq > best.revision.seq);
    if (newer) best = { revision, rate: line.rate };
  }
  return best
    ? {
        rate: best.rate,
        poNo: best.revision.no,
        reference: best.revision.reference,
        effectiveFrom: best.revision.effectiveFrom,
      }
    : null;
}

export const missingRateMessage = (names: readonly string[]) =>
  `Cannot proceed. Maintain Customer Purchase Order unit rates for: ${[...new Set(names)].join(", ")}.`;

// ---------------------------------------------------------------- packing

export interface PackingRow {
  item: string;
  name: string;
  uom: string;
  batch: string;
  boxes: number;
  unitsPerBox: number;
}

export interface SalesLine {
  item: string;
  name: string;
  uom: string;
  cases: number;
  /** Stock units: boxes × units per box, over all batches. */
  qty: number;
  /** Unit rate when the challan was made (kept for reference; a newer rate replaces it on screen). */
  rate: number;
  ratePoNo: string;
}

/** One challan line per product, adding up its batches. */
export function consolidate(rows: readonly PackingRow[]): Omit<SalesLine, "rate" | "ratePoNo">[] {
  const byItem = new Map<string, Omit<SalesLine, "rate" | "ratePoNo">>();
  for (const r of rows) {
    const line = byItem.get(r.item) ?? { item: r.item, name: r.name, uom: r.uom, cases: 0, qty: 0 };
    line.cases += r.boxes;
    line.qty = roundQty(line.qty + r.boxes * r.unitsPerBox);
    byItem.set(r.item, line);
  }
  return [...byItem.values()];
}

export const lineValue = (qty: number, rate: number) => round2(qty * rate);
export const totalValue = (lines: readonly { qty: number; rate: number }[]) =>
  round2(lines.reduce((sum, l) => sum + lineValue(l.qty, l.rate), 0));

export const qtyByUom = (lines: readonly { qty: number; uom: string }[]) => {
  const totals = new Map<string, number>();
  for (const l of lines) totals.set(l.uom, roundQty((totals.get(l.uom) ?? 0) + l.qty));
  return [...totals].map(([uom, qty]) => `${qty} ${uom}`).join(" / ");
};

export { money };

// ---------------------------------------------------------------- screen models

export interface ListColumn {
  label: string;
  align?: "right";
}

export interface ListRow {
  id: string;
  /** One text per column; the first is the document number. */
  cells: string[];
  status: string;
  party: string;
  date: string;
  canEdit: boolean;
  /** Packing Lists only: "" when it can be converted, else why not. Absent: nothing to convert. */
  convertBlock?: string;
}

export interface ListModel {
  columns: ListColumn[];
  rows: ListRow[];
}

export interface DocTable {
  title: string;
  columns: ListColumn[];
  rows: string[][];
  foot?: string[];
}

export type DocAction =
  | "edit"
  | "revise"
  | "convert"
  | "invoice"
  | "deliver"
  | "inward"
  | "qc"
  | "close";

/** A saved document as the view screen and its A4 sheet show it. */
export interface DocModel {
  publicId: string;
  no: string;
  heading: string;
  status: string;
  /** Changes on every save; an action based on an older copy is refused. */
  version: string;
  company: { name: string; address: string; gst: string };
  fields: [string, string][];
  tables: DocTable[];
  notes: string[];
  actions: DocAction[];
  /** Why the sheet cannot be printed, or null. Undefined: this document has no sheet. */
  printBlock?: string | null;
  invoiceNo?: string;
  invoiceDate?: string;
  /** Linked record, e.g. the Sales DC of a Packing List. */
  link?: { href: string; label: string };
}

// ---------------------------------------------------------------- form contexts

export interface Option {
  id: string;
  name: string;
}

export interface ProductOption extends Option {
  uom: string;
  unitsPerBox: number;
}

export interface CustomerOption extends Option {
  address: string;
  gst: string;
  warehouses: { name: string; address: string; gst: string }[];
}

export interface IndentOption {
  no: string;
  customerId: string;
  /** Item codes of the products on the indent. */
  skus: string[];
}

export interface CpoContext {
  customers: CustomerOption[];
  products: ProductOption[];
  revisions: RateRevision[];
}

/** A record of the Transporter Master. */
export interface TransportOption {
  /** Transporter Master code. */
  id: string;
  active: boolean;
  transporter: string;
  truck: string;
  driver: string;
  mobile: string;
}

export interface PackingInput {
  publicId: string | null;
  version: string | null;
  date: string;
  customerId: string;
  warehouse: string;
  indentNo: string;
  gst: string;
  invoiceNo: string;
  invoiceDate: string;
  /** Transporter Master code of the chosen transporter. */
  transporterId: string;
  transporter: string;
  truck: string;
  driver: string;
  mobile: string;
  rows: { item: string; batch: string; boxes: number; unitsPerBox: number }[];
}

export interface PackingContext {
  customers: CustomerOption[];
  products: ProductOption[];
  indents: IndentOption[];
  transports: TransportOption[];
}

export interface HistoricalContext {
  customers: CustomerOption[];
  products: ProductOption[];
  indents: IndentOption[];
}

export interface ReturnGrn {
  publicId: string;
  no: string;
  date: string;
  supplierId: string;
  documentNo: string;
  documentDate: string;
  /** True while QC-rejected material of the receipt is still to be sent back. */
  rejectedOpen: boolean;
  lines: {
    poLine: number;
    item: string;
    name: string;
    uom: string;
    rejected: number;
    returnable: number;
  }[];
}

export interface ReturnInput {
  publicId: string | null;
  version: string | null;
  date: string;
  grnPublicId: string;
  transporter: string;
  truck: string;
  purpose: string;
  remarks: string;
  lines: { poLine: number; qty: number }[];
  release: boolean;
}

export interface ReturnContext {
  suppliers: (Option & { address: string })[];
  grns: ReturnGrn[];
}

/** A component of a Customer Indent's BOM, with what is in stock across all its batches. */
export interface RawMaterialOption {
  item: string;
  name: string;
  uom: string;
  available: number;
  decimals: number;
}

export interface ContractorContext {
  contractors: (Option & { address: string })[];
  /** Components of the BOM behind each submitted Customer Indent, by indent number. */
  indentMaterials: Record<string, RawMaterialOption[]>;
  /** Products on each submitted Customer Indent, by indent number. */
  indentProducts: Record<string, Option[]>;
  /** Components of the BOM behind each product SKU, by item code. */
  productMaterials: Record<string, RawMaterialOption[]>;
  outputs: ProductOption[];
  indents: string[];
  transports: TransportOption[];
}

export interface ContractorInput {
  publicId: string | null;
  version: string | null;
  date: string;
  dueDate: string;
  contractorId: string;
  indentNo: string;
  productItem: string;
  workOrder: string;
  purpose: string;
  operation: string;
  wastage: number;
  /** Transporter Master code; blank for no transporter. */
  transporterId: string;
  transporter: string;
  truck: string;
  remarks: string;
  instructions: string;
  /** Quantity to issue of each material (item code); stock batches are picked on the server. */
  lines: { item: string; qty: number }[];
  outputItem: string;
  expected: number;
  dispatch: boolean;
}

export const OPERATIONS = ["Cutting and Machining", "Moulding", "Polishing", "Assembly", "Grinding"];

/** The four things that can happen to raw material held by a contractor. */
export const RECON_KEYS = ["consumed", "returned", "rejected", "scrap"] as const;
export type ReconKey = (typeof RECON_KEYS)[number];
export const RECON_LABELS: Readonly<Record<ReconKey, string>> = {
  consumed: "Consumed in job work",
  returned: "Unused returned",
  rejected: "Supplier rejection",
  scrap: "Scrap returned",
};
export type Recon = Record<ReconKey, number>;
export const reconTotal = (r: Recon) => roundQty(RECON_KEYS.reduce((s, k) => s + r[k], 0));

export interface InwardDc {
  publicId: string;
  no: string;
  date: string;
  contractorId: string;
  contractorName: string;
  indentNo: string;
  productItem: string;
  workOrder: string;
  operation: string;
  wastage: number;
  output: { name: string; uom: string; expected: number; accepted: number; inInspection: number };
  lines: { lotId: string; item: string; grnNo: string; name: string; uom: string; issued: number; open: number }[];
}

export interface InwardInput {
  publicId: string | null;
  version: string | null;
  date: string;
  dcPublicId: string;
  contractorDocNo: string;
  contractorDocDate: string;
  receivedQty: number;
  remarks: string;
  lines: ({ lotId: string } & Recon)[];
  submit: boolean;
}
