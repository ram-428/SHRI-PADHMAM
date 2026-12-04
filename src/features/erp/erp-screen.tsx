"use client";

import { PlusIcon } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";

import {
  DataGrid,
  Field,
  MonthYearPicker,
  currentMonthLabel,
  FilterBar,
  FilterField,
  Modal,
  Notice,
  PageTitle,
  SearchBox,
  SelectBox,
  Section,
  StatusPill,
  Tabs,
  type Column,
} from "@/components/mfg/kit";
import { ActionIcons } from "@/components/tables/action-icons";
import { Button } from "@/components/ui/button";
import { DateInput } from "@/components/ui/date-input";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { useBranchStore } from "@/stores/branch-store";
import { useMasterOptions } from "@/stores/master-options-store";
import { formatDate, formatDateTime } from "@/utils/format";

import { num } from "./calcs";
import {
  BRANCH_COL,
  LOCKED_STATUSES,
  childrenOf,
  idKeyOf,
  rowsOf,
  tableKey,
  useErpStore,
} from "./erp-data";
import { getScreen } from "./index";
import type { Cell, Col, Row, Table } from "./types";

const display = (col: Col, row: Row): Cell =>
  col.type === "calc" && col.calc ? col.calc(row) : (row[col.key] ?? "");
const text = (v: unknown) => String(v ?? "");
const fmtNum = (v: number) => v.toLocaleString("en-IN", { maximumFractionDigits: 3 });

function format(col: Col, value: Cell) {
  if (typeof value === "number") return fmtNum(value);
  if (col.type === "date" && value) return formatDate(value);
  if (col.type === "datetime" && value) return formatDateTime(value);
  return value === "" ? "—" : value;
}

const FILTER_KEYS =
  /^(customer|sku|product|material|name|machine|supplier|sub|stage|type|cls|activity)$/;

type GridRow = { row: Row; index: number };
type Action = "Saved" | "Submitted" | "Approved" | "Confirmed";

const recordHref = (slug: string, tableIndex: number, id: string) =>
  `/erp/${slug}?t=${tableIndex}&open=${encodeURIComponent(id)}`;

interface TableViewProps {
  slug: string;
  tableIndex: number;
  table: Table;
  openId?: string;
}

function TableView({ slug, tableIndex, table: source, openId }: TableViewProps) {
  const selectedBranch = useBranchStore((s) => s.branch);
  const rowsMap = useErpStore((s) => s.rows);
  const historyMap = useErpStore((s) => s.history);
  const commit = useErpStore((s) => s.commit);
  const branchNames = useBranchStore((s) => s.branches);
  const masterOptions = useMasterOptions((s) => s.options);

  const scoped = !source.global;
  const branchCol = branchNames.length ? { ...BRANCH_COL, options: branchNames } : BRANCH_COL;
  // Dropdowns marked with a master source (items, customers, …) are filled from the Masters.
  const sourcedCols = source.cols.map((c) =>
    c.source ? { ...c, options: masterOptions[c.source] } : c,
  );
  const table: Table = { ...source, cols: scoped ? [...sourcedCols, branchCol] : sourcedCols };
  const key = tableKey(slug, tableIndex);
  const idKey = idKeyOf(source);
  const all = rowsOf(rowsMap, slug, tableIndex);

  const [editing, setEditing] = useState<{
    index: number;
    draft: Row;
    mode: "view" | "edit";
  } | null>(() => {
    const index = openId ? all.findIndex((r) => text(r[idKey]) === openId) : -1;
    return index >= 0 ? { index, draft: { ...all[index]! }, mode: "view" } : null;
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [deleting, setDeleting] = useState<number | null>(null);
  const [reason, setReason] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [picks, setPicks] = useState<Record<string, string>>({});
  const [savedTick, setSavedTick] = useState(0);

  const statusCol = table.cols.find((c) => c.type === "status");
  const dateCol = table.cols.find((c) => c.type === "date" && !c.inherited);
  const gridCols = table.cols.filter((c) => !c.formOnly);

  const filterCols = table.cols
    .filter(
      (c) =>
        c.type !== "calc" && c.type !== "status" && c.type !== "ref" && FILTER_KEYS.test(c.key),
    )
    .map((c) => ({
      col: c,
      values: [...new Set(all.map((r) => text(r[c.key])).filter(Boolean))].sort(),
    }))
    .filter((f) => f.values.length >= 2 && f.values.length <= 20)
    .slice(0, 3);

  const rows: GridRow[] = all
    .map((row, index) => ({ row, index }))
    .filter(({ row }) => {
      if (scoped && row.branch !== selectedBranch) return false;
      if (statusCol && statusFilter && row[statusCol.key] !== statusFilter) return false;
      if (dateCol) {
        const d = text(row[dateCol.key]);
        if (from && d < from) return false;
        if (to && d > to) return false;
      }
      for (const f of filterCols) {
        const pick = picks[f.col.key];
        if (pick && row[f.col.key] !== pick) return false;
      }
      return (
        !search ||
        table.cols.some((c) => text(display(c, row)).toLowerCase().includes(search.toLowerCase()))
      );
    })
    // Newest first: records are stored in the order they were added.
    .reverse();

  /** The parent table a "ref" column points at. */
  function parentOf(col: Col) {
    const spec = col.ref;
    const parentTable = spec ? getScreen(spec.screen)?.tables[spec.table ?? 0] : undefined;
    if (!spec || !parentTable) return null;
    return {
      spec,
      parentTable,
      parentIdKey: idKeyOf(parentTable),
      parentRows: rowsOf(rowsMap, spec.screen, spec.table ?? 0),
    };
  }

  /** Parent records that can be picked: right branch, right status, plus the current parent. */
  function parentOptions(col: Col, current: string) {
    const p = parentOf(col);
    if (!p) return [];
    return p.parentRows
      .filter(
        (r) =>
          text(r[p.parentIdKey]) === current ||
          ((p.parentTable.global || r.branch === selectedBranch) &&
            Object.entries(p.spec.filter ?? {}).every(([k, v]) => r[k] === v)),
      )
      .map((r) => ({
        id: text(r[p.parentIdKey]),
        label: [
          ...(p.spec.hideId ? [] : [text(r[p.parentIdKey])]),
          ...p.spec.describe.map((k) => text(r[k])),
        ]
          .filter(Boolean)
          .join(" · "),
      }));
  }

  /** Allocated / remaining quantity of a child against its parent, for the record being edited. */
  function balanceFor(col: Col, draft: Row, editIndex: number) {
    const p = parentOf(col);
    const q = col.ref?.qty;
    const parentId = text(draft[col.key]);
    if (!p || !q || !parentId) return null;
    const parent = p.parentRows.find((r) => text(r[p.parentIdKey]) === parentId);
    if (!parent) return null;
    const parentQty = num(parent[q.parent]);
    const others = all.reduce(
      (t, r, i) => (i !== editIndex && text(r[col.key]) === parentId ? t + num(r[q.own]) : t),
      0,
    );
    const own = num(draft[q.own]);
    return {
      parentQty,
      others,
      own,
      remaining: parentQty - others - own,
      available: parentQty - others,
      label: q.label,
    };
  }

  function pickParent(col: Col, id: string) {
    const p = parentOf(col);
    const parent = p?.parentRows.find((r) => text(r[p.parentIdKey]) === id);
    setEditing((e) => {
      if (!e || !p) return e;
      const draft: Row = { ...e.draft, [col.key]: id };
      for (const [childKey, parentKey] of Object.entries(p.spec.inherit))
        draft[childKey] = parent ? (parent[parentKey] ?? "") : "";
      if (scoped && parent?.branch) draft.branch = parent.branch;
      return { ...e, draft };
    });
  }

  const columns: Column<GridRow>[] = [
    ...gridCols.map((col): Column<GridRow> => ({
      key: col.key,
      header: col.unit ? `${col.label} (${col.unit})` : col.label,
      align:
        col.type === "number" ||
        (col.type === "calc" && typeof display(col, all[0] ?? {}) === "number")
          ? "right"
          : "left",
      sort: ({ row }) => display(col, row),
      render: ({ row }) => {
        const v = display(col, row);
        if (col.type === "ref" && col.ref && v) {
          return (
            <Link
              href={recordHref(col.ref.screen, col.ref.table ?? 0, text(v))}
              onClick={(e) => e.stopPropagation()}
              className="text-primary font-medium underline-offset-2 hover:underline"
            >
              {text(v)}
            </Link>
          );
        }
        return col.type === "status" ? (
          <StatusPill status={String(v)} />
        ) : (
          <span className={col.type === "calc" ? "font-medium" : undefined}>{format(col, v)}</span>
        );
      },
    })),
    {
      key: "actions",
      header: "Actions",
      render: ({ row, index }) => (
        <ActionIcons
          className="justify-start"
          label={`${table.label} ${text(row[idKey]) || index + 1}`}
          onView={() => openEditor(index, "view")}
          onEdit={!table.readOnly ? () => openEditor(index, "edit") : undefined}
          onDelete={!table.readOnly ? () => askDelete(index) : undefined}
        />
      ),
    },
  ];

  function openEditor(index: number | null, mode: "view" | "edit") {
    const base: Row = index === null ? {} : { ...all[index] };
    if (index === null && table.prefix) {
      const first = table.cols[0]?.key;
      if (first) base[first] = `${table.prefix}-${String(all.length + 1).padStart(3, "0")}`;
    }
    if (index === null)
      for (const c of table.cols)
        if (c.type === "month" && !c.inherited) base[c.key] = currentMonthLabel();
    if (index === null && scoped) base.branch = selectedBranch;
    if (index === null && statusCol?.options?.[0]) base[statusCol.key] = statusCol.options[0];
    setErrors({});
    setReason("");
    setEditing({ index: index ?? -1, draft: base, mode });
  }

  const original = editing && editing.index >= 0 ? all[editing.index] : undefined;
  const needsRevisionReason = Boolean(
    statusCol &&
    original &&
    (LOCKED_STATUSES as readonly string[]).includes(text(original[statusCol.key])),
  );

  function save(action: Action) {
    if (!editing) return;
    const next: Record<string, string> = {};
    for (const c of table.cols) {
      if (c.required && c.type !== "calc" && text(editing.draft[c.key]).trim() === "")
        next[c.key] = c.type === "ref" ? `Select the ${c.label}.` : `${c.label} is required.`;
      if (c.type === "number" && num(editing.draft[c.key]) < 0)
        next[c.key] = `${c.label} cannot be negative.`;
      if (c.type === "ref" && c.ref && text(editing.draft[c.key])) {
        const bal = balanceFor(c, editing.draft, editing.index);
        if (bal && c.ref.qty && bal.remaining < 0)
          next[c.ref.qty.own] =
            `Exceeds the ${bal.label} balance: only ${fmtNum(bal.available)} left (${fmtNum(bal.parentQty)} − ${fmtNum(bal.others)} already allocated).`;
        const u = c.ref.unique;
        if (
          u &&
          text(editing.draft[u]) &&
          all.some(
            (r, i) =>
              i !== editing.index &&
              text(r[c.key]) === text(editing.draft[c.key]) &&
              text(r[u]) === text(editing.draft[u]),
          )
        ) {
          next[u] =
            u === c.key
              ? `A ${table.label.toLowerCase()} record already exists for this parent.`
              : `${table.cols.find((x) => x.key === u)?.label ?? u} is already used for this parent.`;
        }
      }
    }
    if (needsRevisionReason && !reason.trim())
      next.__reason = "Enter the reason for this revision.";
    setErrors(next);
    if (Object.keys(next).length) return;

    const draft = { ...editing.draft };
    if (statusCol && action !== "Saved") draft[statusCol.key] = action;
    const id = text(draft[idKey]) || `#${editing.index}`;
    const stamp = formatDateTime(new Date());
    const others = editing.index < 0 ? all : all.filter((_, i) => i !== editing.index);
    const nextRows = [draft, ...others];
    const changes =
      needsRevisionReason && original
        ? table.cols
            .filter((c) => c.type !== "calc" && text(original[c.key]) !== text(draft[c.key]))
            .map(
              (c) =>
                `${c.label}: ${text(format(c, original[c.key] ?? "")) || "—"} → ${text(format(c, draft[c.key] ?? "")) || "—"}`,
            )
        : [];
    const entry =
      needsRevisionReason && original
        ? `Revised — ${reason.trim()}${changes.length ? ` (${changes.join("; ")})` : ""} — ${stamp}`
        : `${editing.index < 0 ? "Created" : action} — ${stamp}`;
    void commit(key, nextRows, { id, entry });
    setSavedTick((n) => n + 1);
    setEditing(null);
  }

  const set = (k: string, v: Cell) =>
    setEditing((e) => (e ? { ...e, draft: { ...e.draft, [k]: v } } : e));
  const current = editing && statusCol ? text(editing.draft[statusCol.key]) : "";
  const opts = statusCol?.options ?? [];
  const canSubmit = opts.includes("Submitted") && current === "Draft";
  const canApprove = opts.includes("Approved") && current === "Submitted";
  const canConfirm =
    opts.includes("Confirmed") &&
    (opts.includes("Approved") ? current === "Approved" : current === "Draft");
  const readOnlyForm = editing?.mode === "view";
  const editingId = editing ? text(editing.draft[idKey]) || `#${editing.index}` : "";
  const log = editing && editing.index >= 0 ? (historyMap[key]?.[editingId] ?? []) : [];
  const children =
    editing && editing.index >= 0 ? childrenOf(rowsMap, slug, tableIndex, editingId) : [];
  const parentLinks = editing
    ? table.cols.filter((c) => c.type === "ref" && c.ref && text(editing.draft[c.key]))
    : [];

  /**
   * Delete is refused for confirmed / approved / closed records (revise or close them
   * instead) and for records that other records were created from.
   */
  function deleteBlocker(index: number): string | null {
    const row = all[index];
    if (!row) return null;
    if (statusCol && (LOCKED_STATUSES as readonly string[]).includes(text(row[statusCol.key])))
      return `It is ${text(row[statusCol.key])}. Revise it instead of deleting.`;
    const id = text(row[idKey]);
    const kids = id ? childrenOf(rowsMap, slug, tableIndex, id) : [];
    if (kids.length)
      return `It is used by ${kids.map((k) => `${k.screenTitle} ${k.id}`).join(", ")}.`;
    return null;
  }
  function askDelete(index: number) {
    const blocker = deleteBlocker(index);
    if (blocker) {
      toast.error(`Cannot delete this record. ${blocker}`);
      return;
    }
    setDeleting(index);
  }
  async function confirmDelete() {
    if (deleting === null) return;
    const row = all[deleting];
    const id = text(row?.[idKey]) || `#${deleting}`;
    const ok = await commit(
      key,
      all.filter((_, i) => i !== deleting),
      { id, entry: `Deleted — ${formatDateTime(new Date())}` },
    );
    if (ok) toast.success(`Deleted ${table.label} ${id}`);
    setDeleting(null);
  }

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
              <DateInput value={from} aria-label="From date" onChange={setFrom} />
            </FilterField>
            <FilterField label="To date">
              <DateInput value={to} aria-label="To date" onChange={setTo} />
            </FilterField>
          </>
        ) : null}
        {filterCols.map(({ col, values }) => (
          <FilterField key={col.key} label={col.label}>
            <SelectBox
              value={picks[col.key] ?? ""}
              onChange={(e) => setPicks((p) => ({ ...p, [col.key]: e.target.value }))}
            >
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
      <DataGrid
        rows={rows}
        columns={columns}
        rowKey={({ index }) => String(index)}
        resetKey={`${selectedBranch}|${search}|${statusFilter}|${from}|${to}|${JSON.stringify(picks)}|${savedTick}`}
        onRowClick={({ index }) => openEditor(index, "view")}
      />
      {deleting !== null ? (
        <Modal
          open
          onOpenChange={(o) => !o && setDeleting(null)}
          size="sm"
          title={`Delete ${table.label} ${text(all[deleting]?.[idKey]) || ""}?`}
          description="This permanently removes the record for all users. It cannot be undone."
          footer={
            <>
              <Button variant="outline" onClick={() => setDeleting(null)}>
                Cancel
              </Button>
              <Button variant="destructive" onClick={() => void confirmDelete()}>
                Delete
              </Button>
            </>
          }
        >
          <p className="text-sm">The record and its row in this table will be deleted.</p>
        </Modal>
      ) : null}
      <Modal
        open={editing !== null}
        onOpenChange={(o) => !o && setEditing(null)}
        title={
          editing
            ? `${editing.mode === "view" ? "View" : editing.index >= 0 ? "Edit" : "Add"} ${table.label}`
            : ""
        }
        description="Saved to the database and visible to all users."
        size="lg"
        footer={
          readOnlyForm ? (
            <>
              <Button variant="outline" onClick={() => setEditing(null)}>
                Close
              </Button>
              {!table.readOnly ? (
                <Button onClick={() => setEditing((e) => (e ? { ...e, mode: "edit" } : e))}>
                  Edit
                </Button>
              ) : null}
            </>
          ) : (
            <>
              <Button variant="outline" onClick={() => setEditing(null)}>
                Cancel
              </Button>
              <Button
                variant={canSubmit || canApprove ? "outline" : "primary"}
                onClick={() => save("Saved")}
              >
                Save
              </Button>
              {canSubmit ? <Button onClick={() => save("Submitted")}>Submit</Button> : null}
              {canApprove ? <Button onClick={() => save("Approved")}>Approve</Button> : null}
              {canConfirm ? <Button onClick={() => save("Confirmed")}>Confirm</Button> : null}
            </>
          )
        }
      >
        {editing ? (
          <div className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-2">
              {table.cols.map((col) => {
                const value = display(col, editing.draft);
                const common = {
                  label: col.label,
                  required: col.required && !readOnlyForm,
                  error: errors[col.key],
                  hint: col.inherited ? "From the parent transaction" : undefined,
                };
                const lock = readOnlyForm || Boolean(col.inherited);
                if (col.type === "ref" && col.ref) {
                  const options = parentOptions(col, text(value));
                  const bal = balanceFor(col, editing.draft, editing.index);
                  return (
                    <Field key={col.key} {...common} hint={undefined}>
                      <SelectBox
                        value={text(value)}
                        disabled={readOnlyForm || editing.index >= 0}
                        onChange={(e) => pickParent(col, e.target.value)}
                      >
                        <option value="">Select {col.label}</option>
                        {options.map((o) => (
                          <option key={o.id} value={o.id}>
                            {o.label}
                          </option>
                        ))}
                      </SelectBox>
                      {options.length === 0 ? (
                        <p className="text-muted-foreground mt-1 text-xs">
                          No {col.ref.filter?.status ? col.ref.filter.status.toLowerCase() : ""}{" "}
                          records available in this branch yet.
                        </p>
                      ) : null}
                      {bal ? (
                        <p
                          className={`mt-1 text-xs ${bal.remaining < 0 ? "text-destructive font-medium" : "text-muted-foreground"}`}
                        >
                          {bal.label}: {fmtNum(bal.parentQty)} · Allocated by others:{" "}
                          {fmtNum(bal.others)} · This record: {fmtNum(bal.own)} · Remaining:{" "}
                          {fmtNum(bal.remaining)}
                        </p>
                      ) : null}
                    </Field>
                  );
                }
                if (col.type === "calc") {
                  return (
                    <Field key={col.key} {...common} hint="Calculated — not editable">
                      <Input value={String(format(col, value))} readOnly disabled />
                    </Field>
                  );
                }
                if (col.type === "status") {
                  return (
                    <Field
                      key={col.key}
                      {...common}
                      hint="Changes through Submit / Approve / Confirm"
                    >
                      <Input value={String(value)} readOnly disabled />
                    </Field>
                  );
                }
                if (col.type === "select") {
                  return (
                    <Field key={col.key} {...common}>
                      <SelectBox
                        value={String(value)}
                        disabled={lock}
                        onChange={(e) => set(col.key, e.target.value)}
                      >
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
                      <Textarea
                        value={String(value)}
                        disabled={readOnlyForm}
                        onChange={(e) => set(col.key, e.target.value)}
                      />
                    </Field>
                  );
                }
                if (col.type === "month") {
                  return (
                    <Field key={col.key} {...common}>
                      <MonthYearPicker
                        value={String(value)}
                        disabled={lock}
                        onChange={(v) => set(col.key, v)}
                      />
                    </Field>
                  );
                }
                if (col.type === "number") {
                  return (
                    <Field key={col.key} {...common}>
                      <Input
                        type="number"
                        min={0}
                        value={String(value)}
                        disabled={lock}
                        onChange={(e) =>
                          set(col.key, e.target.value === "" ? "" : Number(e.target.value))
                        }
                      />
                    </Field>
                  );
                }
                if (col.type === "date") {
                  return (
                    <Field key={col.key} {...common}>
                      <DateInput
                        value={String(value)}
                        disabled={lock}
                        aria-label={col.label}
                        onChange={(iso) => set(col.key, iso)}
                      />
                    </Field>
                  );
                }
                return (
                  <Field key={col.key} {...common}>
                    <Input
                      type={col.type === "datetime" ? "datetime-local" : "text"}
                      value={String(value)}
                      disabled={lock}
                      onChange={(e) => set(col.key, e.target.value)}
                    />
                  </Field>
                );
              })}
            </div>
            {needsRevisionReason && !readOnlyForm ? (
              <Field
                label="Revision reason"
                required
                error={errors.__reason}
                hint="This record is confirmed. Changes are kept as a revision with this reason; the history below keeps the original values."
              >
                <Input value={reason} onChange={(e) => setReason(e.target.value)} />
              </Field>
            ) : null}
            {parentLinks.length || children.length ? (
              <div className="border-border rounded-lg border p-3">
                <p className="text-sm font-semibold">Related records</p>
                <ul className="mt-1.5 space-y-1 text-xs">
                  {parentLinks.map((c) => (
                    <li key={c.key}>
                      <span className="text-muted-foreground">Parent · {c.label}: </span>
                      <Link
                        href={recordHref(
                          c.ref!.screen,
                          c.ref!.table ?? 0,
                          text(editing.draft[c.key]),
                        )}
                        className="text-primary font-medium underline-offset-2 hover:underline"
                      >
                        {text(editing.draft[c.key])}
                      </Link>
                    </li>
                  ))}
                  {children.map((c) => (
                    <li key={`${c.slug}-${c.tableIndex}-${c.id}`}>
                      <span className="text-muted-foreground">Child · {c.screenTitle}: </span>
                      <Link
                        href={recordHref(c.slug, c.tableIndex, c.id)}
                        className="text-primary font-medium underline-offset-2 hover:underline"
                      >
                        {c.id}
                      </Link>
                      {c.qty !== null ? <span> · {fmtNum(c.qty)}</span> : null}
                      {c.status ? (
                        <span className="text-muted-foreground"> · {c.status}</span>
                      ) : null}
                    </li>
                  ))}
                </ul>
                {(() => {
                  const withQty = children.filter((c) => c.qty !== null && c.parentKey);
                  const parentKey = withQty[0]?.parentKey;
                  if (!parentKey) return null;
                  const parentQty = num(editing.draft[parentKey]);
                  const allocated = withQty.reduce((t, c) => t + (c.qty ?? 0), 0);
                  const over = allocated > parentQty;
                  return (
                    <p
                      className={`mt-2 text-xs ${over ? "text-destructive font-medium" : "text-muted-foreground"}`}
                    >
                      Allocated to child records: {fmtNum(allocated)} of {fmtNum(parentQty)} ·
                      Remaining: {fmtNum(parentQty - allocated)}
                      {over
                        ? " — this record was revised below what is already allocated. Review the child records."
                        : ""}
                    </p>
                  );
                })()}
              </div>
            ) : null}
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
  const params = useSearchParams();
  const openId = params.get("open") ?? undefined;
  const [tab, setTab] = useState(() => Math.max(0, Number(params.get("t")) || 0));

  if (!screen) return <Notice tone="destructive">Screen not found.</Notice>;

  const tableIndex = screen.tables[tab] ? tab : 0;
  const table = screen.tables[tableIndex];
  const labels = screen.tables.map((t) => t.label);

  return (
    <div className="space-y-5">
      <PageTitle
        title={screen.title}
        description={screen.description}
        actions={
          <span className="border-border bg-surface rounded-full border px-3 py-1 text-xs font-medium">
            Unit: Unit 1 (from your login)
          </span>
        }
      />
      <Notice>
        Records you save are stored in the database and shared with all users. Dropdowns read from
        the Masters. Linked records and balances update across screens; formulas follow the
        documented design notes.
      </Notice>
      {labels.length > 1 ? (
        <Tabs
          tabs={labels}
          value={table?.label ?? ""}
          onChange={(l) => setTab(Math.max(0, labels.indexOf(l)))}
        />
      ) : null}
      {table ? (
        <TableView
          key={`${slug}-${tableIndex}-${openId ?? ""}`}
          slug={slug}
          tableIndex={tableIndex}
          table={table}
          openId={openId}
        />
      ) : null}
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
        <Section
          title="Open clarifications"
          subtitle="Not implemented until confirmed"
          defaultOpen={false}
        >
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
