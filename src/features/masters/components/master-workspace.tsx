"use client";

import {
  AlignLeftIcon,
  Building2Icon,
  CalendarIcon,
  CircleCheckIcon,
  CogIcon,
  EyeIcon,
  GitBranchIcon,
  LayersIcon,
  PackageIcon,
  PencilIcon,
  Trash2Icon,
  WarehouseIcon,
  WrenchIcon,
  HashIcon,
  IndianRupeeIcon,
  LandmarkIcon,
  Link2Icon,
  ListChecksIcon,
  MailIcon,
  MapPinIcon,
  PhoneIcon,
  PlusIcon,
  ReceiptTextIcon,
  TagIcon,
  UserRoundIcon,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Children,
  Fragment,
  cloneElement,
  isValidElement,
  useState,
  useTransition,
  type ReactElement,
  type ReactNode,
} from "react";
import { toast } from "sonner";

import {
  DataGrid,
  Field,
  Modal,
  Notice,
  PageTitle,
  SearchBox,
  SelectBox,
  StatusPill,
  Tabs,
  type Column,
} from "@/components/mfg/kit";
import { ActionIcons } from "@/components/tables/action-icons";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { Card } from "@/components/ui/card";
import { DateInput } from "@/components/ui/date-input";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { formatDate } from "@/utils/format";

import { deleteMasterAction, saveMasterAction } from "../actions";
import {
  INDIAN_STATES,
  MASTER_DEFS,
  decimalPlaces,
  uomDecimals,
  isBomParent,
  isFinishedGoods,
  type BomLine,
  type ComponentRow,
  type DependencyRow,
  type MasterField,
  type MasterLookups,
  type MasterRecord,
  masterHref,
  type MasterSlug,
  type ScheduleRow,
  type SpecRow,
  type WarehouseRow,
  type SupplierLine,
} from "../definitions";
import { SearchSelect, type SearchOption } from "./search-select";

const MONTHS = Array.from({ length: 12 }, (_, i) => ({
  value: String(i + 1),
  label: new Date(2026, i, 1).toLocaleString("en-US", { month: "long" }),
}));
const text = (v: unknown) => String(v ?? "");

/** Heading above the first field of each address block. */
const ADDRESS_HEADINGS: Readonly<Record<string, string>> = {
  "suppliers:corpAddress1": "Corporate Address",
  "suppliers:factoryAddress1": "Factory Address",
  "suppliers:termQuality": "Terms and Conditions",
  "customers:address1": "Address",
  "contractors:address1": "Address Details",
};

/** Address blocks of each master, shown as ONE line in View. `prefix` is the field-name prefix. */
function addressGroups(
  slug: string,
  fields: readonly MasterField[],
): { title: string; keys: string[] }[] {
  const has = new Set(fields.map((f) => f.key));
  const block = (title: string, prefix: string) => {
    const cap = (k: string) => (prefix ? k.charAt(0).toUpperCase() + k.slice(1) : k);
    const keys = ["address1", "address2", "city", "district", "state", "pincode", "country"].map(
      (k) => `${prefix}${cap(k)}`,
    );
    return { title, keys: keys.filter((k) => has.has(k)) };
  };
  if (slug === "suppliers")
    return [block("Corporate Address", "corp"), block("Factory Address", "factory")];
  if (has.has("address1"))
    return [block(slug === "companies" ? "Registered Address" : "Address", "")];
  return [];
}

/** One-line address: "Line 1, Line 2, City, District, State - PIN, Country". */
function addressLine(values: Record<string, string>, keys: string[]): string {
  const pick = (suffix: string) =>
    (values[keys.find((k) => k.toLowerCase().endsWith(suffix)) ?? ""] ?? "").trim();
  const place = [pick("address1"), pick("address2"), pick("city"), pick("district"), pick("state")]
    .filter(Boolean)
    .join(", ");
  const pin = pick("pincode");
  const withPin = pin ? (place ? `${place} - ${pin}` : pin) : place;
  return [withPin, pick("country") || (keys.length ? "India" : "")].filter(Boolean).join(", ");
}

const FIELD_ICON_BY_KEY: [RegExp, LucideIcon][] = [
  [/gst/i, ReceiptTextIcon],
  [/mail/i, MailIcon],
  [/phone|mobile/i, PhoneIcon],
  [/^(contact|primaryName|secondaryName)$/i, UserRoundIcon],
  [/mrp|price|amount|credit|advance/i, IndianRupeeIcon],
  [/bank|ifsc|account/i, LandmarkIcon],
];

/** Icon shown before a field name in the View popups. */
function fieldIcon(slug: string, field: MasterField): LucideIcon {
  const byKey = FIELD_ICON_BY_KEY.find(([re]) => re.test(field.key));
  if (byKey) return byKey[1];
  const t = field.type;
  if (t === "email") return MailIcon;
  if (t === "phone" || t === "mobile10") return PhoneIcon;
  if (t === "date" || t === "months") return CalendarIcon;
  if (t === "number") return HashIcon;
  if (t === "textarea") return AlignLeftIcon;
  if (t === "pincode" || t === "indianStates" || t === "india") return MapPinIcon;
  if (t.startsWith("choice:")) return ListChecksIcon;
  if (t.startsWith("ref:") || t.startsWith("cat:")) return Link2Icon;
  if (field.key === "name" && ["customers", "suppliers", "branches", "companies", "contractors"].includes(slug))
    return Building2Icon;
  return TagIcon;
}

const iconNode = (Icon: LucideIcon) => <Icon className="size-3.5 shrink-0" aria-hidden="true" />;

/** Masters whose popup holds wide child tables keep the large popup; the rest use a compact one. */
const WIDE_POPUP: ReadonlySet<string> = new Set([
  "supplier-maps",
  "boms",
  "item-characteristics",
  "machines",
  "items",
  "customers",
  "contractors",
]);

/** View mode: no boxes — just the field name in the accent colour above its value. */
const VIEW_PLAIN = "[&_label]:text-primary [&_label]:font-semibold";

/** Plain value shown instead of a disabled input when a record is viewed. */
function ViewText({ children }: { children?: ReactNode }) {
  const empty = children === undefined || children === null || children === "";
  return (
    <span className="text-foreground text-[13px] font-medium break-words whitespace-pre-wrap">
      {empty ? "—" : children}
    </span>
  );
}

/** Keeps at most `dp` digits after the decimal point (0 = whole numbers only). */
function limitDecimals(value: string, dp: number): string {
  const [whole = "", fraction] = value.split(".");
  if (fraction === undefined) return value;
  return dp === 0 ? whole : `${whole}.${fraction.slice(0, dp)}`;
}
const decimalsHint = (dp: number) =>
  dp === 0 ? "whole numbers only" : `up to ${dp} decimal place${dp === 1 ? "" : "s"}`;

/** Empty values are not checked. A message appears only once a quantity has been entered. */
function quantityIssue(
  qty: string,
  uom: string | undefined,
  uoms: Parameters<typeof uomDecimals>[0],
): string | null {
  const value = qty.trim();
  if (!value) return null;
  if (!(Number(value) > 0)) return "Enter a quantity greater than zero.";
  const dp = uomDecimals(uoms, uom);
  if (decimalPlaces(value) > dp) return `${uom || "This UOM"} allows ${decimalsHint(dp)}.`;
  return null;
}
const EQUIP_TABS = [
  "Equipment Details",
  "Maintenance Schedules",
  "Components",
  "Section Dependencies",
] as const;
type EquipTab = (typeof EQUIP_TABS)[number];

interface MasterWorkspaceProps {
  slug: Exclude<MasterSlug, "number-settings">;
  records: MasterRecord[];
  lookups: MasterLookups;
  canCreate: boolean;
  canEdit: boolean;
  canDelete: boolean;
  /** Item Master only: characteristics mapped to each item (from Item Characteristics Mapping), by item code. */
  itemCharacteristics?: Readonly<Record<string, { mappingId: string; specifications: SpecRow[] }>>;
}

interface Draft {
  id: string | null;
  /** "view" opens the record read-only (with an Edit button); "edit" opens it for changes. */
  mode: "view" | "edit";
  values: Record<string, string>;
  active: boolean;
  lines: (SupplierLine | BomLine)[];
  specs: SpecRow[];
  schedules: ScheduleRow[];
  components: ComponentRow[];
  deps: DependencyRow[];
  warehouses: WarehouseRow[];
  /** Warehouse being typed (not yet added to the table) and the row being edited, if any. */
  whEntry: WarehouseRow;
  whEditing: number | null;
}

function daysUntil(date: string): number | null {
  if (!date) return null;
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  return Math.round((new Date(`${date}T00:00:00`).getTime() - now.getTime()) / 86_400_000);
}

export function MasterWorkspace({
  slug,
  records,
  lookups,
  canCreate,
  canEdit,
  canDelete,
  itemCharacteristics,
}: MasterWorkspaceProps) {
  const def = MASTER_DEFS[slug];
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "inactive">("all");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [isDeleting, startDeleteTransition] = useTransition();
  const [deleting, setDeleting] = useState<MasterRecord | null>(null);
  // The list shown on screen. A save or delete updates it at once, while the server re-reads the page in the
  // background; when the fresh server data arrives it replaces this copy.
  const [rows, setRows] = useState(records);
  const [serverRows, setServerRows] = useState(records);
  if (records !== serverRows) {
    setServerRows(records);
    setRows(records);
  }

  const itemName = (id: unknown) => {
    const item = lookups.items.find((i) => i.id === id);
    return item ? `${item.id} · ${item.name}` : text(id) || "—";
  };
  const cellText = (key: string, value: unknown): string => {
    if (key === "supplier")
      return lookups.suppliers.find((s) => s.id === value)?.name ?? text(value);
    if (key === "parent" || key === "item") return itemName(value);
    if (key === "branch") return lookups.branches.find((b) => b.id === value)?.name ?? text(value);
    if (def.fields.find((f) => f.key === key)?.type === "date") return formatDate(text(value));
    return text(value) || "—";
  };

  // ---------------------------------------------------------------- list
  const visible = rows.filter(
    (r) =>
      (!query || JSON.stringify(r).toLowerCase().includes(query.toLowerCase())) &&
      (statusFilter === "all" || (statusFilter === "active") === (r.active !== false)),
  );
  const hasLines = slug === "supplier-maps" || slug === "boms";
  const columns: Column<MasterRecord>[] = [
    ...def.cols.map((key): Column<MasterRecord> => ({
      key,
      header:
        key === "id"
          ? slug === "branches"
            ? "Branch Code"
            : slug === "contractors"
              ? "Contractor Code"
              : "Code"
          : key === "branch"
            ? "Branch"
            : key === "type" && slug === "item-characteristics"
              ? "Item Category"
              : key === "itemCode"
                ? "Item Code"
                : key === "itemName"
                  ? "Item Name"
                  : slug === "contractors" && key === "contactPerson"
                    ? "Contact Person"
                    : (def.fields.find((f) => f.key === key)?.label ?? key),
      sort: (r) => text(r[key]),
      render: (r) => {
        if (key === "contractEnd") {
          const days = daysUntil(text(r.contractEnd));
          return (
            <span
              className={cn(
                days !== null &&
                  days <= 30 &&
                  (days < 0 ? "text-destructive font-semibold" : "text-warning font-semibold"),
              )}
            >
              {cellText(key, r[key])}
            </span>
          );
        }
        return (
          <span
            className={key === "id" || key === "itemCode" ? "font-medium tabular-nums" : undefined}
          >
            {cellText(key, r[key])}
          </span>
        );
      },
    })),
    ...(hasLines
      ? [
          {
            key: "lines",
            header: slug === "boms" ? "Components" : "Mapped Items",
            align: "right" as const,
            render: (r: MasterRecord) => (
              <span className="tabular-nums">{Array.isArray(r.lines) ? r.lines.length : 0}</span>
            ),
          },
        ]
      : []),
    ...(slug === "customers"
      ? [
          {
            key: "warehouses",
            header: "Warehouses",
            align: "right" as const,
            render: (r: MasterRecord) => (
              <span className="tabular-nums">
                {Array.isArray(r.warehouses) ? r.warehouses.length : 0}
              </span>
            ),
          },
        ]
      : []),
    ...(slug === "item-characteristics"
      ? [
          {
            key: "specs",
            header: "Characteristics",
            align: "right" as const,
            render: (r: MasterRecord) => (
              <span className="tabular-nums">
                {Array.isArray(r.specifications) ? r.specifications.length : 0}
              </span>
            ),
          },
        ]
      : []),
    {
      key: "status",
      header: "Status",
      render: (r) => <StatusPill status={r.active === false ? "Inactive" : "Active"} />,
    },
    {
      key: "action",
      header: slug === "contractors" ? "Actions" : "Action",
      render: (r) => (
        <ActionIcons
          className="justify-start"
          label={`${def.title} ${r.id}`}
          onView={() => open(r, "view")}
          onEdit={canEdit ? () => open(r, "edit") : undefined}
          onDelete={canDelete && slug !== "companies" ? () => setDeleting(r) : undefined}
        />
      ),
    },
  ];

  // ---------------------------------------------------------------- form state
  function open(record: MasterRecord | null, mode: "view" | "edit" = "edit") {
    const values: Record<string, string> = {};
    for (const field of def.fields)
      values[field.key] = text(
        record?.[field.key] ??
          field.default ??
          (field.type === "india"
            ? "India"
            : field.key === "accountType"
              ? "Current"
              : field.key === "paymentType"
                ? "Credit / Delayed Payment"
                : field.type.startsWith("choice:")
                  ? field.type.slice(7).split("|")[0]
                  : ""),
      );
    if (slug === "branches") values.company = lookups.company?.name ?? "";
    setError(null);
    setDraft({
      id: record?.id ?? null,
      mode: record ? mode : "edit",
      values,
      active: record ? record.active !== false : true,
      lines: structuredClone((record?.lines as (SupplierLine | BomLine)[] | undefined) ?? []),
      specs: structuredClone((record?.specifications as SpecRow[] | undefined) ?? []),
      schedules: structuredClone((record?.maintenanceSchedules as ScheduleRow[] | undefined) ?? []),
      components: structuredClone((record?.components as ComponentRow[] | undefined) ?? []),
      deps: structuredClone((record?.sectionDependencies as DependencyRow[] | undefined) ?? []),
      warehouses: structuredClone((record?.warehouses as WarehouseRow[] | undefined) ?? []),
      whEntry: EMPTY_WAREHOUSE,
      whEditing: null,
    });
  }

  const readOnly = draft ? draft.mode === "view" || (draft.id ? !canEdit : !canCreate) : true;
  const setValue = (key: string, value: string) =>
    setDraft((d) => {
      if (!d) return d;
      const values = { ...d.values, [key]: value };
      if (slug === "companies" && key === "yearType") {
        if (value === "Calendar Year") Object.assign(values, { startMonth: "1", startDay: "1" });
        if (value === "Financial Year") Object.assign(values, { startMonth: "4", startDay: "1" });
      }
      if (slug === "boms" && key === "type") values.parent = "";
      // A product family mapped to another item category no longer fits: clear it.
      if (
        slug === "items" &&
        key === "type" &&
        !lookups.productCategories.some((c) => c.name === values.family && c.itemCategory === value)
      )
        values.family = "";
      return { ...d, values };
    });
  const patch = (next: Partial<Draft>) => setDraft((d) => (d ? { ...d, ...next } : d));

  function save() {
    if (!draft) return;
    setError(null);
    // A warehouse that was typed but not yet added with "Add Warehouse" is added now, so it is never lost.
    let warehouses = draft.warehouses;
    if (slug === "customers" && Object.values(draft.whEntry).some((x) => x.trim())) {
      const w = trimWarehouse(draft.whEntry);
      const problem = warehouseProblem(w, draft.warehouses, draft.whEditing);
      if (problem) {
        setError(problem);
        toast.error(problem);
        return;
      }
      warehouses =
        draft.whEditing === null
          ? [...draft.warehouses, w]
          : draft.warehouses.map((r, i) => (i === draft.whEditing ? w : r));
    }
    startTransition(async () => {
      const result = await saveMasterAction({
        slug,
        id: draft.id,
        active: draft.active,
        values: draft.values,
        lines: hasLines ? (draft.lines as unknown as Record<string, unknown>[]) : undefined,
        specifications:
          slug === "item-characteristics"
            ? (draft.specs as unknown as Record<string, unknown>[])
            : undefined,
        maintenanceSchedules:
          slug === "machines"
            ? (draft.schedules as unknown as Record<string, unknown>[])
            : undefined,
        components:
          slug === "machines"
            ? (draft.components as unknown as Record<string, unknown>[])
            : undefined,
        sectionDependencies:
          slug === "machines" ? (draft.deps as unknown as Record<string, unknown>[]) : undefined,
        warehouses:
          slug === "customers" ? (warehouses as unknown as Record<string, unknown>[]) : undefined,
      });
      if (!result.success) {
        const message =
          result.errors.find((e) => e.field === "root")?.message ??
          result.errors[0]?.message ??
          result.message;
        setError(message);
        toast.error(message);
        return;
      }
      toast.success(`Saved ${def.title} ${result.data.id} successfully`);
      // Show the saved record in the list straight away (newest first), then let the server confirm it.
      const savedId = result.data.id;
      const saved: MasterRecord = {
        ...rows.find((r) => r.id === savedId),
        ...draft.values,
        id: savedId,
        active: draft.active,
        ...(hasLines ? { lines: draft.lines } : {}),
        ...(slug === "item-characteristics" ? { specifications: draft.specs } : {}),
        ...(slug === "machines"
          ? {
              maintenanceSchedules: draft.schedules,
              components: draft.components,
              sectionDependencies: draft.deps,
            }
          : {}),
        ...(slug === "customers" ? { warehouses } : {}),
      } as MasterRecord;
      setRows((current) =>
        current.some((r) => r.id === savedId)
          ? current.map((r) => (r.id === savedId ? saved : r))
          : [saved, ...current],
      );
      setDraft(null);
      router.refresh();
    });
  }

  function confirmDelete() {
    if (!deleting) return;
    const target = deleting;
    startDeleteTransition(async () => {
      const result = await deleteMasterAction({ slug, id: target.id });
      if (!result.success) {
        toast.error(result.errors.find((e) => e.field === "root")?.message ?? result.message);
        return;
      }
      toast.success(`Deleted ${def.title} ${target.id}`);
      setRows((current) => current.filter((r) => r.id !== target.id));
      setDeleting(null);
      router.refresh();
    });
  }

  // ---------------------------------------------------------------- list screen
  const singleCompany = slug === "companies" && rows.length > 0;
  const listView = (
    <div className="space-y-5">
      <PageTitle
        title={def.title}
        description={
          slug === "contractors"
            ? "Maintain contractors for job work and outsourced processing."
            : "Read-only master list · Open a record to view or edit"
        }
        actions={
          canCreate && !singleCompany ? (
            <Button onClick={() => open(null)}>
              <PlusIcon className="size-4" aria-hidden="true" />
              {slug === "contractors" ? "Create New Contractor" : "Add New"}
            </Button>
          ) : undefined
        }
      />
      <Card className="space-y-3 p-3 sm:p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <SearchBox
              value={query}
              onChange={setQuery}
              placeholder={slug === "contractors" ? "Search by contractor name, code or GST…" : "Search list…"}
            />
            {slug === "contractors" ? (
              <SelectBox
                aria-label="Status filter"
                className="w-40"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
              >
                <option value="all">All Status</option>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </SelectBox>
            ) : null}
          </div>
          <span className="text-muted-foreground text-xs">{visible.length} records</span>
        </div>
        <DataGrid
          rows={visible}
          columns={columns}
          rowKey={(r) => r.id}
          resetKey={`${query}|${statusFilter}|${visible[0]?.id ?? ""}`}
          onRowClick={(r) => open(r, "view")}
          empty="No records found."
        />
      </Card>
      {deleting ? (
        <Modal
          open
          onOpenChange={(isOpen) => {
            if (!isOpen && !isDeleting) setDeleting(null);
          }}
          size="sm"
          title={`Delete ${def.title} ${deleting.id}?`}
          description="The record will be hidden from the list and all dropdowns."
          footer={
            <>
              <Button variant="outline" onClick={() => setDeleting(null)} disabled={isDeleting}>
                Cancel
              </Button>
              <Button variant="destructive" onClick={confirmDelete} loading={isDeleting}>
                {isDeleting ? "Deleting…" : "Delete"}
              </Button>
            </>
          }
        >
          <p className="text-sm">
            <strong>
              {text(deleting.name) ||
                cellText(
                  slug === "boms" ? "parent" : "item",
                  deleting.parent ?? deleting.item ?? deleting.supplier,
                )}
            </strong>{" "}
            will be hidden from the list and all dropdowns. If other records still use it, the delete is refused — set it to Inactive instead.
          </p>
        </Modal>
      ) : null}
    </div>
  );
  if (!draft) {
    return (
      <>
        {isDeleting ? (
          <div className="bg-background/60 fixed inset-0 z-[70] flex items-center justify-center">
            <div className="bg-card flex items-center gap-3 rounded-xl border px-5 py-4 shadow-lg">
              <Spinner className="size-5" label="Deleting" />
              <p className="text-sm font-medium">Deleting…</p>
            </div>
          </div>
        ) : null}
        {listView}
      </>
    );
  }

  // ---------------------------------------------------------------- create / edit popup
  const v = draft.values;
  /** Viewing a record: show plain text instead of disabled inputs. */
  const viewing = draft.mode === "view";
  /** Classes for one field in View mode (plain text with a coloured field name). */
  const viewBox = viewing ? VIEW_PLAIN : undefined;
  const groups = addressGroups(slug, def.fields);
  // Status is its own tile; on the Customer Master it sits right after the contract dates.
  const statusField = (
    <div className={cn(viewBox)}>
      <Field label="Status" icon={viewing ? iconNode(CircleCheckIcon) : undefined}>
        {viewing ? (
          <ViewText>{draft.active ? "Active" : "Inactive"}</ViewText>
        ) : (
          <SelectBox
            value={draft.active ? "true" : "false"}
            disabled={readOnly || slug === "companies"}
            onChange={(e) => patch({ active: e.target.value === "true" })}
          >
            <option value="true">Active</option>
            <option value="false">Inactive</option>
          </SelectBox>
        )}
      </Field>
    </div>
  );

  const isFg = isFinishedGoods(v.type);
  // Product Category appears only when the item's category has product families mapped to it.
  const hasFamilies = lookups.productCategories.some((c) => c.itemCategory === v.type && c.active);
  /** Item categories whose items may have QC characteristics (Item Category Master setting). */
  const qcCategory = (name: string) =>
    lookups.itemCategories.find((c) => c.name === name)?.qcCharacteristics !== false;
  const hidden = (key: string) =>
    (slug === "items" && key === "family" && !hasFamilies) ||
    (slug === "items" && (key === "mrp" || key === "unitsPerCase") && !isFg) ||
    (slug === "suppliers" &&
      key === "creditDays" &&
      v.paymentType !== "Credit / Delayed Payment") ||
    (slug === "suppliers" && key === "advancePercent" && v.paymentType !== "Advance Payment");
  const active = <T extends { active: boolean }>(rows: T[], keep: string, key: (r: T) => string) =>
    rows.filter((r) => r.active || key(r) === keep);

  /** Text shown for a field when the record is only being viewed. */
  function viewValue(field: MasterField): string {
    const raw = v[field.key] ?? "";
    const t = field.type;
    if (t === "singlecompany") return lookups.company?.name ?? "";
    if (t === "india") return "India";
    if (t === "date") return raw ? formatDate(raw) : "—";
    if (t === "months") return MONTHS.find((m) => m.value === raw)?.label ?? raw;
    if (t === "ref:suppliers") return lookups.suppliers.find((x) => x.id === raw)?.name ?? raw;
    if (t === "symbols") {
      const u = lookups.uoms.find((x) => x.symbol === raw);
      return u ? `${u.name} (${u.symbol})` : raw;
    }
    if (t === "bomparent" || t === "specitem")
      return lookups.items.find((x) => x.id === raw)?.name ?? raw;
    if (slug === "boms" && field.key === "qty" && raw) return `${raw} ${bomUnit ?? ""}`.trim();
    return raw;
  }

  function control(field: MasterField): ReactNode {
    if (viewing) return <ViewText>{viewValue(field)}</ViewText>;
    const value = v[field.key] ?? "";
    const set = (next: string) => setValue(field.key, next);
    const t = field.type;
    if (t === "singlecompany")
      return <Input value={lookups.company?.name ?? "No company configured"} readOnly disabled />;
    if (t === "india") return <Input value="India" readOnly disabled />;
    // A list of suggestions, but anything else can be typed.
    if (t.startsWith("combo:"))
      return (
        <>
          <Input
            value={value}
            disabled={readOnly}
            list={`${slug}-${field.key}-options`}
            maxLength={120}
            placeholder="Select / Enter Job Work"
            aria-label={field.label}
            onChange={(e) => set(e.target.value)}
          />
          <datalist id={`${slug}-${field.key}-options`}>
            {t
              .slice(6)
              .split("|")
              .map((o) => (
                <option key={o} value={o} />
              ))}
          </datalist>
        </>
      );
    if (t === "textarea")
      return <Textarea value={value} disabled={readOnly} onChange={(e) => set(e.target.value)} />;
    if (t === "phone")
      return (
        <Input
          value={value}
          disabled={readOnly}
          type="tel"
          inputMode="numeric"
          maxLength={10}
          placeholder="10-digit number, e.g. 9876543210"
          onChange={(e) => set(e.target.value.replace(/\D/g, "").slice(0, 10))}
        />
      );
    if (t === "mobile10")
      return (
        <Input
          value={value}
          disabled={readOnly}
          type="tel"
          inputMode="numeric"
          maxLength={10}
          placeholder="10-digit number, e.g. 9876543210"
          onChange={(e) => set(e.target.value.replace(/\D/g, "").slice(0, 10))}
        />
      );
    if (t === "pincode")
      return (
        <Input
          value={value}
          disabled={readOnly}
          inputMode="numeric"
          maxLength={6}
          placeholder="6-digit PIN Code"
          onChange={(e) => set(e.target.value.replace(/\D/g, ""))}
        />
      );
    if (t === "indianStates")
      return (
        <SearchSelect
          value={value}
          disabled={readOnly}
          options={INDIAN_STATES.map((s) => ({ value: s, label: s }))}
          onChange={set}
          placeholder="Select State / UT…"
          ariaLabel={field.label}
        />
      );
    if (t === "months") {
      const locked = readOnly || (slug === "companies" && v.yearType !== "Custom Year");
      return (
        <SelectBox value={value} disabled={locked} onChange={(e) => set(e.target.value)}>
          {MONTHS.map((m) => (
            <option key={m.value} value={m.value}>
              {m.label}
            </option>
          ))}
        </SelectBox>
      );
    }
    if (t.startsWith("choice:"))
      return (
        <SelectBox value={value} disabled={readOnly} onChange={(e) => set(e.target.value)}>
          {t
            .slice(7)
            .split("|")
            .map((o) => (
              <option key={o} value={o}>
                {o}
              </option>
            ))}
        </SelectBox>
      );
    let options: SearchOption[] | null = null;
    if (t === "ref:suppliers")
      options = active(lookups.suppliers, value, (r) => r.id).map((s) => ({
        value: s.id,
        label: `${s.id} · ${s.name}`,
      }));
    if (t === "cat:item-categories")
      options = active(lookups.itemCategories, value, (r) => r.name).map((c) => ({
        value: c.name,
        label: c.name,
      }));
    if (t === "cat:equipment-categories")
      options = active(lookups.equipmentCategories, value, (r) => r.name).map((c) => ({
        value: c.name,
        label: c.name,
      }));
    if (t === "cat:product-categories")
      // Item Master: only the families mapped to the selected Item Category.
      options = active(
        lookups.productCategories.filter((c) => c.itemCategory === v.type),
        value,
        (r) => r.name,
      ).map((c) => ({
        value: c.name,
        label: c.name,
      }));
    if (t === "symbols")
      options = active(lookups.uoms, value, (r) => r.symbol).map((u) => ({
        value: u.symbol,
        label: `${u.name} (${u.symbol})`,
      }));
    if (t === "specitem") {
      // Items whose category carries specifications, not already mapped in another record.
      const mapped = new Set(rows.filter((r) => r.id !== draft?.id).map((r) => String(r.item)));
      options = lookups.items
        .filter((i) => qcCategory(i.type))
        .filter((i) => i.id === value || (i.active && !mapped.has(i.id)))
        .map((i) => ({ value: i.id, label: i.name }));
    }
    if (t === "bomparent")
      options = lookups.items
        .filter((i) => isBomParent(i.type, v.type) && (i.active || i.id === value))
        .map((i) => ({ value: i.id, label: i.name }));
    if (options)
      return (
        <SearchSelect
          value={value}
          disabled={readOnly}
          options={options}
          onChange={set}
          ariaLabel={field.label}
        />
      );
    const dayLocked =
      slug === "companies" && field.key === "startDay" && v.yearType !== "Custom Year";
    if (t === "date")
      return (
        <DateInput value={value} disabled={readOnly} onChange={set} aria-label={field.label} />
      );
    return (
      <Input
        type={t === "number" ? "number" : t === "email" ? "email" : "text"}
        min={t === "number" ? 0 : undefined}
        step={t === "number" ? "any" : undefined}
        value={value}
        disabled={readOnly || dayLocked}
        onChange={(e) =>
          set(
            slug === "boms" && field.key === "qty"
              ? limitDecimals(e.target.value, uomDecimals(lookups.uoms, bomUnit))
              : e.target.value,
          )
        }
      />
    );
  }

  const label = (field: MasterField) =>
    slug === "boms" && field.key === "parent"
      ? v.type === "Finished Goods"
        ? "Product"
        : "Semi-Finished Item"
      : field.label;
  const bomUnit = slug === "boms" ? lookups.items.find((i) => i.id === v.parent)?.uom : undefined;

  const busyLabel = isDeleting ? "Deleting…" : draft?.id ? "Updating…" : "Creating…";

  return (
    <>
      {pending ? (
        <div className="bg-background/60 fixed inset-0 z-[70] flex items-center justify-center">
          <div className="bg-card flex items-center gap-3 rounded-xl border px-5 py-4 shadow-lg">
            <Spinner className="size-5" label={busyLabel} />
            <p className="text-sm font-medium">{busyLabel}</p>
          </div>
        </div>
      ) : null}
      {listView}
      <Modal
        open
        onOpenChange={(isOpen) => {
          if (!isOpen && !pending) setDraft(null);
        }}
        size={WIDE_POPUP.has(slug) ? "xl" : "lg"}
        title={`${draft.id ? (readOnly ? "View" : "Edit") : "Create"} ${def.title}${draft.id ? ` · ${draft.id}` : ""}`}
        description={viewing ? undefined : "Master codes are generated by the ERP when you save."}
        footer={
          <>
            <Button variant="outline" onClick={() => setDraft(null)} disabled={pending}>
              {readOnly ? "Close" : "Cancel"}
            </Button>
            {draft.mode === "view" && draft.id && canEdit ? (
              <Button onClick={() => setDraft((d) => (d ? { ...d, mode: "edit" } : d))}>
                Edit
              </Button>
            ) : null}
            {!readOnly ? (
              <Button onClick={save} loading={pending}>
                {pending ? (draft.id ? "Updating…" : "Creating…") : "Save Master"}
              </Button>
            ) : null}
          </>
        }
      >
        <div
          className={cn(
            viewing ? "space-y-3" : "space-y-6",
            viewing &&
              "[&_[data-slot=label]]:text-xs [&_[data-slot=label]]:text-[#1e4b8f] dark:[&_[data-slot=label]]:text-[#d6e6fb]",
          )}
        >
          {error ? <Notice tone="destructive">{error}</Notice> : null}
          <div
            className={cn(
              "grid sm:grid-cols-2",
              slug === "customers" || slug === "contractors" ? "lg:grid-cols-4" : "lg:grid-cols-3",
              viewing ? "gap-x-4 gap-y-2" : "gap-4",
            )}
          >
            {slug === "contractors" ? (
              <h3 className="text-primary col-span-full text-sm font-semibold">Basic Information</h3>
            ) : null}
            <div className={cn(viewBox)}>
              <Field
                label={slug === "branches" ? "Branch Code" : "Master Code"}
                hint={viewing ? undefined : "Read-only"}
                icon={viewing ? iconNode(HashIcon) : undefined}
              >
                {viewing ? (
                  <ViewText>{draft.id}</ViewText>
                ) : (
                  <Input value={draft.id ?? "Auto-generated upon save"} readOnly disabled />
                )}
              </Field>
            </div>
            {def.fields.map((field) => {
              if (hidden(field.key)) return null;
              // View: each address block is a single line (shown at the block's first field).
              const group = viewing ? groups.find((g) => g.keys.includes(field.key)) : undefined;
              if (group) {
                if (group.keys[0] !== field.key) return null;
                return (
                  <div key={field.key} className={cn("col-span-full", viewBox)}>
                    <Field label={group.title} icon={iconNode(MapPinIcon)}>
                      <ViewText>{addressLine(v, group.keys)}</ViewText>
                    </Field>
                  </div>
                );
              }
              return (
                <Fragment key={field.key}>
                  {/* Section heading on its own full-width row, so the address fields stay aligned. */}
                  {ADDRESS_HEADINGS[`${slug}:${field.key}`] ? (
                    <h3
                      className={cn(
                        "col-span-full text-sm font-semibold",
                        slug === "contractors" && "text-primary",
                        "border-border border-t",
                        viewing ? "mt-0.5 pt-2" : "mt-2 pt-4",
                      )}
                    >
                      {ADDRESS_HEADINGS[`${slug}:${field.key}`]}
                    </h3>
                  ) : null}
                  <div
                    className={cn(
                      // Long text boxes take a full row — except equipment notes, which sit beside Equipment Type.
                      field.type === "textarea" &&
                        slug !== "contractors" &&
                        (slug === "machines" ? "lg:col-span-2" : "sm:col-span-2 lg:col-span-3"),
                      viewBox,
                    )}
                  >
                    <Field
                      label={label(field)}
                      icon={viewing ? iconNode(fieldIcon(slug, field)) : undefined}
                      required={
                        !viewing &&
                        (field.required ||
                          (slug === "items" && field.key === "family" && hasFamilies) ||
                          (slug === "suppliers" &&
                            (field.key === "creditDays" || field.key === "advancePercent")))
                      }
                      hint={
                        viewing
                          ? undefined
                          : field.key === "qty" && slug === "boms"
                            ? `UOM: ${bomUnit ?? "select an item"}${bomUnit ? ` · ${decimalsHint(uomDecimals(lookups.uoms, bomUnit))}` : ""}`
                            : field.key === "item" && slug === "item-characteristics"
                              ? "Lists items whose Item Category has QC Characteristics Applicable = Yes."
                              : field.type === "singlecompany"
                                ? "Automatically assigned; one company for all branches"
                                : undefined
                      }
                    >
                      {control(field)}
                    </Field>
                  </div>
                  {slug === "customers" && field.key === "contractEnd" ? statusField : null}
                  {slug === "contractors" && field.key === "email" ? statusField : null}
                </Fragment>
              );
            })}
            {slug === "customers" || slug === "contractors" ? null : statusField}
          </div>

          {slug === "item-characteristics" ? (
            <ItemSpecs draft={draft} lookups={lookups} readOnly={readOnly} patch={patch} />
          ) : null}
          {slug === "supplier-maps" ? (
            <SupplierLines draft={draft} lookups={lookups} readOnly={readOnly} patch={patch} />
          ) : null}
          {slug === "boms" ? (
            <BomLines draft={draft} lookups={lookups} readOnly={readOnly} patch={patch} />
          ) : null}
          {slug === "customers" ? (
            <Warehouses draft={draft} lookups={lookups} readOnly={readOnly} patch={patch} />
          ) : null}
          {/* Maintenance schedules, components and dependencies are shown when viewing a machine only. */}
          {slug === "machines" && draft.mode === "view" ? (
            <EquipmentTabs draft={draft} lookups={lookups} readOnly={readOnly} patch={patch} />
          ) : null}
          {slug === "items" && draft.id && itemCharacteristics?.[draft.id] ? (
            <MappedCharacteristics mapping={itemCharacteristics[draft.id]!} />
          ) : null}
        </div>
      </Modal>
    </>
  );
}

// ---------------------------------------------------------------- child sections

interface ChildProps {
  draft: Draft;
  lookups: MasterLookups;
  readOnly: boolean;
  patch: (next: Partial<Draft>) => void;
}

const EMPTY_WAREHOUSE: WarehouseRow = {
  name: "",
  address1: "",
  address2: "",
  city: "",
  district: "",
  state: "",
  pincode: "",
  gst: "",
};

const trimWarehouse = (w: WarehouseRow): WarehouseRow => ({
  ...EMPTY_WAREHOUSE,
  ...(Object.fromEntries(
    Object.entries(w).map(([k, x]) => [k, (x ?? "").trim()]),
  ) as unknown as WarehouseRow),
});

/** Only the Warehouse Name is mandatory; PIN Code is checked when it is entered. */
function warehouseProblem(
  w: WarehouseRow,
  rows: WarehouseRow[],
  editing: number | null,
): string | null {
  if (!w.name) return "Enter the Warehouse Name.";
  if (w.pincode && !/^[1-9][0-9]{5}$/.test(w.pincode)) return "Enter a valid 6-digit PIN Code.";
  if (rows.some((r, i) => i !== editing && r.name.toLowerCase() === w.name.toLowerCase()))
    return "A warehouse with this name already exists for this customer.";
  return null;
}

/** Customer Master › Warehouses: the customer's delivery locations (child table). */
function Warehouses({ draft, readOnly, patch }: ChildProps) {
  const rows = draft.warehouses;
  const entry = draft.whEntry;
  const editing = draft.whEditing;
  const [err, setErr] = useState<string | null>(null);
  const set = (key: keyof WarehouseRow, value: string) =>
    patch({ whEntry: { ...entry, [key]: value } });

  function submit() {
    const w = trimWarehouse(entry);
    const problem = warehouseProblem(w, rows, editing);
    if (problem) return setErr(problem);
    setErr(null);
    patch({
      warehouses: editing === null ? [...rows, w] : rows.map((r, i) => (i === editing ? w : r)),
      whEntry: EMPTY_WAREHOUSE,
      whEditing: null,
    });
  }

  return (
    <section className="space-y-3">
      <SubHead
        title="Warehouses"
        icon={WarehouseIcon}
        hint={
          readOnly
            ? undefined
            : "Delivery locations of this customer. Only the Warehouse Name is mandatory. Click Add Warehouse after filling each one."
        }
      />
      {!readOnly ? (
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Warehouse Name" required>
              <Input value={entry.name} onChange={(e) => set("name", e.target.value)} />
            </Field>
            <Field label="Address Line 1">
              <Input value={entry.address1} onChange={(e) => set("address1", e.target.value)} />
            </Field>
            <Field label="Address Line 2">
              <Input value={entry.address2} onChange={(e) => set("address2", e.target.value)} />
            </Field>
            <Field label="City / Town">
              <Input value={entry.city} onChange={(e) => set("city", e.target.value)} />
            </Field>
            <Field label="District">
              <Input value={entry.district} onChange={(e) => set("district", e.target.value)} />
            </Field>
            <Field label="State / Union Territory">
              <SearchSelect
                value={entry.state}
                onChange={(v) => set("state", v)}
                ariaLabel="Warehouse state"
                placeholder="Select State / UT…"
                options={INDIAN_STATES.map((st) => ({ value: st, label: st }))}
              />
            </Field>
            <Field label="PIN Code">
              <Input
                value={entry.pincode}
                inputMode="numeric"
                maxLength={6}
                placeholder="6-digit PIN Code"
                onChange={(e) => set("pincode", e.target.value.replace(/\D/g, ""))}
              />
            </Field>
            <Field label="GST Number">
              <Input
                value={entry.gst ?? ""}
                maxLength={15}
                onChange={(e) => set("gst", e.target.value.toUpperCase())}
              />
            </Field>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" onClick={submit}>
              <PlusIcon className="size-4" aria-hidden="true" />
              {editing === null ? "Add Warehouse" : "Update Warehouse"}
            </Button>
            {editing !== null ? (
              <Button
                variant="ghost"
                onClick={() => {
                  patch({ whEntry: EMPTY_WAREHOUSE, whEditing: null });
                  setErr(null);
                }}
              >
                Cancel edit
              </Button>
            ) : null}
            {err ? <p className="text-destructive text-xs">{err}</p> : null}
          </div>
        </div>
      ) : null}
      <Table
        head={[
          "Warehouse Name",
          "Address",
          "City / Town",
          "State",
          "PIN Code",
          "GST Number",
          ...(readOnly ? [] : [""]),
        ]}
        empty="No warehouses added yet."
      >
        {rows.map((w, i) => (
          <tr key={`${w.name}-${i}`}>
            <td className="px-3 py-2 font-medium">{w.name}</td>
            <td className="px-3 py-2">
              {[w.address1, w.address2, w.district].filter(Boolean).join(", ") || "—"}
            </td>
            <td className="px-3 py-2">{w.city || "—"}</td>
            <td className="px-3 py-2">{w.state || "—"}</td>
            <td className="px-3 py-2 tabular-nums">{w.pincode || "—"}</td>
            <td className="px-3 py-2 tabular-nums">{w.gst || "—"}</td>
            {readOnly ? null : (
              <td className="px-3 py-2 whitespace-nowrap">
                <Button
                  variant="ghost"
                  size="icon"
                  className="text-primary hover:text-primary size-8"
                  aria-label={`Edit warehouse ${w.name}`}
                  title="Edit"
                  onClick={() => {
                    patch({ whEntry: { ...EMPTY_WAREHOUSE, ...w }, whEditing: i });
                    setErr(null);
                  }}
                >
                  <PencilIcon className="size-4" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  className="text-destructive hover:bg-destructive/10 hover:text-destructive size-8"
                  aria-label={`Remove warehouse ${w.name}`}
                  title="Remove"
                  onClick={() =>
                    patch({
                      warehouses: rows.filter((_, j) => j !== i),
                      ...(editing === i ? { whEntry: EMPTY_WAREHOUSE, whEditing: null } : {}),
                    })
                  }
                >
                  <Trash2Icon className="size-4" />
                </Button>
              </td>
            )}
          </tr>
        ))}
      </Table>
    </section>
  );
}

function SubHead({
  title,
  hint,
  action,
  icon: Icon,
}: {
  title: string;
  hint?: string;
  action?: ReactNode;
  icon?: LucideIcon;
}) {
  return (
    <div className="border-border flex flex-wrap items-end justify-between gap-2 border-t pt-3">
      <div>
        <h3 className="flex items-center gap-1.5 text-sm font-semibold">
          {Icon ? <Icon className="text-primary size-4" aria-hidden="true" /> : null}
          {title}
        </h3>
        {hint ? <p className="text-muted-foreground text-xs">{hint}</p> : null}
      </div>
      {action}
    </div>
  );
}

/** Child table with an automatic S.No. column. */
function Table({
  head: columns,
  children,
  empty,
}: {
  head: string[];
  children: ReactNode[];
  empty: string;
}) {
  const head = ["S.No.", ...columns];
  const rows = Children.toArray(children)
    .filter(isValidElement)
    .map((row, i) => {
      const tr = row as ReactElement<{ children?: ReactNode }>;
      return cloneElement(
        tr,
        undefined,
        <td key="sn" className="text-muted-foreground px-3 py-2 tabular-nums">
          {i + 1}
        </td>,
        ...Children.toArray(tr.props.children),
      );
    });
  return (
    <div className="border-border overflow-x-auto rounded-lg border">
      <table className="w-full min-w-[640px] text-sm">
        <thead className="table-head-color text-left text-xs uppercase">
          <tr>
            {head.map((h) => (
              <th key={h} className="px-3 py-2 font-semibold">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-border divide-y">
          {rows.length ? (
            rows
          ) : (
            <tr>
              <td colSpan={head.length} className="text-muted-foreground px-3 py-3 text-sm">
                {empty}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

const cellInput =
  "border-input bg-surface h-9 w-full min-w-24 rounded-md border px-2 text-sm disabled:opacity-70";

/** Read-only view of an item's characteristics; they are maintained in Item Characteristics Mapping. */
function MappedCharacteristics({
  mapping,
}: {
  mapping: { mappingId: string; specifications: SpecRow[] };
}) {
  return (
    <section className="space-y-3">
      <SubHead
        title="Characteristics"
        icon={ListChecksIcon}
        hint={`From Item Characteristics Mapping ${mapping.mappingId}. Read-only here.`}
        action={
          <Link
            href={`${masterHref("item-characteristics")}`}
            className="text-primary text-xs font-medium hover:underline"
          >
            Edit in Item Characteristics Mapping →
          </Link>
        }
      />
      <Table head={["Characteristic", "Standard"]} empty="No characteristics mapped.">
        {mapping.specifications.map((r) => (
          <tr key={r.characteristicId}>
            <td className="w-[40%] px-3 py-2 font-medium">{r.characteristic}</td>
            <td className="px-3 py-2 whitespace-pre-wrap">{r.standard}</td>
          </tr>
        ))}
      </Table>
    </section>
  );
}

function ItemSpecs({ draft, lookups, readOnly, patch }: ChildProps) {
  const specs = draft.specs;
  const update = (i: number, next: Partial<SpecRow>) =>
    patch({ specs: specs.map((r, j) => (j === i ? { ...r, ...next } : r)) });
  return (
    <section className="space-y-3">
      <SubHead
        title="Characteristics"
        icon={ListChecksIcon}
        hint="Characteristic = Master dropdown · Standard = item-specific value. GRN Incoming QC later shows these as read-only and Quality enters the Observation."
        action={
          !readOnly ? (
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                patch({
                  specs: [...specs, { characteristicId: "", characteristic: "", standard: "" }],
                })
              }
            >
              <PlusIcon className="size-4" aria-hidden="true" />
              Map Characteristic
            </Button>
          ) : null
        }
      />
      <Table
        head={["Characteristic (Master) *", "Standard (Item-specific) *", ""]}
        empty="No characteristics mapped yet. Click Map Characteristic to select from the master."
      >
        {specs.map((r, i) => (
          <tr key={i}>
            <td className="w-[38%] px-3 py-2">
              {readOnly ? (
                <ViewText>{r.characteristic}</ViewText>
              ) : (
                <SearchSelect
                  value={r.characteristicId}
                  disabled={readOnly}
                  ariaLabel={`Characteristic ${i + 1}`}
                  options={lookups.characteristics
                    .filter((c) => c.active || c.id === r.characteristicId)
                    .map((c) => ({ value: c.id, label: c.name }))}
                  onChange={(id) =>
                    update(i, {
                      characteristicId: id,
                      characteristic: lookups.characteristics.find((c) => c.id === id)?.name ?? "",
                    })
                  }
                />
              )}
            </td>
            <td className="px-3 py-2">
              {readOnly ? (
                <ViewText>{r.standard}</ViewText>
              ) : (
                <Textarea
                  aria-label={`Standard ${i + 1}`}
                  value={r.standard}
                  disabled={readOnly}
                  placeholder="e.g., 0.9800 – 0.9900"
                  className="min-h-14"
                  onChange={(e) => update(i, { standard: e.target.value })}
                />
              )}
            </td>
            <td className="px-3 py-2">
              {!readOnly ? (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => patch({ specs: specs.filter((_, j) => j !== i) })}
                >
                  Remove
                </Button>
              ) : null}
            </td>
          </tr>
        ))}
      </Table>
      <p className="text-muted-foreground text-xs">
        Need a new characteristic? Create it in Masters › Characteristics Master, then return here.
        Standards are never stored in the Characteristics Master.
      </p>
    </section>
  );
}

function SupplierLines({ draft, lookups, readOnly, patch }: ChildProps) {
  const lines = draft.lines as SupplierLine[];
  const [entry, setEntry] = useState({ item: "", lead: "", moq: "", price: "", effectiveFrom: "" });
  const [historyFor, setHistoryFor] = useState<number | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const choices = lookups.items.filter((i) => i.active && !lines.some((l) => l.item === i.id));
  const item = (id: string) => lookups.items.find((i) => i.id === id);
  const update = (i: number, next: Partial<SupplierLine>) =>
    patch({ lines: lines.map((l, j) => (j === i ? { ...l, ...next } : l)) });
  function add() {
    if (!entry.item) return setErr("Select an item.");
    if (entry.lead === "" || !Number.isInteger(Number(entry.lead)) || Number(entry.lead) < 0)
      return setErr("Enter a valid lead time in whole days.");
    if (!entry.moq.trim()) return setErr("Enter an MOQ greater than zero.");
    const moqMessage = quantityIssue(entry.moq, item(entry.item)?.uom, lookups.uoms);
    if (moqMessage) return setErr(moqMessage);
    if ((entry.price !== "") !== (entry.effectiveFrom !== ""))
      return setErr("Enter the price and its Effective From date together.");
    setErr(null);
    patch({ lines: [...lines, { ...entry, moq: entry.moq.trim(), priceHistory: [] }] });
    setEntry({ item: "", lead: "", moq: "", price: "", effectiveFrom: "" });
  }
  const history = historyFor !== null ? lines[historyFor] : null;
  return (
    <section className="space-y-3">
      <SubHead
        title="Supplier Items, Lead Times & Prices"
        icon={PackageIcon}
        hint="Editable child table · price history kept per supplier-item"
      />
      {!readOnly ? (
        <div className="grid items-end gap-3 md:grid-cols-[minmax(220px,2.2fr)_repeat(4,minmax(110px,1fr))_auto]">
          <Field label="Item" required>
            <SearchSelect
              value={entry.item}
              options={choices.map((i) => ({ value: i.id, label: i.name }))}
              onChange={(v) => setEntry((e) => ({ ...e, item: v }))}
              ariaLabel="Item"
            />
          </Field>
          <Field label="Lead Time (Days)" required>
            <Input
              type="number"
              min={0}
              step={1}
              value={entry.lead}
              onChange={(e) => setEntry((x) => ({ ...x, lead: e.target.value }))}
            />
          </Field>
          <Field
            label="MOQ"
            required
            error={
              entry.moq.trim()
                ? quantityIssue(entry.moq, item(entry.item)?.uom, lookups.uoms)
                : null
            }
          >
            <Input
              inputMode="decimal"
              value={entry.moq}
              aria-label="MOQ"
              onChange={(e) =>
                setEntry((x) => ({
                  ...x,
                  moq: limitDecimals(e.target.value, uomDecimals(lookups.uoms, item(x.item)?.uom)),
                }))
              }
            />
          </Field>
          <Field label="Unit Price (₹)">
            <Input
              type="number"
              min={0}
              step="0.01"
              value={entry.price}
              onChange={(e) => setEntry((x) => ({ ...x, price: e.target.value }))}
            />
          </Field>
          <Field label="Effective From">
            <DateInput
              value={entry.effectiveFrom}
              aria-label="Effective from"
              onChange={(iso) => setEntry((x) => ({ ...x, effectiveFrom: iso }))}
            />
          </Field>
          <Button variant="outline" onClick={add}>
            <PlusIcon className="size-4" aria-hidden="true" />
            Add Item
          </Button>
        </div>
      ) : null}
      {err ? <p className="text-destructive text-xs">{err}</p> : null}
      <Table
        head={[
          "Item Code",
          "Item Name",
          "UOM",
          "Lead Time (Days)",
          "MOQ",
          "Unit Price (₹)",
          "Effective From",
          "Price History",
          "",
        ]}
        empty="No supplier items added yet."
      >
        {lines.map((l, i) => (
          <tr key={l.item}>
            <td className="px-3 py-2 tabular-nums">{l.item}</td>
            <td className="px-3 py-2">{item(l.item)?.name ?? "—"}</td>
            <td className="px-3 py-2">{item(l.item)?.uom ?? "—"}</td>
            <td className="px-3 py-2">
              {readOnly ? (
                <ViewText>{l.lead}</ViewText>
              ) : (
                <input
                  aria-label="Lead time days"
                  className={cellInput}
                  type="number"
                  min={0}
                  step={1}
                  value={l.lead}
                  disabled={readOnly}
                  onChange={(e) => update(i, { lead: e.target.value })}
                />
              )}
            </td>
            <td className="px-3 py-2">
              {readOnly ? (
                <ViewText>{l.moq}</ViewText>
              ) : (
                <input
                  aria-label="MOQ"
                  className={cn(cellInput, "max-w-28")}
                  inputMode="decimal"
                  value={l.moq ?? ""}
                  disabled={readOnly}
                  onChange={(e) =>
                    update(i, {
                      moq: limitDecimals(
                        e.target.value,
                        uomDecimals(lookups.uoms, item(l.item)?.uom),
                      ),
                    })
                  }
                />
              )}
            </td>
            <td className="px-3 py-2">
              {readOnly ? (
                <ViewText>{l.price}</ViewText>
              ) : (
                <input
                  aria-label="Unit price"
                  className={cellInput}
                  type="number"
                  min={0}
                  step="0.01"
                  value={l.price}
                  disabled={readOnly}
                  onChange={(e) => update(i, { price: e.target.value })}
                />
              )}
            </td>
            <td className="px-3 py-2">
              {readOnly ? (
                <ViewText>{formatDate(l.effectiveFrom)}</ViewText>
              ) : (
                <div className="min-w-40">
                  <DateInput
                    aria-label="Effective from"
                    value={l.effectiveFrom}
                    disabled={readOnly}
                    onChange={(iso) => update(i, { effectiveFrom: iso })}
                  />
                </div>
              )}
            </td>
            <td className="px-3 py-2">
              <Button
                variant="ghost"
                size="sm"
                className="text-primary hover:bg-primary/10 hover:text-primary gap-1.5"
                aria-label={`View price history (${l.priceHistory?.length ?? 0})`}
                title={`Price history (${l.priceHistory?.length ?? 0})`}
                onClick={() => setHistoryFor(i)}
              >
                <EyeIcon className="size-4" aria-hidden="true" />
                <span className="text-xs tabular-nums">{l.priceHistory?.length ?? 0}</span>
              </Button>
            </td>
            <td className="px-3 py-2">
              {!readOnly ? (
                <Button
                  variant="ghost"
                  size="icon"
                  className="text-destructive hover:bg-destructive/10 hover:text-destructive size-8"
                  aria-label={`Remove ${item(l.item)?.name ?? "item"}`}
                  title="Remove"
                  onClick={() => patch({ lines: lines.filter((_, j) => j !== i) })}
                >
                  <Trash2Icon className="size-4" />
                </Button>
              ) : null}
            </td>
          </tr>
        ))}
      </Table>
      <p className="text-muted-foreground text-xs">
        Changing a saved price with a later Effective From date keeps the previous price in history.
        GST-inclusive/exclusive treatment needs confirmation.
      </p>
      {history ? (
        <div className="space-y-2">
          <Notice>
            <strong>Price History · {item(history.item)?.name ?? history.item}</strong>
          </Notice>
          <Table
            head={["Unit Price (₹)", "Effective From", "Effective To", "Updated By"]}
            empty="No prior price changes."
          >
            {(history.priceHistory ?? []).map((h, i) => (
              <tr key={i}>
                <td className="px-3 py-2 tabular-nums">{h.price}</td>
                <td className="px-3 py-2">{formatDate(h.effectiveFrom)}</td>
                <td className="px-3 py-2">{formatDate(h.effectiveTo)}</td>
                <td className="px-3 py-2">{h.updatedBy || "—"}</td>
              </tr>
            ))}
          </Table>
        </div>
      ) : null}
    </section>
  );
}

function BomLines({ draft, lookups, readOnly, patch }: ChildProps) {
  const lines = draft.lines as BomLine[];
  const [entry, setEntry] = useState({ type: "", item: "", qty: "" });
  const [err, setErr] = useState<string | null>(null);
  const item = (id: string) => lookups.items.find((i) => i.id === id);
  const choices = lookups.items.filter(
    (i) => i.active && i.type === entry.type && !lines.some((l) => l.item === i.id),
  );
  function add() {
    if (!entry.type) return setErr("Select Component Item Type.");
    if (!entry.item) return setErr("Select an item.");
    const qtyMessage = quantityIssue(entry.qty, item(entry.item)?.uom, lookups.uoms);
    if (!entry.qty.trim()) return setErr("Enter a quantity greater than zero.");
    if (qtyMessage) return setErr(qtyMessage);
    if (entry.item === draft.values.parent)
      return setErr("Circular BOM: the product cannot be its own component.");
    setErr(null);
    patch({ lines: [...lines, { item: entry.item, qty: entry.qty.trim() }] });
    setEntry({ type: entry.type, item: "", qty: "" });
  }
  return (
    <section className="space-y-3">
      <SubHead
        title="BOM Components"
        icon={LayersIcon}
        hint="Item UOM populated automatically. A Finished Goods BOM may include a Semi-Finished Item (its own BOM is maintained separately). Saving a BOM does not move stock."
      />
      {!readOnly ? (
        <div className="grid items-end gap-3 md:grid-cols-[minmax(150px,1fr)_minmax(260px,3fr)_minmax(100px,0.8fr)_minmax(80px,0.6fr)_auto]">
          <Field label="Component Item Type">
            <SelectBox
              value={entry.type}
              onChange={(e) => setEntry({ type: e.target.value, item: "", qty: entry.qty })}
            >
              <option value="">Select Item Type…</option>
              {lookups.itemCategories
                .filter((c) => c.active)
                .map((c) => (
                  <option key={c.id} value={c.name}>
                    {c.name}
                  </option>
                ))}
            </SelectBox>
          </Field>
          <Field label="Component Item">
            <SearchSelect
              value={entry.item}
              disabled={!entry.type}
              placeholder={entry.type ? "Type to search or select…" : "Select item type first…"}
              options={choices.map((i) => ({ value: i.id, label: i.name }))}
              onChange={(v) => setEntry((e) => ({ ...e, item: v }))}
              ariaLabel="Component item"
            />
          </Field>
          <Field
            label="Quantity"
            error={
              entry.qty.trim()
                ? quantityIssue(entry.qty, item(entry.item)?.uom, lookups.uoms)
                : null
            }
          >
            <Input
              inputMode="decimal"
              value={entry.qty}
              onChange={(e) => {
                setErr(null);
                setEntry((x) => ({ ...x, qty: e.target.value }));
              }}
            />
          </Field>
          <Field label="UOM">
            <Input value={item(entry.item)?.uom ?? ""} placeholder="Auto" readOnly disabled />
          </Field>
          <Button variant="outline" onClick={add}>
            <PlusIcon className="size-4" aria-hidden="true" />
            Add Component
          </Button>
        </div>
      ) : null}
      {err ? <p className="text-destructive text-xs">{err}</p> : null}
      <Table
        head={["Item Type", "Item Code", "Material / Item Description", "Quantity", "UOM", ""]}
        empty="Add component items to this BOM."
      >
        {lines.map((l, i) => {
          const qtyMessage = quantityIssue(l.qty, item(l.item)?.uom, lookups.uoms);
          return (
            <tr key={l.item}>
              <td className="px-3 py-2">{item(l.item)?.type ?? "—"}</td>
              <td className="px-3 py-2 tabular-nums">{l.item}</td>
              <td className="px-3 py-2">{item(l.item)?.name ?? "—"}</td>
              <td className="px-3 py-2">
                {readOnly ? (
                  <ViewText>{l.qty}</ViewText>
                ) : (
                  <input
                    aria-label="Component quantity"
                    className={cn(cellInput, "max-w-28")}
                    inputMode="decimal"
                    value={l.qty}
                    disabled={readOnly}
                    onChange={(e) =>
                      patch({
                        lines: lines.map((x, j) => (j === i ? { ...x, qty: e.target.value } : x)),
                      })
                    }
                  />
                )}
                {qtyMessage ? (
                  <p className="text-destructive mt-1 text-[11px]">{qtyMessage}</p>
                ) : null}
              </td>
              <td className="px-3 py-2">{item(l.item)?.uom ?? "—"}</td>
              <td className="px-3 py-2">
                {!readOnly ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => patch({ lines: lines.filter((_, j) => j !== i) })}
                  >
                    Remove
                  </Button>
                ) : null}
              </td>
            </tr>
          );
        })}
      </Table>
    </section>
  );
}

function EquipmentTabs({ draft, lookups, readOnly, patch }: ChildProps) {
  const [tab, setTab] = useState<EquipTab>("Equipment Details");
  const set = <K extends "schedules" | "components" | "deps">(key: K, rows: Draft[K]) =>
    patch({ [key]: rows } as Partial<Draft>);
  const edit = <K extends "schedules" | "components" | "deps">(
    key: K,
    i: number,
    next: Partial<Draft[K][number]>,
  ) =>
    set(
      key,
      (draft[key] as Draft[K][number][]).map((r, j) =>
        j === i ? { ...r, ...next } : r,
      ) as Draft[K],
    );
  const remove = <K extends "schedules" | "components" | "deps">(key: K, i: number) =>
    set(key, (draft[key] as Draft[K][number][]).filter((_, j) => j !== i) as Draft[K]);
  const del = (key: "schedules" | "components" | "deps", i: number) =>
    !readOnly ? (
      <Button variant="ghost" size="sm" onClick={() => remove(key, i)}>
        Remove
      </Button>
    ) : null;
  const addBtn = (labelText: string, onClick: () => void) =>
    !readOnly ? (
      <Button variant="outline" size="sm" onClick={onClick}>
        <PlusIcon className="size-4" aria-hidden="true" />
        {labelText}
      </Button>
    ) : null;
  const spares = lookups.items.filter(
    (i) => i.active && ["Spare Parts", "Packing Material", "Raw Material"].includes(i.type),
  );

  return (
    <section className="border-border space-y-3 border-t pt-4">
      <Tabs tabs={EQUIP_TABS} value={tab} onChange={setTab} />
      {tab === "Equipment Details" ? (
        <p className="text-muted-foreground text-sm">
          Equipment identity and classification are entered above. Equipment is linked to your
          branch automatically; no branch field is needed.
        </p>
      ) : null}
      {tab === "Maintenance Schedules" ? (
        <>
          <SubHead
            title="Preventive Maintenance Schedules"
            icon={WrenchIcon}
            hint="What maintenance is due and how often. Maintenance execution is recorded in a separate transaction."
            action={addBtn("Add Schedule", () =>
              set("schedules", [
                ...draft.schedules,
                { activity: "", frequency: "Monthly", interval: "", notes: "" },
              ]),
            )}
          />
          <Table
            head={["Maintenance Activity", "Frequency", "Interval (Days)", "Notes", ""]}
            empty="No schedules yet."
          >
            {draft.schedules.map((r, i) => (
              <tr key={i}>
                <td className="px-3 py-2">
                  {readOnly ? (
                    <ViewText>{r.activity}</ViewText>
                  ) : (
                    <input
                      className={cellInput}
                      aria-label="Maintenance activity"
                      placeholder="e.g. Check motor"
                      value={r.activity}
                      disabled={readOnly}
                      onChange={(e) => edit("schedules", i, { activity: e.target.value })}
                    />
                  )}
                </td>
                <td className="px-3 py-2">
                  {readOnly ? (
                    <ViewText>{r.frequency}</ViewText>
                  ) : (
                    <select
                      className={cellInput}
                      aria-label="Frequency"
                      value={r.frequency}
                      disabled={readOnly}
                      onChange={(e) => edit("schedules", i, { frequency: e.target.value })}
                    >
                      {["Daily", "Weekly", "Monthly", "Quarterly", "Custom"].map((x) => (
                        <option key={x}>{x}</option>
                      ))}
                    </select>
                  )}
                </td>
                <td className="px-3 py-2">
                  {readOnly ? (
                    <ViewText>{r.interval}</ViewText>
                  ) : (
                    <input
                      className={cellInput}
                      aria-label="Interval days"
                      type="number"
                      min={1}
                      step={1}
                      placeholder="Days"
                      value={r.interval}
                      disabled={readOnly}
                      onChange={(e) => edit("schedules", i, { interval: e.target.value })}
                    />
                  )}
                </td>
                <td className="px-3 py-2">
                  {readOnly ? (
                    <ViewText>{r.notes}</ViewText>
                  ) : (
                    <input
                      className={cellInput}
                      aria-label="Notes"
                      value={r.notes}
                      disabled={readOnly}
                      onChange={(e) => edit("schedules", i, { notes: e.target.value })}
                    />
                  )}
                </td>
                <td className="px-3 py-2">{del("schedules", i)}</td>
              </tr>
            ))}
          </Table>
        </>
      ) : null}
      {tab === "Components" ? (
        <>
          <SubHead
            title="Equipment Components / Spares"
            icon={CogIcon}
            hint="Select spare / component items from the Item Master. Replacement history belongs to maintenance transactions."
            action={addBtn("Add Component", () =>
              set("components", [...draft.components, { itemId: "", qty: "1", notes: "" }]),
            )}
          />
          <Table
            head={["Item / Spare Part", "Quantity (Reference)", "Notes", ""]}
            empty="No components yet."
          >
            {draft.components.map((r, i) => (
              <tr key={i}>
                <td className="w-1/2 px-3 py-2">
                  {readOnly ? (
                    <ViewText>{lookups.items.find((x) => x.id === r.itemId)?.name}</ViewText>
                  ) : (
                    <SearchSelect
                      value={r.itemId}
                      disabled={readOnly}
                      ariaLabel="Spare / component"
                      options={spares
                        .filter((s) => s.active || s.id === r.itemId)
                        .map((s) => ({ value: s.id, label: s.name }))}
                      onChange={(v) => edit("components", i, { itemId: v })}
                    />
                  )}
                </td>
                <td className="px-3 py-2">
                  {readOnly ? (
                    <ViewText>{r.qty}</ViewText>
                  ) : (
                    <input
                      className={cellInput}
                      aria-label="Quantity"
                      type="number"
                      min="0.000001"
                      step="any"
                      value={r.qty}
                      disabled={readOnly}
                      onChange={(e) => edit("components", i, { qty: e.target.value })}
                    />
                  )}
                </td>
                <td className="px-3 py-2">
                  {readOnly ? (
                    <ViewText>{r.notes}</ViewText>
                  ) : (
                    <input
                      className={cellInput}
                      aria-label="Notes"
                      value={r.notes}
                      disabled={readOnly}
                      onChange={(e) => edit("components", i, { notes: e.target.value })}
                    />
                  )}
                </td>
                <td className="px-3 py-2">{del("components", i)}</td>
              </tr>
            ))}
          </Table>
        </>
      ) : null}
      {tab === "Section Dependencies" ? (
        <>
          <SubHead
            title="Section Dependencies"
            icon={GitBranchIcon}
            hint="Linked production sections or other equipment, as reference information. Dependency control rules still need stakeholder validation."
            action={addBtn("Add Dependency", () =>
              set("deps", [
                ...draft.deps,
                { dependencyType: "Production Section", reference: "", notes: "" },
              ]),
            )}
          />
          <Table
            head={["Dependency Type", "Section / Equipment Reference", "Notes", ""]}
            empty="No dependencies yet."
          >
            {draft.deps.map((r, i) => (
              <tr key={i}>
                <td className="px-3 py-2">
                  {readOnly ? (
                    <ViewText>{r.dependencyType}</ViewText>
                  ) : (
                    <select
                      className={cellInput}
                      aria-label="Dependency type"
                      value={r.dependencyType}
                      disabled={readOnly}
                      onChange={(e) => edit("deps", i, { dependencyType: e.target.value })}
                    >
                      {["Production Section", "Equipment"].map((x) => (
                        <option key={x}>{x}</option>
                      ))}
                    </select>
                  )}
                </td>
                <td className="px-3 py-2">
                  {readOnly ? (
                    <ViewText>{r.reference}</ViewText>
                  ) : (
                    <input
                      className={cellInput}
                      aria-label="Reference"
                      placeholder="Section / machine name"
                      value={r.reference}
                      disabled={readOnly}
                      onChange={(e) => edit("deps", i, { reference: e.target.value })}
                    />
                  )}
                </td>
                <td className="px-3 py-2">
                  {readOnly ? (
                    <ViewText>{r.notes}</ViewText>
                  ) : (
                    <input
                      className={cellInput}
                      aria-label="Notes"
                      value={r.notes}
                      disabled={readOnly}
                      onChange={(e) => edit("deps", i, { notes: e.target.value })}
                    />
                  )}
                </td>
                <td className="px-3 py-2">{del("deps", i)}</td>
              </tr>
            ))}
          </Table>
        </>
      ) : null}
    </section>
  );
}
