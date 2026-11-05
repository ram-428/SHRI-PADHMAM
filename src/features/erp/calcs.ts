/**
 * Pure formulas taken from the Functional Design Notes. Every function here is
 * side-effect free so the screens, the overview and the tests share one source.
 */

/** Conversion factors to the base unit of each UOM category (Module 1, UOM master). */
export const UOM_FACTORS: Readonly<Record<string, { base: string; factor: number }>> = {
  KG: { base: "KG", factor: 1 },
  GM: { base: "KG", factor: 0.001 },
  LTR: { base: "LTR", factor: 1 },
  ML: { base: "LTR", factor: 0.001 },
  PCS: { base: "PCS", factor: 1 },
};

export function convertUom(qty: number, from: string, to: string): number {
  const a = UOM_FACTORS[from];
  const b = UOM_FACTORS[to];
  if (!a || !b || a.base !== b.base) return Number.NaN;
  return (qty * a.factor) / b.factor;
}

export const num = (v: unknown): number => {
  const x = typeof v === "number" ? v : Number.parseFloat(String(v ?? ""));
  return Number.isFinite(x) ? x : 0;
};

/** Module 2: Net Production Requirement = Revised Demand + Backlog - Available FG, never negative. */
export const netProduction = (revised: number, backlog: number, fg: number) => Math.max(0, revised + backlog - fg);

/** Module 2: Pending Supply = Applicable Demand - Delivered, never negative. */
export const pendingSupply = (demand: number, delivered: number) => Math.max(0, demand - delivered);

/** Module 14: completion % with a zero-demand guard. */
export const completionPct = (delivered: number, demand: number) => (demand > 0 ? (delivered / demand) * 100 : 0);

/** Module 3 / 6: Free Stock = Approved Available - Reserved. */
export const freeStock = (approved: number, reserved: number) => Math.max(0, approved - reserved);

/** Module 3: Shortage = max(0, Required - Usable). Hold and Rejected stock are never passed in. */
export const shortage = (required: number, usable: number) => Math.max(0, required - usable);

/** Module 3: required material = planned quantity x BOM quantity per unit, converted to the stock UOM. */
export function bomRequirement(planned: number, perUnit: number, perUnitUom: string, stockUom: string) {
  return convertUom(planned * perUnit, perUnitUom, stockUom);
}

/** Module 4 / 5: Outstanding PO quantity = Ordered - cumulative Received. */
export const outstandingPo = (ordered: number, received: number) => Math.max(0, ordered - received);

/** Module 5: permitted receipt quantity for a tolerance in percent. */
export const permittedReceipt = (poQty: number, tolerancePct: number) => poQty * (1 + tolerancePct / 100);
export const excessQty = (poQty: number, received: number) => Math.max(0, received - poQty);
export const exceedsTolerance = (poQty: number, received: number, tolerancePct: number) => received > permittedReceipt(poQty, tolerancePct);

/** Module 5 / 10: quantity not yet assigned a disposition. */
export const pendingQc = (received: number, approved: number, rejected: number, held = 0) => received - approved - rejected - held;

/** Module 6: stock adjustment difference. */
export const adjustmentDifference = (physical: number, system: number) => physical - system;

/** Module 6: month-end closing stock. Transfers between stock classes are not passed in. */
export const closingStock = (opening: number, increases: number, decreases: number) => opening + increases - decreases;

/** Module 7: capacity. */
export const effectiveOutput = (standardPerHour: number, efficiencyPct: number) => standardPerHour * (efficiencyPct / 100);
export function requiredHours(planned: number, standardPerHour: number, efficiencyPct: number) {
  const eff = effectiveOutput(standardPerHour, efficiencyPct);
  return eff > 0 ? planned / eff : 0;
}
export const requiredShifts = (hours: number, shiftHours: number) => (shiftHours > 0 ? Math.ceil(hours / shiftHours) : 0);

/** Module 7: number of batches for a required bulk quantity and vessel capacity (rounding rule is an open clarification, so round up). */
export const batchCount = (bulkKg: number, vesselKg: number) => (vesselKg > 0 ? Math.ceil(bulkKg / vesselKg) : 0);

/** Module 7: required bulk (KG) for a finished-unit target at an actual fill weight in grams. */
export const requiredBulkKg = (units: number, fillGrams: number) => (units * fillGrams) / 1000;

/** Module 8: material needed for a batch from a BOM proportion (percent). */
export const batchMaterial = (batchQty: number, proportionPct: number) => (batchQty * proportionPct) / 100;
export const unconsumed = (issued: number, consumed: number) => issued - consumed;

/** Module 9: theoretical filled units from bulk mass and fill mass, and the bulk left over. */
export function fillUnits(bulkKg: number, fillGrams: number) {
  if (fillGrams <= 0) return { units: 0, remainingKg: bulkKg };
  const units = Math.floor((bulkKg * 1000) / fillGrams);
  return { units, remainingKg: bulkKg - (units * fillGrams) / 1000 };
}

/** Module 9: carton formation. */
export function cartons(unitsAvailable: number, perCarton: number) {
  if (perCarton <= 0) return { complete: 0, loose: unitsAvailable };
  const complete = Math.floor(unitsAvailable / perCarton);
  return { complete, loose: unitsAvailable - complete * perCarton };
}

/** Module 12: pending return quantity for like-for-like job work. */
export const pendingReturn = (sent: number, returned: number) => Math.max(0, sent - returned);

/** Module 13: downtime between two full date-time values (handles midnight). */
export function downtimeMinutes(startIso: string, endIso: string) {
  const ms = new Date(endIso).getTime() - new Date(startIso).getTime();
  return Number.isFinite(ms) && ms > 0 ? Math.round(ms / 60000) : 0;
}
export function formatDuration(minutes: number) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h > 0 ? `${h}h ${String(m).padStart(2, "0")}m` : `${m}m`;
}
export const stockShortToMinimum = (minimum: number, available: number) => Math.max(0, minimum - available);
export const hoursSince = (current: number, previous: number) => Math.max(0, current - previous);

export const amount = (qty: number, rate: number) => qty * rate;
