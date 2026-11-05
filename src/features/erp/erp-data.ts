import { create } from "zustand";
import { persist } from "zustand/middleware";

import { MOCK_BRANCHES } from "@/mocks/data";

import { ALL_SCREENS, getScreen } from "./index";
import type { Col, Row, Table } from "./types";

/** Statuses after which a record is no longer edited in place — changes are recorded as revisions. */
export const LOCKED_STATUSES = ["Confirmed", "Approved", "Closed"] as const;

export const BRANCH_NAMES = MOCK_BRANCHES.filter((b) => b.status === "ACTIVE").map((b) => b.name);
export const BRANCH_COL: Col = {
  key: "branch",
  label: "Branch",
  type: "select",
  options: BRANCH_NAMES,
  required: true,
};

export const tableKey = (slug: string, index: number) => `${slug}:${index}`;
export const idKeyOf = (table: Table) => table.cols[0]?.key ?? "";

const seedCache = new Map<string, Row[]>();

/**
 * Starting rows of a table. Rows that point at a parent take the parent's branch,
 * so a whole chain (demand → plan → week → day → work order) stays in one branch.
 */
export function seedRows(slug: string, index: number): Row[] {
  const key = tableKey(slug, index);
  const cached = seedCache.get(key);
  if (cached) return cached;
  const table = getScreen(slug)?.tables[index];
  if (!table) return [];
  let rows: Row[] = table.rows.map((r) => ({ ...r }));
  if (!table.global) {
    const refCol = table.cols.find((c) => c.type === "ref");
    const spec = refCol?.ref;
    const parentTable = spec ? getScreen(spec.screen)?.tables[spec.table ?? 0] : undefined;
    const parentRows = spec && parentTable ? seedRows(spec.screen, spec.table ?? 0) : [];
    rows = rows.map((r, i) => {
      const parent =
        refCol && parentTable
          ? parentRows.find((p) => p[idKeyOf(parentTable)] === r[refCol.key])
          : undefined;
      return { branch: String(parent?.branch ?? BRANCH_NAMES[i % BRANCH_NAMES.length]), ...r };
    });
  }
  seedCache.set(key, rows);
  return rows;
}

interface ErpState {
  /** Rows per table once a table has been edited; untouched tables use their seed. */
  readonly rows: Record<string, Row[]>;
  /** Change log per table and row id. */
  readonly history: Record<string, Record<string, string[]>>;
  readonly setRows: (key: string, rows: Row[]) => void;
  readonly addHistory: (key: string, id: string, entry: string) => void;
}

/** Demo persistence only (localStorage). Not a backend — data stays in this browser. */
export const useErpStore = create<ErpState>()(
  persist(
    (set) => ({
      rows: {},
      history: {},
      setRows: (key, rows) => set((s) => ({ rows: { ...s.rows, [key]: rows } })),
      addHistory: (key, id, entry) =>
        set((s) => ({
          history: {
            ...s.history,
            [key]: { ...s.history[key], [id]: [...(s.history[key]?.[id] ?? []), entry] },
          },
        })),
    }),
    {
      name: "src.erp.v1",
      skipHydration: true,
      partialize: (s) => ({ rows: s.rows, history: s.history }),
    },
  ),
);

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
