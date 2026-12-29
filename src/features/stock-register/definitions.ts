/**
 * Stock Register: material that passed incoming inspection (GRN QC) is stock-in; material issued
 * to production is stock-out. Shared by the server and the screen.
 */

import { round2 } from "@/features/purchase-orders/definitions";

export const STOCK_TYPES = [
  "GRN QC",
  "Material Issue",
  "Purchase Return",
  "Contractor Issue",
  "Contractor Return",
] as const;
export type StockType = (typeof STOCK_TYPES)[number];

/** One accepted lot: a received line of an inspected receipt that has accepted quantity. */
export interface StockLot {
  /** `${receipt public id}:${po line}`. */
  id: string;
  grnNo: string;
  item: string;
  name: string;
  uom: string;
  batch: string;
  /** Date the inspection released the lot to stock. */
  date: string;
  accepted: number;
  /** Landed cost of the accepted quantity. */
  value: number;
  /** Quantity still in stock. */
  available: number;
  availableValue: number;
  /** Decimal places the UOM allows. */
  decimals: number;
}

export interface StockStatementRow {
  item: string;
  name: string;
  uom: string;
  /** GRN numbers that contributed to the row (for the GRN filter). */
  grnNos: string[];
  qty: number;
  value: number;
}

export interface StockTransaction {
  id: string;
  date: string;
  type: StockType;
  item: string;
  name: string;
  uom: string;
  batch: string;
  grnNo: string;
  /** Issue reference for a Material Issue, the GRN number for a GRN QC entry. */
  ref: string;
  qtyIn: number;
  qtyOut: number;
  value: number;
}

export interface StockRegisterData {
  statement: StockStatementRow[];
  transactions: StockTransaction[];
  /** Lots with stock left, for the Material Issue form. */
  lots: StockLot[];
  /** GRN numbers with accepted stock. */
  grnNos: string[];
}

export interface StockRights {
  /** Record a material issue (stock out). */
  issue: boolean;
  export: boolean;
}

export const stockLotId = (grnPublicId: string, poLine: number) => `${grnPublicId}:${poLine}`;

/**
 * Value of `qty` issued from a lot: its share of the lot's cost, or everything that is left when
 * the issue empties the lot (so rounding never leaves a stray amount behind).
 */
export function issueValue(
  lot: { accepted: number; value: number },
  availableQty: number,
  availableValue: number,
  qty: number,
): number {
  if (qty >= availableQty) return availableValue;
  return Math.min(availableValue, round2((lot.value * qty) / lot.accepted));
}
