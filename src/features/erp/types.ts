export type Cell = string | number;
export type Row = Record<string, Cell>;

export interface Col {
  readonly key: string;
  readonly label: string;
  /** calc = derived and read-only; status renders as a pill. */
  readonly type?: "text" | "number" | "date" | "datetime" | "select" | "status" | "calc" | "longtext";
  readonly options?: readonly string[];
  readonly calc?: (row: Row) => Cell;
  readonly unit?: string;
  readonly required?: boolean;
  /** Hidden from the grid (still in the form). */
  readonly formOnly?: boolean;
}

export interface Table {
  readonly label: string;
  /** When set, the first column is a system-generated reference such as `SPD-IND`. */
  readonly prefix?: string;
  readonly cols: readonly Col[];
  readonly rows: readonly Row[];
  /** A table that mirrors other transactions and cannot be edited here. */
  readonly readOnly?: boolean;
}

export interface Screen {
  readonly slug: string;
  readonly menu: MenuId;
  readonly title: string;
  readonly description: string;
  readonly tables: readonly Table[];
  /** Open clarifications / proposed items from the design notes (never silently implemented). */
  readonly pending?: readonly string[];
  /** Documented business rules enforced or displayed on this screen. */
  readonly rules?: readonly string[];
}

export type MenuId =
  | "masters"
  | "demand"
  | "mrp"
  | "purchase"
  | "inventory"
  | "quality"
  | "production"
  | "subcontracting"
  | "maintenance"
  | "delivery"
  | "reports";

export const MENUS: readonly { id: MenuId; label: string }[] = [
  { id: "masters", label: "Masters" },
  { id: "demand", label: "Customer Demand" },
  { id: "mrp", label: "MRP" },
  { id: "purchase", label: "Purchase" },
  { id: "inventory", label: "Inventory" },
  { id: "quality", label: "Quality Control" },
  { id: "production", label: "Production" },
  { id: "subcontracting", label: "Subcontracting" },
  { id: "maintenance", label: "Maintenance" },
  { id: "delivery", label: "Delivery" },
  { id: "reports", label: "Reports" },
];
