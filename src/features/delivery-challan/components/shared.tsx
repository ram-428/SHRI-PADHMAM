"use client";

import { PlusIcon, Trash2Icon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition, type ReactNode } from "react";
import { toast } from "sonner";

import { MiniTable, Notice, PageTitle, StatusPill } from "@/components/mfg/kit";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { cleanNumber } from "@/features/purchase-orders/definitions";
import { cn } from "@/lib/utils";
import type { ActionResult } from "@/types/api";

import { SECTION_TITLES, recordHref, sectionHref, type Section } from "../definitions";

type Saved = ActionResult<{ publicId: string; no: string }>;

/** Runs a server action, shows what went wrong, and goes to the saved record. */
export function useSave(section: Section) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function run(action: () => Promise<Saved>, after?: () => void, target: Section = section) {
    setError(null);
    start(async () => {
      const result = await action();
      if (!result.success) {
        const message = result.errors?.[0]?.message ?? result.message;
        setError(message);
        toast.error(message);
        return;
      }
      toast.success(result.message);
      after?.();
      router.push(recordHref(target, result.data.publicId));
      router.refresh();
    });
  }
  return { run, pending, error, setError };
}

/** The compact cards of the Goods Receipt form: small controls, tight rows. */
export const COMPACT_CONTROLS =
  "[&_input]:h-8 [&_select]:h-8 [&_[role=combobox]]:h-8 [&_input]:text-xs [&_select]:text-xs [&_[role=combobox]]:text-xs [&_textarea]:h-8 [&_textarea]:min-h-8 [&_textarea]:resize-none [&_textarea]:py-1.5 [&_textarea]:text-xs";
const COMPACT = `space-y-2.5 p-3 [&_tbody_td]:py-1 [&_th]:py-1.5 ${COMPACT_CONTROLS}`;

/** True once anything on the form differs from what it opened with. */
export function useDirty(values: unknown) {
  const now = JSON.stringify(values);
  const [first] = useState(now);
  return now !== first;
}

/**
 * The page frame of every challan form, matching the Purchase Order and Goods Receipt forms:
 * title with the document number, errors on top, and the actions at the bottom right with what is
 * still missing.
 */
export function FormShell({
  section,
  title,
  number,
  status,
  publicId,
  dirty,
  problem,
  error,
  pending,
  actions,
  children,
}: {
  section: Section;
  title: string;
  /** Null until the document is saved. */
  number: string | null;
  status?: string;
  /** The record being edited, which Cancel goes back to. */
  publicId?: string | null;
  dirty: boolean;
  /** What must be completed before saving, or null. */
  problem: string | null;
  error: string | null;
  pending: boolean;
  actions: { label: string; onClick: () => void; primary?: boolean }[];
  children: ReactNode;
}) {
  const router = useRouter();
  function cancel() {
    if (dirty && !window.confirm("Discard unsaved changes?")) return;
    router.push(publicId ? recordHref(section, publicId) : sectionHref(section));
  }
  return (
    <div className="space-y-3">
      <PageTitle
        title={title}
        back={{ href: sectionHref(section), label: SECTION_TITLES[section] }}
        actions={
          <span className="flex items-center gap-2">
            {number ? (
              <span className="text-sm font-semibold tabular-nums">{number}</span>
            ) : (
              <span className="text-muted-foreground text-sm">Number assigned on save</span>
            )}
            {status ? <StatusPill status={status} /> : null}
          </span>
        }
      />
      {error ? <Notice tone="destructive">{error}</Notice> : null}
      {children}
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="outline" onClick={cancel} disabled={pending}>
          Cancel
        </Button>
        {problem ? (
          <p role="status" className="text-destructive mr-auto self-center text-xs">
            {problem}
          </p>
        ) : null}
        {actions.map((a) => (
          <Button
            key={a.label}
            variant={a.primary ? "primary" : "outline"}
            disabled={pending || Boolean(problem)}
            onClick={a.onClick}
          >
            {pending && a.primary ? "Saving…" : a.label}
          </Button>
        ))}
      </div>
    </div>
  );
}

export function FormCard({ title, right, children }: { title: string; right?: ReactNode; children: ReactNode }) {
  return (
    <Card className={COMPACT}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold">{title}</h2>
        {right}
      </div>
      {children}
    </Card>
  );
}

/** Four columns of label-beside-control fields. Use with `<Field inline>`. */
export function FieldGrid({ children }: { children: ReactNode }) {
  return (
    <div className="grid gap-x-4 gap-y-2.5 sm:grid-cols-2 lg:grid-cols-4 [&>div]:grid-cols-[6.5rem_minmax(0,1fr)]">
      {children}
    </div>
  );
}

/** The editable item table of a form, one row per line. */
export function LineTable({
  headers,
  rows,
  empty,
  onRemove,
  footer,
}: {
  headers: string[];
  rows: { key: string | number; cells: ReactNode[] }[];
  empty: string;
  onRemove?: (index: number) => void;
  /** A `<tr>` of totals. */
  footer?: ReactNode;
}) {
  return (
    <MiniTable
      head={["S.No.", ...headers, ...(onRemove ? ["Action"] : [])].map((label) => ({ label }))}
      footer={footer}
    >
      {rows.map((row, i) => (
        <tr key={row.key}>
          <td className="tabular-nums">{i + 1}</td>
          {row.cells.map((cell, j) => (
            <td key={j} className="tabular-nums">
              {cell}
            </td>
          ))}
          {onRemove ? (
            <td>
              <Button
                variant="ghost"
                size="icon"
                className="text-destructive hover:bg-destructive/10 hover:text-destructive size-8"
                aria-label={`Remove line ${i + 1}`}
                title="Remove"
                onClick={() => onRemove(i)}
              >
                <Trash2Icon className="size-4" />
              </Button>
            </td>
          ) : null}
        </tr>
      ))}
      {!rows.length ? (
        <tr>
          <td colSpan={headers.length + 2} className="text-muted-foreground">
            {empty}
          </td>
        </tr>
      ) : null}
    </MiniTable>
  );
}

/** The first incomplete line, worded for the user; null when every line is complete. */
export function firstProblem<T>(rows: readonly T[], check: (row: T) => string | null): string | null {
  for (const [i, row] of rows.entries()) {
    const problem = check(row);
    if (problem) return `Item ${i + 1}: ${problem}`;
  }
  return null;
}

/** Why another line cannot be added yet, as the other forms say it. */
export function LineHint({ rows, problem }: { rows: number; problem: string | null }) {
  return rows && problem ? (
    <p className="text-muted-foreground text-xs">Complete the item above to add another. {problem}</p>
  ) : null;
}

/** A number box that only takes digits, with as many decimals as given. */
export function NumberBox({
  value,
  onChange,
  decimals = 3,
  label,
  className,
}: {
  value: string;
  onChange: (value: string) => void;
  decimals?: number;
  label: string;
  className?: string;
}) {
  return (
    <Input
      className={cn("text-right tabular-nums", className)}
      // A text box, because a number box still lets "e", "+" and "-" be typed.
      inputMode={decimals === 0 ? "numeric" : "decimal"}
      maxLength={12}
      placeholder="0"
      aria-label={label}
      value={value}
      onChange={(e) => onChange(cleanNumber(e.target.value, decimals))}
    />
  );
}

export function AddButton({ label, onClick, disabled }: { label: string; onClick: () => void; disabled?: boolean }) {
  return (
    <Button variant="outline" size="sm" onClick={onClick} disabled={disabled}>
      <PlusIcon className="size-4" aria-hidden="true" />
      {label}
    </Button>
  );
}

/** Rows of a form keep their identity while others are added or removed. */
export function useRows<T extends object>(initial: T[]) {
  const [rows, setRows] = useState(() => initial.map((r, key) => ({ ...r, key })));
  return {
    rows,
    add: (row: T) => setRows((all) => [...all, { ...row, key: Math.max(-1, ...all.map((r) => r.key)) + 1 }]),
    change: (key: number, patch: Partial<T>) =>
      setRows((all) => all.map((r) => (r.key === key ? { ...r, ...patch } : r))),
    remove: (index: number) => setRows((all) => all.filter((_, i) => i !== index)),
    replace: (next: T[]) => setRows(next.map((r, key) => ({ ...r, key }))),
  };
}

export const toNumber = (v: string) => (v.trim() === "" ? Number.NaN : Number(v));
/** Server actions take real numbers only: a blank box goes as -1 and is refused with a message. */
export const num = (v: string) => (Number.isFinite(toNumber(v)) ? toNumber(v) : -1);
