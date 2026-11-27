import { num } from "./calcs";
import type { Cell, Col, MasterSource, RefSpec, Row } from "./types";

export const txt = (key: string, label: string, required = false): Col => ({ key, label, type: "text", required });
export const long = (key: string, label: string): Col => ({ key, label, type: "longtext", formOnly: true });
export const qty = (key: string, label: string, unit?: string, required = false): Col => ({ key, label, type: "number", unit, required });
export const date = (key: string, label: string, required = false): Col => ({ key, label, type: "date", required });
/** Month + year, stored as e.g. "Nov 2026". */
export const month = (key: string, label: string, required = false): Col => ({ key, label, type: "month", required });
/** Parent-transaction picker. Stores the parent id (e.g. "SPD-MPP-001"). */
export const ref = (key: string, label: string, spec: RefSpec, required = true): Col => ({ key, label, type: "ref", ref: spec, required });
/** Mark a column as inherited from the parent: shown read-only, filled when the parent is picked. */
export const inh = (col: Col): Col => ({ ...col, inherited: true, required: false });
export const dt = (key: string, label: string): Col => ({ key, label, type: "datetime" });
export const sel = (key: string, label: string, options: readonly string[], required = false): Col => ({ key, label, type: "select", options, required });
/** Dropdown filled from a Master (e.g. "skus" = finished goods in the Item Master). */
export const pick = (key: string, label: string, source: MasterSource, required = false): Col => ({ key, label, type: "select", options: [], source, required });
export const status = (key: string, options: readonly string[]): Col => ({ key, label: "Status", type: "status", options });
export const calc = (key: string, label: string, fn: (r: Row) => Cell, unit?: string): Col => ({ key, label, type: "calc", calc: fn, unit });
export const n = (r: Row, key: string) => num(r[key]);

export const DOC = ["Draft", "Submitted", "Approved", "Confirmed", "Closed"] as const;
export const ACTIVE = ["Active", "Inactive"] as const;
export const QC = ["Pending QC", "Approved", "Hold", "Rejected"] as const;
export const ACTIVITY = ["Blending", "Filling", "Packaging"] as const;
