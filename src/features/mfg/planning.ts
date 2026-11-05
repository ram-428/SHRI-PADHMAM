import type { Bom, IndentLine, PurchasePlan, StockSnapshot } from "./types";

export type MaterialStatus = "Sufficient" | "Shortage" | "Data Incomplete";
export type Availability = "Not Calculated" | "Sufficient Stock" | "Shortage Identified" | "Data Incomplete";

export interface MaterialRequirement {
  materialId: string;
  layers: string[];
  perBox: number;
  required: number;
  available: number | null;
  pending: number | null;
  immediateShortage: number | null;
  netShortage: number | null;
  status: MaterialStatus;
}

/**
 * Identical material identities are consolidated (same materialId only — never
 * merged on GSM/BF alone). Missing stock is null and is never treated as zero.
 *
 * Net shortage = max(0, required − available − pending). Whether pending mill
 * stock counts as coverage is a pending client decision; the toggle is exposed
 * on the workspace.
 */
export function requirements(
  bom: Bom | undefined,
  qty: number,
  snapshot: StockSnapshot | undefined,
  countPending = true,
): MaterialRequirement[] {
  if (!bom) return [];
  const grouped = new Map<string, { layers: string[]; perBox: number }>();
  for (const line of bom.lines) {
    const entry = grouped.get(line.materialId) ?? { layers: [], perBox: 0 };
    entry.layers.push(line.layer);
    entry.perBox += line.qty;
    grouped.set(line.materialId, entry);
  }

  return [...grouped.entries()].map(([materialId, g]) => {
    const required = g.perBox * qty;
    const row = snapshot?.rows.find((r) => r.materialId === materialId);
    const available = row?.available ?? null;
    const pending = row?.pending ?? null;
    const immediateShortage = available === null ? null : Math.max(0, required - available);
    const complete = available !== null && (!countPending || pending !== null);
    const netShortage = !complete
      ? null
      : Math.max(0, required - (available ?? 0) - (countPending ? (pending ?? 0) : 0));
    const status: MaterialStatus = netShortage === null ? "Data Incomplete" : netShortage > 0 ? "Shortage" : "Sufficient";
    return { materialId, layers: g.layers, perBox: g.perBox, required, available, pending, immediateShortage, netShortage, status };
  });
}

export function planSummary(reqs: MaterialRequirement[]) {
  return {
    materials: reqs.length,
    required: reqs.reduce((s, r) => s + r.required, 0),
    available: reqs.every((r) => r.available !== null) ? reqs.reduce((s, r) => s + (r.available ?? 0), 0) : null,
    pending: reqs.every((r) => r.pending !== null) ? reqs.reduce((s, r) => s + (r.pending ?? 0), 0) : null,
    shortageCount: reqs.filter((r) => r.status === "Shortage").length,
    shortage: reqs.some((r) => r.status === "Data Incomplete") ? null : reqs.reduce((s, r) => s + (r.netShortage ?? 0), 0),
    missing: reqs.filter((r) => r.status === "Data Incomplete").length,
  };
}

export function availabilityOf(plan: PurchasePlan, reqs: MaterialRequirement[]): Availability {
  if (!plan.calculated || reqs.length === 0) return "Not Calculated";
  if (reqs.some((r) => r.status === "Data Incomplete")) return "Data Incomplete";
  if (reqs.some((r) => r.status === "Shortage")) return "Shortage Identified";
  return "Sufficient Stock";
}

export function indentLinesFrom(reqs: MaterialRequirement[]): IndentLine[] {
  return reqs
    .filter((r) => (r.netShortage ?? 0) > 0)
    .map((r) => ({
      materialId: r.materialId,
      required: r.required,
      available: r.available ?? 0,
      pending: r.pending ?? 0,
      shortage: r.netShortage ?? 0,
      qty: r.netShortage ?? 0,
      remarks: "",
    }));
}
