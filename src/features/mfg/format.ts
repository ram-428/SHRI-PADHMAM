const inrFmt = (dp: number) =>
  new Intl.NumberFormat("en-IN", { minimumFractionDigits: dp, maximumFractionDigits: dp });

/** ₹ amount in Indian grouping, e.g. ₹1,23,456.50 */
export function inr(value: number | null | undefined, dp = 2): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  const sign = value < 0 ? "−" : "";
  return `${sign}₹${inrFmt(dp).format(Math.abs(value))}`;
}

/** Signed ₹ difference with an explicit + for increases. */
export function signedInr(value: number, dp = 2): string {
  if (value === 0) return `₹${inrFmt(dp).format(0)}`;
  return `${value > 0 ? "+" : "−"}₹${inrFmt(dp).format(Math.abs(value))}`;
}

export function num(value: number | null | undefined, dp = 0): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  return inrFmt(dp).format(value);
}

export function kg(value: number | null | undefined, dp = 3): string {
  if (value === null || value === undefined) return "—";
  return `${inrFmt(dp).format(value)} kg`;
}

export function boxQty(value: number): string {
  return new Intl.NumberFormat("en-IN").format(Math.round(value));
}

/** ISO yyyy-mm-dd (or full ISO) → DD-MM-YYYY, without any time-zone shifting. */
export function dmy(iso: string | null | undefined): string {
  if (!iso) return "—";
  const [y, m, d] = iso.slice(0, 10).split("-");
  return y && m && d ? `${d}-${m}-${y}` : "—";
}

export function todayIso(): string {
  const now = new Date();
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const dd = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${mm}-${dd}`;
}

export function pct(value: number, dp = 1): string {
  return `${inrFmt(dp).format(value)}%`;
}
