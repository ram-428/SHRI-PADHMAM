export type Cell = string | number;
export type Row = Record<string, Cell>;

/** Masters that ERP dropdowns can read from. */
export type MasterSource = "materials" | "skus" | "customers" | "suppliers" | "machines" | "uoms";

export interface Col {
  readonly key: string;
  readonly label: string;
  /** calc = derived and read-only; status renders as a pill. */
  readonly type?: "text" | "number" | "date" | "month" | "ref" | "datetime" | "select" | "status" | "calc" | "longtext";
  readonly options?: readonly string[];
  /** Options come from a Master (Item, Customer, Supplier, Machine) instead of a fixed list. */
  readonly source?: MasterSource;
  readonly calc?: (row: Row) => Cell;
  readonly unit?: string;
  readonly required?: boolean;
  /** Hidden from the grid (still in the form). */
  readonly formOnly?: boolean;
  /** type "ref": the parent transaction this field points to. */
  readonly ref?: RefSpec;
  /** Copied from the parent transaction when it is picked; read-only in the form. */
  readonly inherited?: boolean;
}

/** Link from a child transaction to the parent record it is created from. */
export interface RefSpec {
  /** Slug of the parent screen and index of its table. */
  readonly screen: string;
  readonly table?: number;
  /** Only parents whose values match these are offered (e.g. { status: "Confirmed" }). */
  readonly filter?: Readonly<Record<string, string>>;
  /** Child key -> parent key, copied into the child when the parent is picked. */
  readonly inherit: Readonly<Record<string, string>>;
  /** Parent keys shown to describe each option. */
  readonly describe: readonly string[];
  /** Leave the parent id out of the option text (it is still what gets stored). */
  readonly hideId?: boolean;
  /** Child quantity must fit inside the parent's balance. */
  readonly qty?: { readonly own: string; readonly parent: string; readonly label: string };
  /** A child key that may appear only once per parent (e.g. one row per week). */
  readonly unique?: string;
}

export interface Table {
  readonly label: string;
  /** When set, the first column is a system-generated reference such as `SPD-IND`. */
  readonly prefix?: string;
  readonly cols: readonly Col[];
  readonly rows: readonly Row[];
  /** A table that mirrors other transactions and cannot be edited here. */
  readonly readOnly?: boolean;
  /** Not split by branch (organisation-wide data such as the branch list itself). */
  readonly global?: boolean;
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
  | "mrp"
  | "purchase"
  | "inventory"
  | "quality"
  | "production"
  | "maintenance"
  | "delivery"
  | "reports";

export const MENUS: readonly { id: MenuId; label: string }[] = [
  { id: "masters", label: "Masters" },
  // { id: "mrp", label: "MRP" },
  // { id: "purchase", label: "Purchase" },
  // { id: "inventory", label: "Inventory" },
  // { id: "quality", label: "Quality Control" },
  // { id: "production", label: "Production" },
  // { id: "maintenance", label: "Maintenance" },
  // { id: "delivery", label: "DC" },
  // { id: "reports", label: "Reports" },
];
