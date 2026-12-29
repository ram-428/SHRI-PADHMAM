"use client";

import {
  ChevronDownIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  InfoIcon,
  SearchIcon,
  XIcon,
} from "lucide-react";
import Link from "next/link";
import {
  Children,
  cloneElement,
  isValidElement,
  useMemo,
  useState,
  type ComponentProps,
  type ReactElement,
  type ReactNode,
} from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@/components/ui/sheet";
import { enterPlaceholder, selectPlaceholder } from "@/lib/form-fields";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";

const NO_PLACEHOLDER_TYPES = new Set([
  "date",
  "datetime-local",
  "time",
  "file",
  "checkbox",
  "radio",
  "hidden",
]);

function hasBlankOption(children: ReactNode): boolean {
  return Children.toArray(children).some((child) => {
    if (!isValidElement(child) || child.type !== "option") {
      return false;
    }
    return (child.props as { value?: string | number }).value === "";
  });
}

function controlKind(type: unknown): "text" | "select" | null {
  if (
    type === "input" ||
    type === "textarea" ||
    type === Input ||
    type === Textarea ||
    type === NumberInput
  ) {
    return "text";
  }
  if (type === "select" || type === SelectBox) {
    return "select";
  }
  return null;
}

/** Puts "Enter the …" / "Select …" on a labelled control that has no placeholder yet. */
function withPlaceholder(node: ReactNode, label: string): ReactNode {
  if (Array.isArray(node)) {
    return node.map((child) => withPlaceholder(child, label));
  }
  if (!isValidElement(node)) {
    return node;
  }

  const kind = controlKind(node.type);
  if (!kind) {
    if (node.type === "div" || node.type === "span") {
      const props = node.props as { children?: ReactNode };
      return cloneElement(
        node as ReactElement<{ children?: ReactNode }>,
        {},
        Children.map(props.children, (child) => withPlaceholder(child, label)),
      );
    }
    return node;
  }

  const props = node.props as { placeholder?: string; type?: string };
  if (props.placeholder || (props.type && NO_PLACEHOLDER_TYPES.has(props.type))) {
    return node;
  }

  return cloneElement(node as ReactElement<{ placeholder?: string }>, {
    placeholder: kind === "select" ? selectPlaceholder(label) : enterPlaceholder(label),
  });
}

/* ------------------------------------------------------------------ fields */

export function Field({
  label,
  required,
  hint,
  error,
  children,
  className,
  icon,
  inline,
}: {
  label: string;
  /** Label sits beside the control instead of above it. */
  inline?: boolean;
  required?: boolean;
  hint?: string;
  error?: string | null;
  children: ReactNode;
  className?: string;
  /** Small icon shown before the label (used by the View popups). */
  icon?: ReactNode;
}) {
  return (
    <div className={cn(inline ? "grid grid-cols-[8.5rem_minmax(0,1fr)] items-start gap-x-2 gap-y-1" : "space-y-1.5", className)}>
      <Label required={required} className={cn("text-xs", inline && "pt-1.5 leading-tight")}>
        {icon}
        {label}
      </Label>
      {inline ? <div className="min-w-0">{withPlaceholder(children, label)}</div> : withPlaceholder(children, label)}
      {error ? (
        <p className={cn("text-destructive text-xs", inline && "col-start-2")}>{error}</p>
      ) : hint ? (
        <p className={cn("text-muted-foreground text-[11px]", inline && "col-start-2")}>{hint}</p>
      ) : null}
    </div>
  );
}

export function SelectBox({
  className,
  children,
  placeholder,
  ...props
}: ComponentProps<"select"> & { placeholder?: string }) {
  return (
    <select
      className={cn(
        "border-input bg-surface text-foreground flex h-10 w-full appearance-none rounded-sm border bg-[length:1rem] bg-[right_0.625rem_center] bg-no-repeat py-1 pr-9 pl-3 text-sm shadow-xs transition-[border-color,box-shadow]",
        "bg-[url('data:image/svg+xml;utf8,<svg%20xmlns=%22http://www.w3.org/2000/svg%22%20viewBox=%220%200%2024%2024%22%20fill=%22none%22%20stroke=%22%236b7280%22%20stroke-width=%222.5%22%20stroke-linecap=%22round%22%20stroke-linejoin=%22round%22><path%20d=%22m6%209%206%206%206-6%22/></svg>')]",
        "[&>option]:bg-surface [&>option]:text-foreground",
        "hover:border-ring/40 focus-visible:border-ring focus-visible:ring-ring/25 focus-visible:ring-2 focus-visible:outline-none",
        "disabled:bg-muted disabled:cursor-not-allowed disabled:opacity-70",
        className,
      )}
      {...props}
    >
      {placeholder && !hasBlankOption(children) ? (
        <option value="" disabled hidden>
          {placeholder}
        </option>
      ) : null}
      {children}
    </select>
  );
}

/** A value that is calculated or inherited from a master — visibly not editable. */
export function ReadValue({
  label,
  value,
  unit,
  align = "left",
  strong,
  className,
  inline,
}: {
  label: string;
  inline?: boolean;
  value: ReactNode;
  unit?: string;
  align?: "left" | "right";
  strong?: boolean;
  className?: string;
}) {
  return (
    <div className={cn(inline ? "grid grid-cols-[8.5rem_minmax(0,1fr)] items-start gap-x-2" : "space-y-1.5", className)}>
      <p className={cn("text-muted-foreground text-xs font-medium", inline && "pt-1.5 leading-tight")}>{label}</p>
      <div
        className={cn(
          "bg-muted/60 border-border flex min-h-10 items-center rounded-lg border border-dashed px-3 py-2 text-sm tabular-nums",
          align === "right" && "justify-end text-right",
          strong && "font-semibold",
        )}
      >
        <span className="truncate">{value}</span>
        {unit ? <span className="text-muted-foreground ml-1 text-xs">{unit}</span> : null}
      </div>
    </div>
  );
}

export function NumberInput({
  value,
  onChange,
  min = 0,
  step = "any",
  disabled,
  className,
  placeholder,
}: {
  value: number;
  onChange: (value: number) => void;
  min?: number;
  step?: string;
  disabled?: boolean;
  className?: string;
  placeholder?: string;
}) {
  return (
    <Input
      type="number"
      min={min}
      step={step}
      value={Number.isNaN(value) ? "" : value}
      disabled={disabled}
      placeholder={placeholder ?? "Enter the value"}
      className={cn("text-right tabular-nums", className)}
      onChange={(e) => onChange(e.target.value === "" ? Number.NaN : Number(e.target.value))}
    />
  );
}

/* ----------------------------------------------------------------- display */

type Tone = "neutral" | "success" | "warning" | "info" | "destructive";

const STATUS_TONE: Record<string, Tone> = {
  Draft: "warning",
  "Pending Approval": "warning",
  Approved: "success",
  Dispatched: "info",
  Delivered: "success",
  Converted: "success",
  "Not Converted": "warning",
  Released: "info",
  "QC Pending": "warning",
  "Partially Received": "warning",
  "Fully Received": "success",
  Closed: "neutral",
  Issued: "info",
  Rejected: "destructive",
  Cancelled: "neutral",
  Finalized: "success",
  Active: "success",
  Inactive: "neutral",
  Completed: "success",
  Prepared: "success",
  "Not Prepared": "neutral",
  "Meets Target": "success",
  "Below Target": "destructive",
  "Not Evaluated": "neutral",
  "Pending Test": "warning",
  "Sufficient Stock": "success",
  "Shortage Identified": "warning",
  "Data Incomplete": "destructive",
  "Not Calculated": "neutral",
  Sufficient: "success",
  Shortage: "warning",
  Validated: "success",
  Warnings: "warning",
  Failed: "destructive",
  Applicable: "success",
  Future: "info",
  Historical: "neutral",
  Upcoming: "info",
  Expired: "neutral",
  Feasible: "success",
  "Not Feasible": "destructive",
  "Pending Evaluation": "warning",
  Connected: "success",
  "Not Configured": "neutral",
};

export function StatusPill({ status }: { status: string }) {
  const tone = STATUS_TONE[status] ?? "neutral";
  return (
    <Badge variant={tone}>
      <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
      {status}
    </Badge>
  );
}

export function StatCard({
  label,
  value,
  hint,
  active,
  onClick,
  tone = "neutral",
}: {
  label: string;
  value: ReactNode;
  hint?: string;
  active?: boolean;
  onClick?: () => void;
  tone?: Tone;
}) {
  const body = (
    <>
      <p className="text-muted-foreground text-xs font-medium">{label}</p>
      <p
        className={cn(
          "mt-0.5 text-2xl font-semibold tracking-tight tabular-nums",
          tone === "warning" && "text-warning",
          tone === "success" && "text-success",
          tone === "destructive" && "text-destructive",
        )}
      >
        {value}
      </p>
      {hint ? <p className="text-muted-foreground mt-0.5 text-[11px]">{hint}</p> : null}
    </>
  );

  const cls = cn(
    "border-border bg-card shadow-card rounded-xl border px-4 py-3 text-left",
    onClick && "hover:border-ring/50 cursor-pointer transition-colors",
    active && "border-primary ring-primary/20 ring-2",
  );

  return onClick ? (
    <button type="button" onClick={onClick} className={cls}>
      {body}
    </button>
  ) : (
    <div className={cls}>{body}</div>
  );
}

export function Notice({
  children,
  tone = "info",
}: {
  children: ReactNode;
  tone?: "info" | "warning" | "destructive";
}) {
  return (
    <div
      role="note"
      className={cn(
        "flex items-start gap-2 rounded-lg border px-3 py-2 text-xs leading-relaxed",
        tone === "info" && "border-info/30 bg-info/8 text-foreground",
        tone === "warning" && "border-warning/40 bg-warning/10 text-foreground",
        tone === "destructive" && "border-destructive/30 bg-destructive/8 text-destructive",
      )}
    >
      <InfoIcon className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
      <div>{children}</div>
    </div>
  );
}

export function Illustrative({ children = "Illustrative" }: { children?: ReactNode }) {
  return (
    <Badge variant="outline" className="border-dashed text-[10px] uppercase">
      {children}
    </Badge>
  );
}

/* --------------------------------------------------------------- structure */

export function Section({
  id,
  title,
  subtitle,
  right,
  children,
  defaultOpen = true,
  collapsible = true,
}: {
  id?: string;
  title: string;
  subtitle?: string;
  right?: ReactNode;
  children: ReactNode;
  defaultOpen?: boolean;
  collapsible?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <Card id={id} className="scroll-mt-20 overflow-hidden">
      <div className="border-border flex items-center justify-between gap-3 border-b px-4 py-3 sm:px-5">
        <button
          type="button"
          className="flex min-w-0 flex-1 items-center gap-2 text-left"
          onClick={() => collapsible && setOpen((o) => !o)}
          aria-expanded={open}
        >
          {collapsible ? (
            <ChevronDownIcon
              className={cn(
                "text-muted-foreground size-4 shrink-0 transition-transform",
                !open && "-rotate-90",
              )}
            />
          ) : null}
          <span className="min-w-0">
            <span className="block truncate text-sm font-semibold">{title}</span>
            {subtitle ? (
              <span className="text-muted-foreground block truncate text-xs">{subtitle}</span>
            ) : null}
          </span>
        </button>
        {right ? <div className="flex shrink-0 items-center gap-2">{right}</div> : null}
      </div>
      {open ? <div className="space-y-4 p-4 sm:p-5">{children}</div> : null}
    </Card>
  );
}

export function Grid({
  cols = 4,
  children,
  className,
}: {
  cols?: 2 | 3 | 4 | 5;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "grid gap-4",
        cols === 2 && "sm:grid-cols-2",
        cols === 3 && "sm:grid-cols-2 lg:grid-cols-3",
        cols === 4 && "sm:grid-cols-2 lg:grid-cols-4",
        cols === 5 && "sm:grid-cols-2 lg:grid-cols-5",
        className,
      )}
    >
      {children}
    </div>
  );
}

export function Tabs<T extends string>({
  tabs,
  value,
  onChange,
}: {
  tabs: readonly T[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <div
      role="tablist"
      className="border-border flex gap-0.5 overflow-x-auto overflow-y-hidden border-b"
    >
      {tabs.map((tab) => (
        <button
          key={tab}
          type="button"
          role="tab"
          aria-selected={tab === value}
          onClick={() => onChange(tab)}
          className={cn(
            "-mb-px shrink-0 border-b-2 px-3.5 py-2 text-sm font-medium whitespace-nowrap transition-colors",
            tab === value
              ? "border-primary text-primary"
              : "text-muted-foreground hover:text-foreground border-transparent",
          )}
        >
          {tab}
        </button>
      ))}
    </div>
  );
}

function BackLink({ href, label }: { href: string; label: string }) {
  const [leaving, setLeaving] = useState(false);
  return (
    <Link
      href={href}
      aria-busy={leaving || undefined}
      onClick={() => setLeaving(true)}
      className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-xs"
    >
      {leaving ? <Spinner className="size-3.5" label="Going back" /> : <ChevronLeftIcon className="size-3.5" />}
      {leaving ? "Loading…" : label}
    </Link>
  );
}

export function PageTitle({
  title,
  description,
  actions,
  back,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
  back?: { href: string; label: string };
}) {
  return (
    <header className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0 space-y-1">
        {back ? <BackLink href={back.href} label={back.label} /> : null}
        <h1 className="truncate text-2xl font-semibold tracking-tight">{title}</h1>
        {description ? (
          <p className="text-muted-foreground max-w-3xl text-sm">{description}</p>
        ) : null}
      </div>
      {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  );
}

export function EmptyRow({ message }: { message: string }) {
  return <p className="text-muted-foreground py-8 text-center text-sm">{message}</p>;
}

export function StickyBar({ children }: { children: ReactNode }) {
  return (
    <div className="border-border bg-card/95 shadow-card sticky bottom-0 z-20 -mx-4 flex flex-wrap items-center justify-end gap-2 border-t px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8">
      {children}
    </div>
  );
}

export function Drawer({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" showCloseButton={false} className="bg-card w-[30rem] max-w-[95vw]">
        <div className="border-border flex items-start justify-between gap-3 border-b px-5 py-4">
          <div className="min-w-0">
            <SheetTitle className="truncate text-base font-semibold">{title}</SheetTitle>
            {description ? (
              <SheetDescription className="text-muted-foreground text-xs">
                {description}
              </SheetDescription>
            ) : null}
          </div>
          <SheetClose asChild>
            <Button variant="ghost" size="icon" aria-label="Close">
              <XIcon />
            </Button>
          </SheetClose>
        </div>
        <div className="flex-1 space-y-4 overflow-y-auto p-5">{children}</div>
        {footer ? (
          <div className="border-border flex flex-wrap justify-end gap-2 border-t px-5 py-3">
            {footer}
          </div>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}

/** Centered popup for short forms (e.g. associating a product). */
export function Modal({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  size = "md",
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
  size?: "sm" | "md" | "lg" | "xl";
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size={size}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description ? <DialogDescription>{description}</DialogDescription> : null}
        </DialogHeader>
        <DialogBody>{children}</DialogBody>
        {footer ? <DialogFooter>{footer}</DialogFooter> : null}
      </DialogContent>
    </Dialog>
  );
}

export function KeyValues({ items }: { items: [string, ReactNode][] }) {
  return (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
      {items.map(([k, v]) => (
        <div key={k} className="min-w-0">
          <dt className="text-muted-foreground text-xs">{k}</dt>
          <dd className="truncate font-medium tabular-nums">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

/* -------------------------------------------------------------- data grid */

export interface Column<T> {
  key: string;
  header: string;
  align?: "left" | "right";
  width?: string;
  sort?: (row: T) => string | number;
  render: (row: T, index: number) => ReactNode;
  hidden?: boolean;
}

export function DataGrid<T>({
  rows,
  columns,
  rowKey,
  pageSize = 10,
  empty = "No records match the current search and filters.",
  resetKey,
  dense,
  onRowClick,
}: {
  rows: readonly T[];
  columns: Column<T>[];
  rowKey: (row: T) => string;
  pageSize?: number;
  empty?: string;
  /** Change this when filters change — pagination returns to page 1. */
  resetKey?: string;
  dense?: boolean;
  onRowClick?: (row: T) => void;
}) {
  const [page, setPage] = useState(1);
  const [lastReset, setLastReset] = useState(resetKey);
  const [size, setSize] = useState(pageSize);
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1 } | null>(null);

  if (lastReset !== resetKey) {
    setLastReset(resetKey);
    setPage(1);
  }

  const sorted = useMemo(() => {
    const col = columns.find((c) => c.key === sort?.key);
    if (!sort || !col?.sort) return rows;
    const get = col.sort;
    return [...rows].sort((a, b) => {
      const x = get(a);
      const y = get(b);
      return (x < y ? -1 : x > y ? 1 : 0) * sort.dir;
    });
  }, [rows, columns, sort]);

  const pages = Math.max(1, Math.ceil(sorted.length / size));
  const current = Math.min(page, pages);
  const slice = sorted.slice((current - 1) * size, current * size);
  // Every grid gets an S.No. column; grids that already define one (key "sn") keep theirs.
  const serial: Column<T> = { key: "sn", header: "S.No.", render: (_row, index) => index + 1 };
  const visible = [...(columns.some((c) => c.key === "sn") ? [] : [serial]), ...columns].filter(
    (c) => !c.hidden,
  );

  return (
    <div className="space-y-3">
      <div className="border-border overflow-x-auto rounded-lg border">
        <table className="w-full min-w-max border-collapse text-sm">
          <thead className="table-head-color text-[11px] font-semibold tracking-wide uppercase">
            <tr>
              {visible.map((c) => (
                <th
                  key={c.key}
                  scope="col"
                  style={c.width ? { minWidth: c.width } : undefined}
                  className={cn(
                    "border-border border-b px-3 py-2.5 font-semibold whitespace-nowrap",
                    c.align === "right" ? "text-right" : "text-left",
                  )}
                >
                  {c.sort ? (
                    <button
                      type="button"
                      className="inline-flex items-center gap-1 hover:opacity-80"
                      onClick={() =>
                        setSort((s) =>
                          s?.key === c.key
                            ? { key: c.key, dir: s.dir === 1 ? -1 : 1 }
                            : { key: c.key, dir: 1 },
                        )
                      }
                    >
                      {c.header}
                      <span aria-hidden="true" className="text-[10px]">
                        {sort?.key === c.key ? (sort.dir === 1 ? "▲" : "▼") : "↕"}
                      </span>
                    </button>
                  ) : (
                    c.header
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {slice.length === 0 ? (
              <tr>
                <td colSpan={visible.length}>
                  <EmptyRow message={empty} />
                </td>
              </tr>
            ) : (
              slice.map((row, i) => (
                <tr
                  key={rowKey(row)}
                  onClick={onRowClick ? () => onRowClick(row) : undefined}
                  className={cn(
                    "border-border hover:bg-muted/30 border-b transition-colors last:border-0",
                    onRowClick && "cursor-pointer",
                  )}
                >
                  {visible.map((c) => (
                    <td
                      key={c.key}
                      className={cn(
                        dense ? "px-3 py-1.5" : "px-3 py-2.5",
                        "align-middle tabular-nums",
                        c.align === "right" ? "text-right" : "text-left",
                      )}
                    >
                      {c.render(row, (current - 1) * size + i)}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      <div className="text-muted-foreground flex flex-wrap items-center justify-between gap-2 text-xs">
        <span>
          {sorted.length === 0
            ? "0 records"
            : `Showing ${(current - 1) * size + 1}–${Math.min(current * size, sorted.length)} of ${sorted.length}`}
        </span>
        <div className="flex items-center gap-2">
          <SelectBox
            aria-label="Rows per page"
            className="h-8 w-auto text-xs"
            value={size}
            onChange={(e) => {
              setSize(Number(e.target.value));
              setPage(1);
            }}
          >
            {[10, 25, 50, 100].map((n) => (
              <option key={n} value={n}>
                {n} / page
              </option>
            ))}
          </SelectBox>
          <Button
            variant="outline"
            size="sm"
            disabled={current <= 1}
            onClick={() => setPage(current - 1)}
            aria-label="Previous page"
          >
            <ChevronLeftIcon />
          </Button>
          <span className="tabular-nums">
            {current} / {pages}
          </span>
          <Button
            variant="outline"
            size="sm"
            disabled={current >= pages}
            onClick={() => setPage(current + 1)}
            aria-label="Next page"
          >
            <ChevronRightIcon />
          </Button>
        </div>
      </div>
    </div>
  );
}

/** Compact table for in-workspace editable/readonly tables (no paging). */
export function MiniTable({
  head,
  children,
  footer,
}: {
  head: { label: string; align?: "right"; className?: string }[];
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <div className="border-border overflow-x-auto rounded-lg border">
      <table className="w-full min-w-max border-collapse text-sm">
        <thead className="table-head-color text-[11px] font-semibold tracking-wide uppercase">
          <tr>
            {head.map((h) => (
              <th
                key={h.label}
                className={cn(
                  "border-border border-b px-3 py-2 text-left font-semibold whitespace-nowrap",
                  h.align === "right" && "text-right",
                  h.className,
                )}
              >
                {h.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="[&_td]:px-3 [&_td]:py-2 [&_td]:align-middle [&_tr]:border-b [&_tr]:last:border-0">
          {children}
        </tbody>
        {footer ? (
          <tfoot className="bg-muted/40 font-semibold [&_td]:px-3 [&_td]:py-2">{footer}</tfoot>
        ) : null}
      </table>
    </div>
  );
}

export function FilterBar({
  children,
  onReset,
  action,
}: {
  children: ReactNode;
  onReset: () => void;
  action?: ReactNode;
}) {
  return (
    <Card className="p-2 sm:p-3">
      <div className="flex flex-wrap items-end gap-2">
        {children}
        <Button variant="outline" size="sm" onClick={onReset}>
          Reset
        </Button>
        {action ? <div className="ml-auto">{action}</div> : null}
      </div>
    </Card>
  );
}

export function SearchBox({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
}) {
  return (
    <div className="relative max-w-xs min-w-48 flex-1">
      <SearchIcon
        className="text-muted-foreground absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2"
        aria-hidden="true"
      />
      <Input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="h-8 rounded-md pl-8 text-xs"
        aria-label={placeholder}
      />
    </div>
  );
}

export function FilterField({
  label,
  children,
  className,
}: {
  label: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "min-w-32 space-y-1 [&_input]:h-8 [&_input]:rounded-md [&_input]:px-2 [&_input]:text-xs [&_select]:h-8 [&_select]:rounded-md [&_select]:pr-8 [&_select]:pl-2 [&_select]:text-xs",
        className,
      )}
    >
      <p className="text-muted-foreground text-[11px] font-medium">{label}</p>
      {withPlaceholder(children, label)}
    </div>
  );
}

const MONTH_NAMES = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

/** Month + year picker. The value is text such as "Nov 2026" (empty when unset). */
export function MonthYearPicker({
  value,
  onChange,
  disabled,
}: {
  value: string;
  onChange: (v: string) => void;
  disabled?: boolean;
}) {
  const [m = "", y = ""] = value.split(" ");
  const monthValue = MONTH_NAMES.includes(m as (typeof MONTH_NAMES)[number]) ? m : "";
  const thisYear = new Date().getFullYear();
  const years = Array.from({ length: 9 }, (_, i) => String(thisYear - 2 + i));
  if (/^\d{4}$/.test(y) && !years.includes(y)) years.push(y);
  years.sort();
  const emit = (nextMonth: string, nextYear: string) =>
    onChange(
      nextMonth || nextYear
        ? `${nextMonth || MONTH_NAMES[new Date().getMonth()]} ${nextYear || thisYear}`
        : "",
    );

  return (
    <div className="grid grid-cols-2 gap-2">
      <SelectBox
        value={monthValue}
        disabled={disabled}
        aria-label="Month"
        onChange={(e) => emit(e.target.value, y)}
      >
        <option value="">Month</option>
        {MONTH_NAMES.map((name) => (
          <option key={name} value={name}>
            {name}
          </option>
        ))}
      </SelectBox>
      <SelectBox
        value={/^\d{4}$/.test(y) ? y : ""}
        disabled={disabled}
        aria-label="Year"
        onChange={(e) => emit(monthValue, e.target.value)}
      >
        <option value="">Year</option>
        {years.map((year) => (
          <option key={year} value={year}>
            {year}
          </option>
        ))}
      </SelectBox>
    </div>
  );
}

export const currentMonthLabel = () =>
  `${MONTH_NAMES[new Date().getMonth()]} ${new Date().getFullYear()}`;
