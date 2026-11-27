import { create } from "zustand";
import { toast } from "sonner";


import { ALL_SCREENS, getScreen } from "./index";
import type { Col, Row, Table } from "./types";

/** Statuses after which a record is no longer edited in place — changes are recorded as revisions. */
export const LOCKED_STATUSES = ["Confirmed", "Approved", "Closed"] as const;

/** Branch column added to branch-scoped tables; its options are the active branches from the database. */
export const BRANCH_COL: Col = {
  key: "branch",
  label: "Branch",
  type: "select",
  options: [],
  required: true,
};

export const tableKey = (slug: string, index: number) => `${slug}:${index}`;
export const idKeyOf = (table: Table) => table.cols[0]?.key ?? "";

const seedCache = new Map<string, Row[]>();

/** Rows a table starts with before anything is saved. Screens ship without sample data, so this is empty. */
export function seedRows(slug: string, index: number): Row[] {
  const key = tableKey(slug, index);
  const cached = seedCache.get(key);
  if (cached) return cached;
  const rows: Row[] = (getScreen(slug)?.tables[index]?.rows ?? []).map((r) => ({ ...r }));
  seedCache.set(key, rows);
  return rows;
}

interface ErpTableSnapshot {
  readonly rows: Row[];
  readonly history: Record<string, string[]>;
  readonly version: number;
}

interface ErpState {
  /** Rows per saved table; tables never saved use their built-in starting rows. */
  readonly rows: Record<string, Row[]>;
  /** Change log per table and row id. */
  readonly history: Record<string, Record<string, string[]>>;
  /** Server version each table was loaded at (for conflict detection). */
  readonly versions: Record<string, number>;
  readonly loaded: boolean;
  /** Replaces the local copy with data loaded from the server. */
  readonly hydrate: (snapshot: Record<string, ErpTableSnapshot>) => void;
  /**
   * Saves a table: updates the screen immediately, then stores it in MongoDB.
   * Resolves false (and restores the previous rows) when the server rejects it.
   */
  readonly commit: (key: string, rows: Row[], historyEntry: { id: string; entry: string } | null) => Promise<boolean>;
}

export const useErpStore = create<ErpState>()((set, get) => ({
  rows: {},
  history: {},
  versions: {},
  loaded: false,
  hydrate: (snapshot) =>
    set({
      rows: Object.fromEntries(Object.entries(snapshot).filter(([, t]) => t.version > 0 || t.rows.length > 0).map(([k, t]) => [k, t.rows])),
      history: Object.fromEntries(Object.entries(snapshot).map(([k, t]) => [k, t.history])),
      versions: Object.fromEntries(Object.entries(snapshot).map(([k, t]) => [k, t.version])),
      loaded: true,
    }),
  commit: async (key, rows, historyEntry) => {
    const before = get();
    const previous = before.rows[key];
    set({ rows: { ...before.rows, [key]: rows } });
    const { saveErpTableAction, loadErpSnapshotAction } = await import("./actions");
    const result = await saveErpTableAction({ key, rows: rows as Record<string, string | number>[], baseVersion: before.versions[key] ?? 0, historyEntry });
    if (result.success) {
      set((s) => ({
        rows: { ...s.rows, [key]: result.data.rows },
        history: { ...s.history, [key]: result.data.history },
        versions: { ...s.versions, [key]: result.data.version },
      }));
      return true;
    }
    toast.error(result.message);
    if (result.code === "CONFLICT") {
      const latest = await loadErpSnapshotAction({});
      if (latest.success) get().hydrate(latest.data);
    } else {
      set((s) => {
        const next = { ...s.rows };
        if (previous) next[key] = previous;
        else delete next[key];
        return { rows: next };
      });
    }
    return false;
  },
}));

export const rowsOf = (rows: Record<string, Row[]>, slug: string, index: number): Row[] =>
  rows[tableKey(slug, index)] ?? seedRows(slug, index);

const text = (v: unknown) => String(v ?? "");

export interface ChildLink {
  readonly slug: string;
  readonly screenTitle: string;
  readonly tableIndex: number;
  readonly tableLabel: string;
  readonly id: string;
  readonly status: string;
  readonly qty: number | null;
  /** Parent key holding the quantity this child draws from (for balance checks). */
  readonly parentKey: string | null;
}

/** Child records (in any screen) that point at the given parent record. */
export function childrenOf(
  rows: Record<string, Row[]>,
  slug: string,
  tableIndex: number,
  parentId: string,
): ChildLink[] {
  const out: ChildLink[] = [];
  for (const screen of ALL_SCREENS) {
    screen.tables.forEach((table, ti) => {
      for (const col of table.cols) {
        if (
          col.type !== "ref" ||
          !col.ref ||
          col.ref.screen !== slug ||
          (col.ref.table ?? 0) !== tableIndex
        )
          continue;
        const statusKey = table.cols.find((c) => c.type === "status")?.key;
        for (const r of rowsOf(rows, screen.slug, ti)) {
          if (text(r[col.key]) !== parentId) continue;
          const own = col.ref.qty?.own;
          out.push({
            slug: screen.slug,
            screenTitle: screen.title,
            tableIndex: ti,
            tableLabel: table.label,
            id: text(r[idKeyOf(table)]),
            status: statusKey ? text(r[statusKey]) : "",
            qty: own ? Number(r[own]) || 0 : null,
            parentKey: col.ref.qty?.parent ?? null,
          });
        }
      }
    });
  }
  return out;
}
