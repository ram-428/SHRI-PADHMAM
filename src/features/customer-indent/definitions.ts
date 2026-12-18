/**
 * Customer Indent: a customer's rolling monthly demand (previous month, firm month,
 * two forecast months) per finished-goods SKU, plus the firm month's weekly supply
 * schedule. Shared by the server (validation, storage) and the screens.
 */

export type IndentStatus = "Draft" | "Submitted";

/** The four monthly quantities, relative to the firm month: previous, firm, forecast 1, forecast 2. */
export const QTY_KEYS = ["past", "firm", "f1", "f2"] as const;
export type QtyKey = (typeof QTY_KEYS)[number];
export const WEEK_COUNT = 4;

export interface IndentRow {
  /** Finished-goods item code (Item Master), e.g. ITM0001. */
  sku: string;
  past: number;
  firm: number;
  f1: number;
  f2: number;
  /** Weekly supply of the firm month; must add up to `firm` before submission. */
  w: number[];
}

export interface IndentListItem {
  publicId: string;
  no: string;
  date: string;
  customer: string;
  customerName: string;
  month: string;
  status: IndentStatus;
  skuCount: number;
  createdAt: string;
}

export interface IndentDetail extends IndentListItem {
  remarks: string;
  rows: IndentRow[];
}

export interface IndentCustomer {
  id: string;
  name: string;
}

export interface IndentSku {
  id: string;
  name: string;
  uom: string;
}

export interface IndentEntryContext {
  customers: IndentCustomer[];
  skus: IndentSku[];
}

export const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;
export const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/** "2026-12" shifted by `delta` months. */
export function shiftMonth(month: string, delta: number): string {
  const [y = 0, m = 1] = month.split("-").map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

/** "2026-12" → "Dec 2026". */
export function monthLabel(month: string): string {
  return MONTH_PATTERN.test(month)
    ? new Date(`${month}-01T12:00:00`).toLocaleDateString("en-GB", {
        month: "short",
        year: "numeric",
      })
    : month;
}

export const sumOf = (values: readonly number[]) =>
  values.reduce((a, b) => a + (Number.isFinite(b) ? b : 0), 0);

/** Even split of a firm quantity over the weeks (the last week takes the remainder). */
export function splitWeeks(total: number): number[] {
  const each = Math.floor(total / WEEK_COUNT);
  return [each, each, each, total - each * (WEEK_COUNT - 1)];
}
