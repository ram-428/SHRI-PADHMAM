/**
 * Customer Indent: a customer's rolling monthly demand (previous month, firm month,
 * two forecast months) per finished-goods SKU, plus the firm month's weekly supply
 * schedule. Shared by the server (validation, storage) and the screens.
 */

export type IndentStatus = "Draft" | "Submitted";

/** The four monthly quantities, relative to the firm month: previous, firm, forecast 1, forecast 2. */
export const QTY_KEYS = ["past", "firm", "f1", "f2"] as const;
export type QtyKey = (typeof QTY_KEYS)[number];
export const QTY_OFFSETS = [-1, 0, 1, 2] as const;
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

/** Submitted indents, used to pre-fill a new entry from earlier demand of the same customer. */
export interface IndentHistoryEntry {
  customer: string;
  month: string;
  rows: IndentRow[];
}

export interface IndentEntryContext {
  customers: IndentCustomer[];
  skus: IndentSku[];
  history: IndentHistoryEntry[];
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

/**
 * Starting rows for a new entry. If this customer already has a submitted indent for the
 * month, the latest one is the starting point; otherwise each SKU the customer has demand
 * for in the surrounding months is pre-filled from the latest entry of each of those months.
 */
export function initialRows(
  history: readonly IndentHistoryEntry[],
  customer: string,
  month: string,
): IndentRow[] {
  const mine = history.filter((h) => h.customer === customer);
  const sameMonth = mine.filter((h) => h.month === month).at(-1);
  if (sameMonth) return sameMonth.rows.map((r) => ({ ...r, w: [...r.w] }));

  // Latest quantity known for (sku, calendar month): entry month + offset index → month.
  const known = (sku: string, target: string): number | null => {
    let found: number | null = null;
    for (const h of mine) {
      const row = h.rows.find((r) => r.sku === sku);
      if (!row) continue;
      QTY_KEYS.forEach((key, i) => {
        if (shiftMonth(h.month, QTY_OFFSETS[i]!) === target) found = row[key];
      });
    }
    return found;
  };
  const skus = [...new Set(mine.flatMap((h) => h.rows.map((r) => r.sku)))];
  return skus.flatMap((sku) => {
    const [past, firm, f1, f2] = QTY_OFFSETS.map((o) => known(sku, shiftMonth(month, o)));
    if (past === null && firm === null && f1 === null && f2 === null) return [];
    return [
      { sku, past: past ?? 0, firm: firm ?? 0, f1: f1 ?? 0, f2: f2 ?? 0, w: splitWeeks(firm ?? 0) },
    ];
  });
}
