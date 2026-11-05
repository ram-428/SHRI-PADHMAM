"use client";

import { PlusIcon } from "lucide-react";
import { useMemo, useState } from "react";

import { DataGrid, Field, FilterBar, FilterField, Modal, Notice, PageTitle, SearchBox, SelectBox, Section, StatusPill, Tabs, type Column } from "@/components/mfg/kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

import { num } from "./calcs";
import { getScreen } from "./index";
import type { Cell, Col, Row, Table } from "./types";

const display = (col: Col, row: Row): Cell => (col.type === "calc" && col.calc ? col.calc(row) : (row[col.key] ?? ""));

function format(col: Col, value: Cell) {
  if (typeof value === "number") return value.toLocaleString("en-IN", { maximumFractionDigits: 3 });
  if (col.type === "datetime" && value) return value.replace("T", " ");
  return value === "" ? "—" : value;
}

const FILTER_KEYS = /^(customer|sku|product|material|name|machine|supplier|sub|stage|type|cls|activity)$/;

type GridRow = { row: Row; index: number };

function TableView({ table }: { table: Table }) {
  const [added, setAdded] = useState<Row[]>([]);
  const [edits, setEdits] = useState<Record<number, Row>>({});
  const [history, setHistory] = useState<Record<number, string[]>>({});
  const [editing, setEditing] = useState<{ index: number; draft: Row; mode: "view" | "edit" } | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [picks, setPicks] = useState<Record<string, string>>({});

  const all = useMemo(() => [...table.rows, ...added].map((r, i) => edits[i] ?? r), [table.rows, added, edits]);
  const statusCol = table.cols.find((c) => c.type === "status");
  const dateCol = table.cols.find((c) => c.type === "date");
  const gridCols = table.cols.filter((c) => !c.formOnly);

  const filterCols = table.cols
    .filter((c) => c.type !== "calc" && c.type !== "status" && FILTER_KEYS.test(c.key))
    .map((c) => ({ col: c, values: [...new Set(all.map((r) => String(r[c.key] ?? "")).filter(Boolean))].sort() }))
    .filter((f) => f.values.length >= 2 && f.values.length <= 20)
    .slice(0, 3);

  const rows: GridRow[] = all
    .map((row, index) => ({ row, index }))
    .filter(({ row }) => {
      if (statusCol && statusFilter && row[statusCol.key] !== statusFilter) return false;
      if (dateCol) {
        const d = String(row[dateCol.key] ?? "");
        if (from && d < from) return false;
        if (to && d > to) return false;
      }
      for (const f of filterCols) {
        const pick = picks[f.col.key];
        if (pick && row[f.col.key] !== pick) return false;
      }
      return !search || table.cols.some((c) => String(display(c, row)).toLowerCase().includes(search.toLowerCase()));
    });

  const columns: Column<GridRow>[] = [
    ...gridCols.map(
      (col): Column<GridRow> => ({
        key: col.key,
        header: col.unit ? `${col.label} (${col.unit})` : col.label,
        align: col.type === "number" || (col.type === "calc" && typeof display(col, all[0] ?? {}) === "number") ? "right" : "left",
        sort: ({ row }) => display(col, row),
        render: ({ row }) => {
          const v = display(col, row);
          return col.type === "status" ? <StatusPill status={String(v)} /> : <span className={col.type === "calc" ? "font-medium" : undefined}>{format(col, v)}</span>;
        },
      }),
    ),
    {
      key: "actions",
      header: "Actions",
      render: ({ index }) => (
        <div className="flex gap-1" onClick={(e) => e.stopPropagation()}>
          <Button variant="outline" size="sm" onClick={() => openEditor(index, "view")}>
            View
          </Button>
          {!table.readOnly ? (
            <Button variant="outline" size="sm" onClick={() => openEditor(index, "edit")}>
              Edit
            </Button>
          ) : null}
        </div>
      ),
    },
  ];

  function openEditor(index: number | null, mode: "view" | "edit") {
    const base: Row = index === null ? {} : { ...all[index] };
    if (index === null && table.prefix) {
      const first = table.cols[0]?.key;
      if (first) base[first] = `${table.prefix}-${String(all.length + 1).padStart(3, "0")}`;
    }
    if (index === null && statusCol?.options?.[0]) base[statusCol.key] = statusCol.options[0];
    setErrors({});
    setEditing({ index: index ?? -1, draft: base, mode });
  }

  function save(action: "Saved" | "Submitted" | "Approved") {
    if (!editing) return;
    const next: Record<string, string> = {};
    for (const c of table.cols) {
      if (c.required && c.type !== "calc" && String(editing.draft[c.key] ?? "").trim() === "") next[c.key] = `${c.label} is required.`;
      if (c.type === "number" && num(editing.draft[c.key]) < 0) next[c.key] = `${c.label} cannot be negative.`;
    }
    setErrors(next);
    if (Object.keys(next).length) return;
    const draft = { ...editing.draft };
    if (statusCol && action !== "Saved") draft[statusCol.key] = action;
    const index = editing.index < 0 ? all.length : editing.index;
    if (editing.index < 0) setAdded((a) => [...a, draft]);
    else setEdits((e) => ({ ...e, [index]: draft }));
    setHistory((h) => ({ ...h, [index]: [...(h[index] ?? []), `${action} — ${new Date().toLocaleString("en-IN")}`] }));
    setEditing(null);
  }

  const set = (key: string, v: Cell) => setEditing((e) => (e ? { ...e, draft: { ...e.draft, [key]: v } } : e));
  const current = editing && statusCol ? String(editing.draft[statusCol.key] ?? "") : "";
  const canSubmit = Boolean(statusCol?.options?.includes("Submitted")) && current === "Draft";
  const canApprove = Boolean(statusCol?.options?.includes("Approved")) && current === "Submitted";
  const readOnlyForm = editing?.mode === "view";
  const log = editing && editing.index >= 0 ? (history[editing.index] ?? []) : [];

  return (
    <div className="space-y-3">
      <FilterBar
        action={
          !table.readOnly ? (
            <Button size="sm" onClick={() => openEditor(null, "edit")}>
              <PlusIcon className="size-4" aria-hidden="true" />
              Add New
            </Button>
          ) : null
        }
        onReset={() => {
          setSearch("");
          setStatusFilter("");
          setFrom("");
          setTo("");
          setPicks({});
        }}
      >
        <SearchBox value={search} onChange={setSearch} placeholder="Search this table" />
        {statusCol ? (
          <FilterField label="Status">
            <SelectBox value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              <option value="">All</option>
              {statusCol.options?.map((o) => (
                <option key={o} value={o}>
                  {o}
                </option>
              ))}
            </SelectBox>
          </FilterField>
        ) : null}
        {dateCol ? (
          <>
            <FilterField label="From date">
              <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
            </FilterField>
            <FilterField label="To date">
              <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
            </FilterField>
          </>
        ) : null}
        {filterCols.map(({ col, values }) => (
          <FilterField key={col.key} label={col.label}>
            <SelectBox value={picks[col.key] ?? ""} onChange={(e) => setPicks((p) => ({ ...p, [col.key]: e.target.value }))}>
              <option value="">All</option>
              {values.map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </SelectBox>
          </FilterField>
        ))}
      </FilterBar>
      <DataGrid rows={rows} columns={columns} rowKey={({ index }) => String(index)} resetKey={`${search}|${statusFilter}|${from}|${to}|${JSON.stringify(picks)}`} onRowClick={({ index }) => openEditor(index, "view")} />
      <Modal
        open={editing !== null}
        onOpenChange={(o) => !o && setEditing(null)}
        title={editing ? `${editing.mode === "view" ? "View" : editing.index >= 0 ? "Edit" : "Add"} ${table.label}` : ""}
        description="Demonstration data only — changes last until the page is reloaded."
        size="lg"
        footer={
          readOnlyForm ? (
            <>
              <Button variant="outline" onClick={() => setEditing(null)}>
                Close
              </Button>
              {!table.readOnly ? <Button onClick={() => setEditing((e) => (e ? { ...e, mode: "edit" } : e))}>Edit</Button> : null}
            </>
          ) : (
            <>
              <Button variant="outline" onClick={() => setEditing(null)}>
                Cancel
              </Button>
              <Button variant={canSubmit || canApprove ? "outline" : "primary"} onClick={() => save("Saved")}>
                Save
              </Button>
              {canSubmit ? <Button onClick={() => save("Submitted")}>Submit</Button> : null}
              {canApprove ? <Button onClick={() => save("Approved")}>Approve</Button> : null}
            </>
          )
        }
      >
        {editing ? (
          <div className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-2">
              {table.cols.map((col) => {
                const value = display(col, editing.draft);
                const common = { label: col.label, required: col.required && !readOnlyForm, error: errors[col.key] };
                if (col.type === "calc") {
                  return (
                    <Field key={col.key} {...common} hint="Calculated — not editable">
                      <Input value={String(format(col, value))} readOnly disabled />
                    </Field>
                  );
                }
                if (col.type === "status") {
                  return (
                    <Field key={col.key} {...common} hint="Changes through Submit / Approve">
                      <Input value={String(value)} readOnly disabled />
                    </Field>
                  );
                }
                if (col.type === "select") {
                  return (
                    <Field key={col.key} {...common}>
                      <SelectBox value={String(value)} disabled={readOnlyForm} onChange={(e) => set(col.key, e.target.value)}>
                        <option value="">Select {col.label}</option>
                        {col.options?.map((o) => (
                          <option key={o} value={o}>
                            {o}
                          </option>
                        ))}
                      </SelectBox>
                    </Field>
                  );
                }
                if (col.type === "longtext") {
                  return (
                    <Field key={col.key} {...common} className="sm:col-span-2">
                      <Textarea value={String(value)} disabled={readOnlyForm} onChange={(e) => set(col.key, e.target.value)} />
                    </Field>
                  );
                }
                if (col.type === "number") {
                  return (
                    <Field key={col.key} {...common}>
                      <Input type="number" min={0} value={String(value)} disabled={readOnlyForm} onChange={(e) => set(col.key, e.target.value === "" ? "" : Number(e.target.value))} />
                    </Field>
                  );
                }
                return (
                  <Field key={col.key} {...common}>
                    <Input type={col.type === "date" ? "date" : col.type === "datetime" ? "datetime-local" : "text"} value={String(value)} disabled={readOnlyForm} onChange={(e) => set(col.key, e.target.value)} />
                  </Field>
                );
              })}
            </div>
            {editing.index >= 0 ? (
              <div className="border-border rounded-lg border p-3">
                <p className="text-sm font-semibold">Transaction history</p>
                <ul className="text-muted-foreground mt-1.5 list-disc space-y-0.5 pl-5 text-xs">
                  <li>Created (demonstration record)</li>
                  {log.map((entry) => (
                    <li key={entry}>{entry}</li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        ) : null}
      </Modal>
    </div>
  );
}

export function ErpScreen({ slug }: { slug: string }) {
  const screen = getScreen(slug);
  const [tab, setTab] = useState(0);

  if (!screen) return <Notice tone="destructive">Screen not found.</Notice>;

  const table = screen.tables[tab] ?? screen.tables[0];
  const labels = screen.tables.map((t) => t.label);

  return (
    <div className="space-y-5">
      <PageTitle title={screen.title} description={screen.description} actions={<span className="border-border bg-surface rounded-full border px-3 py-1 text-xs font-medium">Unit: Unit 1 (from your login)</span>} />
      <Notice>Prototype with fixed demonstration data. Formulas are calculated live from the documented design notes.</Notice>
      {labels.length > 1 ? <Tabs tabs={labels} value={table?.label ?? ""} onChange={(l) => setTab(Math.max(0, labels.indexOf(l)))} /> : null}
      {table ? <TableView key={`${slug}-${table.label}`} table={table} /> : null}
      {screen.rules?.length ? (
        <Section title="Business rules" subtitle="From the design notes">
          <ul className="list-disc space-y-1 pl-5 text-sm">
            {screen.rules.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        </Section>
      ) : null}
      {screen.pending?.length ? (
        <Section title="Open clarifications" subtitle="Not implemented until confirmed" defaultOpen={false}>
          <ul className="list-disc space-y-1 pl-5 text-sm">
            {screen.pending.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        </Section>
      ) : null}
    </div>
  );
}
