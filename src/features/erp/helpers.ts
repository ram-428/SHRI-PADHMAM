import { num } from "./calcs";
import type { Cell, Col, RefSpec, Row } from "./types";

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
export const status = (key: string, options: readonly string[]): Col => ({ key, label: "Status", type: "status", options });
export const calc = (key: string, label: string, fn: (r: Row) => Cell, unit?: string): Col => ({ key, label, type: "calc", calc: fn, unit });
export const n = (r: Row, key: string) => num(r[key]);

export const DOC = ["Draft", "Submitted", "Approved", "Confirmed", "Closed"] as const;
export const ACTIVE = ["Active", "Inactive"] as const;
export const QC = ["Pending QC", "Approved", "Hold", "Rejected"] as const;
export const UOMS = ["KG", "GM", "LTR", "ML", "PCS"] as const;
export const ACTIVITY = ["Blending", "Filling", "Packaging"] as const;

/** Fixed reference masters used by every screen so the prototype data stays consistent. */
export const ITEMS = ["RM-001 Surfactant Base", "RM-002 Soda Ash", "RM-003 Fragrance", "PM-001 Sachet Film", "PM-002 Inner Carton", "PM-003 Poly Bag", "PM-004 Outer Carton", "PM-005 Tape Roll", "PM-006 Bottle 500 ML", "PM-007 Trigger Cap", "PM-008 Plain Sleeve", "PM-009 Coded Sleeve"] as const;
export const SKUS = ["SKU-001 Detergent Powder 25 g Sachet", "SKU-002 Floor Cleaner 500 ML", "SKU-003 Floor Cleaner 2 L"] as const;
export const CUSTOMERS = ["CUS-001 Lakshmi Retail Pvt Ltd", "CUS-002 Sri Murugan Traders", "CUS-003 Coastal Supermart"] as const;
export const SUPPLIERS = ["SUP-001 Anand Chemicals", "SUP-002 Bharat Packaging", "SUP-003 Kaveri Polymers"] as const;
export const MACHINES = ["MC-001 Blender 1", "MC-002 Blender 2", "MC-003 Filling Machine A", "MC-004 Filling Machine B", "MC-005 Air Compressor", "MC-006 RO Water Plant", "MC-007 DI Water System"] as const;
export const LOCATIONS = ["LOC-001 Raw Material Store", "LOC-002 Packing Store", "LOC-003 Production Floor", "LOC-004 FG Store", "LOC-005 QC Hold Area"] as const;
export const BATCHES = ["BATCH-001", "BATCH-002", "BATCH-003"] as const;
