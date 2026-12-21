"use client";

import { PlusIcon, Trash2Icon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";

import { Field, MiniTable, Notice, PageTitle, SelectBox, StatusPill } from "@/components/mfg/kit";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DateInput } from "@/components/ui/date-input";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ROUTES } from "@/constants/routes";
import { SearchSelect } from "@/features/masters/components/search-select";
import { formatDate } from "@/utils/format";

import { saveIndentAction } from "../actions";
import {
  MONTH_PATTERN,
  QTY_KEYS,
  monthLabel,
  shiftMonth,
  splitWeeks,
  sumOf,
  type IndentDetail,
  type IndentEntryContext,
  type IndentRow,
  type QtyKey,
} from "../definitions";

const fmt = (n: number) => n.toLocaleString("en-IN");
const entryHref = (query: Record<string, string>) =>
  `${ROUTES.CUSTOMER_INDENT_ENTRY}?${new URLSearchParams(query).toString()}`;
/** Whole, non-negative number from what was typed ("" counts as 0). */
const toQty = (raw: string) => Math.max(0, Number.parseInt(raw.replace(/\D/g, ""), 10) || 0);

interface IndentEntryProps {
  context: IndentEntryContext;
  /** The indent being viewed / edited; null for a new entry. */
  detail: IndentDetail | null;
  /** "edit" opens a draft for changes; otherwise it opens read-only. */
  mode: "edit" | "view";
  /** Starting customer and month for a new entry. */
  start: { customer: string; month: string };
  today: string;
  canCreate: boolean;
  canEdit: boolean;
}

export function IndentEntry({
  context,
  detail,
  mode,
  start,
  today,
  canCreate,
  canEdit,
}: IndentEntryProps) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [saving, setSaving] = useState<null | "Draft" | "Submitted">(null);
  const [leaving, setLeaving] = useState<null | "back" | "new" | "next">(null);
  const isNew = detail === null;
  const locked = detail?.status === "Submitted" && !canEdit;
  const [editing, setEditing] = useState(isNew || (mode === "edit" && !locked));
  const readOnly = !editing;

  const [date, setDate] = useState(detail?.date ?? today);
  const [customer, setCustomer] = useState(detail?.customer ?? start.customer ?? "");
  const [month, setMonth] = useState(detail?.month ?? start.month);
  const [remarks, setRemarks] = useState(detail?.remarks ?? "");
  const [rows, setRows] = useState<IndentRow[]>(() => detail?.rows ?? []);
  const [dirty, setDirty] = useState(false);
  const [addSku, setAddSku] = useState("");
  const [error, setError] = useState<string | null>(null);

  const skuById = useMemo(() => new Map(context.skus.map((s) => [s.id, s])), [context.skus]);
  const customerOptions = useMemo(() => {
    const list = [...context.customers];
    if (detail && !list.some((c) => c.id === detail.customer))
      list.push({ id: detail.customer, name: detail.customerName });
    return list;
  }, [context.customers, detail]);
  const customerName = customerOptions.find((c) => c.id === customer)?.name ?? "";
  const nameOf = (sku: string) => skuById.get(sku)?.name ?? sku;
  const uomOf = (sku: string) => skuById.get(sku)?.uom ?? "";

  const valid = rows.length > 0 && rows.every((r) => sumOf(r.w) === r.firm);
  const monthOk = MONTH_PATTERN.test(month);
  const offsets = [-1, 0, 1, 2];

  function touch<T>(setter: (v: T) => void, value: T) {
    setter(value);
    setDirty(true);
  }

  function changeCustomerOrMonth(nextCustomer: string, nextMonth: string) {
    setCustomer(nextCustomer);
    setMonth(nextMonth);
    setDirty(true);
  }

  function setQty(sku: string, key: QtyKey, raw: string) {
    setRows((current) =>
      current.map((r) => {
        if (r.sku !== sku) return r;
        const value = toQty(raw);
        // A balanced weekly split follows the firm quantity; an unbalanced one is left for the user.
        return key === "firm"
          ? { ...r, firm: value, w: sumOf(r.w) === r.firm ? splitWeeks(value) : r.w }
          : { ...r, [key]: value };
      }),
    );
    setDirty(true);
  }
  function setWeek(sku: string, index: number, raw: string) {
    setRows((current) =>
      current.map((r) =>
        r.sku === sku ? { ...r, w: r.w.map((v, i) => (i === index ? toQty(raw) : v)) } : r,
      ),
    );
    setDirty(true);
  }
  function addRow() {
    if (!addSku || rows.some((r) => r.sku === addSku)) return;
    setRows((current) => [
      ...current,
      { sku: addSku, past: 0, firm: 0, f1: 0, f2: 0, w: [0, 0, 0, 0] },
    ]);
    setAddSku("");
    setDirty(true);
  }

  function save(status: "Draft" | "Submitted") {
    setError(null);
    if (!customer) return setError("Choose a customer.");
    if (!monthOk) return setError("Enter the firm month.");
    if (!rows.length) return setError("Add at least one SKU.");
    if (status === "Submitted" && !valid)
      return setError(
        "Weekly quantities must add up to the firm month quantity for every SKU before the indent can be submitted.",
      );
    setSaving(status);
    startTransition(async () => {
      const result = await saveIndentAction({
        publicId: detail?.publicId ?? null,
        date,
        customer,
        month,
        remarks,
        rows,
        status,
      });
      if (!result.success) {
        const message =
          result.errors.find((e) => e.field === "root")?.message ??
          result.errors[0]?.message ??
          result.message;
        setError(message);
        toast.error(message);
        setSaving(null);
        return;
      }
      toast.success(
        status === "Submitted" ? `Submitted ${result.data.no}` : `Draft saved as ${result.data.no}`,
      );
      setDirty(false);
      if (status === "Submitted") {
        router.push(ROUTES.CUSTOMER_INDENT);
        return;
      }
      router.replace(entryHref({ id: result.data.publicId, mode: "edit" }));
      router.refresh();
    });
  }

  function goNext(query: Record<string, string>, kind: "new" | "next") {
    if (dirty && !window.confirm("You have unsaved changes. Leave this entry?")) return;
    setLeaving(kind);
    router.push(entryHref(query));
  }

  function goBack() {
    if (dirty && !window.confirm("You have unsaved changes. Leave this entry?")) return;
    setLeaving("back");
    router.push(ROUTES.CUSTOMER_INDENT);
  }

  const qtyInput = (r: IndentRow, key: QtyKey) => (
    <Input
      className="h-9 w-full text-right tabular-nums"
      inputMode="numeric"
      placeholder="0"
      aria-label={`${nameOf(r.sku)} ${key}`}
      value={r[key] ? String(r[key]) : ""}
      onChange={(e) => setQty(r.sku, key, e.target.value)}
    />
  );
  const viewQty = (n: number) => (
    <span className="text-primary font-semibold tabular-nums">{fmt(n)}</span>
  );

  return (
    <div className="space-y-5">
      <PageTitle
        title="Indent Entry"
        description="Rolling monthly demand and the firm month's weekly supply schedule."
        back={{ href: ROUTES.CUSTOMER_INDENT, label: "Manage Indents" }}
        actions={
          <span className="flex items-center gap-2">
            {detail ? (
              <span className="text-sm font-semibold tabular-nums">{detail.no}</span>
            ) : (
              <span className="text-muted-foreground text-sm">Number assigned on save</span>
            )}
            <StatusPill status={detail?.status ?? "Draft"} />
          </span>
        }
      />
      {locked ? (
        <Notice>
          This indent is submitted and locked. To record a revised demand for the same firm month,
          create a new entry.
        </Notice>
      ) : null}
      {error ? <Notice tone="destructive">{error}</Notice> : null}

      <Card className="space-y-4 p-4 sm:p-5">
        <h2 className="text-sm font-semibold">Indent details</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Indent date" required={!readOnly}>
            {readOnly ? (
              <span className="text-primary text-sm font-semibold">{formatDate(date)}</span>
            ) : (
              <DateInput
                value={date}
                aria-label="Indent date"
                onChange={(iso) => touch(setDate, iso)}
              />
            )}
          </Field>
          <Field label="Customer" required={!readOnly}>
            {readOnly ? (
              <span className="text-primary text-sm font-semibold">{customerName || "—"}</span>
            ) : (
              <SelectBox
                value={customer}
                onChange={(e) => changeCustomerOrMonth(e.target.value, month)}
              >
                <option value="">Select customer…</option>
                {customerOptions.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </SelectBox>
            )}
          </Field>
          <Field label="Firm month" required={!readOnly}>
            {readOnly ? (
              <span className="text-primary text-sm font-semibold">
                {monthOk ? monthLabel(month) : "—"}
              </span>
            ) : (
              <Input
                type="month"
                value={month}
                onChange={(e) => changeCustomerOrMonth(customer, e.target.value)}
              />
            )}
          </Field>
        </div>
      </Card>

      <Card className="space-y-3 p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold">A. Monthly customer requirements</h2>
            <p className="text-muted-foreground text-xs">
              Add each finished-goods SKU, then enter the previous, firm and forecast quantities.
              Nothing is copied from an earlier indent.
            </p>
          </div>
          {readOnly ? null : (
            <div className="ml-auto flex max-w-full items-center gap-2">
              <SearchSelect
                fitText
                value={addSku}
                onChange={setAddSku}
                ariaLabel="SKU to add"
                placeholder="Search a finished-goods SKU…"
                options={context.skus
                  .filter((s) => !rows.some((r) => r.sku === s.id))
                  .map((s) => ({ value: s.id, label: s.name }))}
              />
              <Button variant="outline" onClick={addRow} disabled={!addSku}>
                <PlusIcon className="size-4" aria-hidden="true" />
                Add SKU
              </Button>
            </div>
          )}
        </div>
        <MiniTable
          head={[
            { label: "S.No.", className: "w-14" },
            { label: "SKU Code", className: "w-28" },
            { label: "Product / UOM" },
            ...offsets.map((o, i) => ({
              label: `${["Previous", "Firm", "Forecast 1", "Forecast 2"][i]} · ${monthOk ? monthLabel(shiftMonth(month, o)) : "—"}`,
              align: "right" as const,
              className: "w-40",
            })),
            ...(readOnly ? [] : [{ label: "", className: "w-12" }]),
          ]}
          footer={
            <tr>
              <td colSpan={3}>Total</td>
              {QTY_KEYS.map((k) => (
                <td key={k} className="text-right tabular-nums">
                  {fmt(sumOf(rows.map((r) => r[k])))}
                </td>
              ))}
              {readOnly ? null : <td />}
            </tr>
          }
        >
          {rows.length === 0 ? (
            <tr>
              <td colSpan={readOnly ? 7 : 8} className="text-muted-foreground">
                No SKUs yet. {readOnly ? "" : "Choose a SKU above and click Add SKU."}
              </td>
            </tr>
          ) : (
            rows.map((r, i) => (
              <tr key={r.sku}>
                <td className="text-muted-foreground tabular-nums">{i + 1}</td>
                <td className="font-medium">{r.sku}</td>
                <td>
                  {nameOf(r.sku)} / {uomOf(r.sku)}
                </td>
                {QTY_KEYS.map((k) => (
                  <td key={k} className="text-right">
                    {readOnly ? viewQty(r[k]) : qtyInput(r, k)}
                  </td>
                ))}
                {readOnly ? null : (
                  <td>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="text-destructive hover:bg-destructive/10 hover:text-destructive size-8"
                      aria-label={`Remove ${nameOf(r.sku)}`}
                      onClick={() =>
                        touch(
                          setRows,
                          rows.filter((x) => x.sku !== r.sku),
                        )
                      }
                    >
                      <Trash2Icon className="size-4" />
                    </Button>
                  </td>
                )}
              </tr>
            ))
          )}
        </MiniTable>
      </Card>

      <Card className="space-y-3 p-4 sm:p-5">
        <div>
          <h2 className="text-sm font-semibold">B. Firm month · weekly supply schedule</h2>
          <p className="text-muted-foreground text-xs">
            {monthOk ? monthLabel(month) : "Firm month"} · the four weekly quantities must add up to
            the firm quantity.
          </p>
        </div>
        <MiniTable
          head={[
            { label: "S.No.", className: "w-14" },
            { label: "SKU Code", className: "w-28" },
            { label: "Product / UOM" },
            { label: "Firm Qty", align: "right", className: "w-28" },
            { label: "Week 1", align: "right", className: "w-28" },
            { label: "Week 2", align: "right", className: "w-28" },
            { label: "Week 3", align: "right", className: "w-28" },
            { label: "Week 4", align: "right", className: "w-28" },
            { label: "Weekly Total", align: "right", className: "w-28" },
            { label: "Balance", align: "right", className: "w-28" },
          ]}
          footer={
            <tr>
              <td colSpan={3}>Total</td>
              <td className="text-right tabular-nums">{fmt(sumOf(rows.map((r) => r.firm)))}</td>
              {[0, 1, 2, 3].map((i) => (
                <td key={i} className="text-right tabular-nums">
                  {fmt(sumOf(rows.map((r) => r.w[i] ?? 0)))}
                </td>
              ))}
              <td className="text-right tabular-nums">{fmt(sumOf(rows.map((r) => sumOf(r.w))))}</td>
              <td className="text-right tabular-nums">
                {fmt(sumOf(rows.map((r) => r.firm - sumOf(r.w))))}
              </td>
            </tr>
          }
        >
          {rows.length === 0 ? (
            <tr>
              <td colSpan={10} className="text-muted-foreground">
                Add SKUs above to plan the weekly supply.
              </td>
            </tr>
          ) : (
            rows.map((r, i) => {
              const balance = r.firm - sumOf(r.w);
              return (
                <tr key={r.sku}>
                  <td className="text-muted-foreground tabular-nums">{i + 1}</td>
                  <td className="font-medium">{r.sku}</td>
                  <td>
                    {nameOf(r.sku)} / {uomOf(r.sku)}
                  </td>
                  <td className="text-right tabular-nums">{fmt(r.firm)}</td>
                  {[0, 1, 2, 3].map((w) => (
                    <td key={w} className="text-right">
                      {readOnly ? (
                        viewQty(r.w[w] ?? 0)
                      ) : (
                        <Input
                          className="h-9 w-full text-right tabular-nums"
                          inputMode="numeric"
                          placeholder="0"
                          aria-label={`${nameOf(r.sku)} week ${w + 1}`}
                          value={r.w[w] ? String(r.w[w]) : ""}
                          onChange={(e) => setWeek(r.sku, w, e.target.value)}
                        />
                      )}
                    </td>
                  ))}
                  <td className="text-right tabular-nums">{fmt(sumOf(r.w))}</td>
                  <td
                    className={`text-right font-semibold tabular-nums ${balance === 0 ? "text-success" : "text-destructive"}`}
                  >
                    {fmt(balance)}
                  </td>
                </tr>
              );
            })
          )}
        </MiniTable>
        <p
          role="status"
          className={`rounded-lg px-3 py-2 text-sm ${valid ? "bg-success/10 text-success" : "bg-destructive/10 text-destructive"}`}
        >
          {valid
            ? "Weekly quantities match the firm month requirements."
            : rows.length
              ? "Weekly totals must match the firm month quantity for every SKU."
              : "Add at least one SKU."}
        </p>
      </Card>

      <Card className="space-y-4 p-4 sm:p-5">
        <Field label="Remarks">
          {readOnly ? (
            <p className="text-primary text-sm font-semibold whitespace-pre-wrap">
              {remarks || "—"}
            </p>
          ) : (
            <Textarea
              rows={3}
              placeholder="Enter remarks"
              value={remarks}
              onChange={(e) => touch(setRemarks, e.target.value)}
            />
          )}
        </Field>
        <div className="flex flex-wrap justify-end gap-2">
          {readOnly ? (
            <>
              <Button variant="outline" loading={leaving === "back"} onClick={goBack}>
                {leaving === "back" ? "Loading…" : "Back to list"}
              </Button>
              {detail && canEdit ? <Button onClick={() => setEditing(true)}>Edit</Button> : null}
              {detail && locked && canCreate ? (
                <Button asChild>
                  <Link href={entryHref({ customer: detail.customer, month: detail.month })}>
                    New entry for this month
                  </Link>
                </Button>
              ) : null}
            </>
          ) : (
            <>
              <Button
                variant="outline"
                loading={leaving === "new"}
                onClick={() => goNext({}, "new")}
                disabled={pending || !canCreate}
              >
                {leaving === "new" ? "Loading…" : "New Indent"}
              </Button>
              <Button
                variant="outline"
                loading={leaving === "next"}
                onClick={() =>
                  goNext({ customer, month: monthOk ? shiftMonth(month, 1) : start.month }, "next")
                }
                disabled={pending || !canCreate || !customer}
              >
                {leaving === "next" ? "Loading…" : "Next Month"}
              </Button>
              <Button
                variant="outline"
                loading={pending && saving === "Draft"}
                onClick={() => save("Draft")}
                disabled={pending}
              >
                {pending && saving === "Draft" ? "Updating…" : "Save Draft"}
              </Button>
              <Button
                loading={pending && saving === "Submitted"}
                onClick={() => save("Submitted")}
                disabled={pending}
              >
                {pending && saving === "Submitted" ? "Creating…" : "Submit Indent"}
              </Button>
            </>
          )}
        </div>
      </Card>
    </div>
  );
}
