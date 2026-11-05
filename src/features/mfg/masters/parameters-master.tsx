"use client";

import { CopyIcon, EyeIcon, PencilIcon, PlusIcon, SaveIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { DataGrid, Field, FilterBar, FilterField, Grid, Illustrative, MiniTable, Notice, NumberInput, PageTitle, ReadValue, SearchBox, Section, SelectBox, StatusPill, StickyBar, Tabs, type Column } from "@/components/mfg/kit";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

import { computeCosting, costingToInput, ILLUSTRATIVE_TAKEUP } from "../calc";
import { conversionFor, pickSuppliers } from "../data";
import { dmy, inr, kg, num, todayIso } from "../format";
import { newId, useAppStore } from "../store";
import { useFilters } from "../use-filters";
import { dirty, RowMenu } from "./common";

const TABS = ["General", "Sheet Calculation", "Paper & Flute", "Wastage", "Conversion", "Printing", "Accessories", "Freight", "Profit", "Version History"] as const;
type Tab = (typeof TABS)[number];

interface Row { [key: string]: string | number | boolean | null }
interface Config {
  id: string; code: string; name: string; version: string; effectiveFrom: string; effectiveTo: string; status: "Draft" | "Active" | "Inactive"; reason: string; remarks: string;
  general: { dimUom: string; weightUom: string; qtyPrecision: number; costPrecision: number; pricePrecision: number; rounding: string };
  sheet: Row[]; flute: Row[]; wastage: Row[]; conversion: Row[]; printing: Row[]; accessories: Row[]; freight: Row[];
  profit: { type: string; basis: string; weightBasis: string; percentageBasis: string; precision: number; rounding: string }[];
  modifiedBy: string; modifiedOn: string;
}

const seed = (n: number, status: Config["status"], flutePending: boolean): Config => ({
  id: `cfg${n}`, code: "CFG-2026", name: "Corrugated Carton Costing Parameters", version: `V${n}`, effectiveFrom: n === 1 ? "2026-04-01" : "2026-11-15", effectiveTo: "", status, reason: n === 1 ? "Initial configuration" : "Revised flute and freight values", remarks: "", modifiedBy: "Ramesh Kumar", modifiedOn: n === 1 ? "2026-04-01" : "2026-11-02",
  general: { dimUom: "mm", weightUom: "kg", qtyPrecision: 3, costPrecision: 3, pricePrecision: 2, rounding: "Standard Rounding" },
  sheet: [
    { boxType: "RSC / Regular Slotted Carton", dimBasis: "Internal", method: "Approved Formula", joint: 50, flap: "B ÷ 2", trimL: 10, trimW: 10, slot: 3, status: "Active" },
    { boxType: "Die-Cut Box", dimBasis: "External", method: "Specified Blank Dimensions", joint: 0, flap: "n/a", trimL: 12, trimW: 12, slot: 0, status: "Active" },
  ],
  flute: ["A", "B", "C", "E"].map((f) => ({ flute: f, factor: flutePending && f !== "B" ? null : ILLUSTRATIVE_TAKEUP[f] ?? null, board: f === "B" || f === "C" ? "Single / Double Wall" : "Single Wall", from: "2026-04-01", status: "Active" })),
  wastage: [
    { category: "Paper Material Wastage", process: "Corrugation", type: "Percentage", value: 5, basis: "Net Material", from: "2026-04-01", status: "Active" },
    { category: "Printing Wastage", process: "Printing", type: "Percentage", value: 2, basis: "Process Quantity", from: "2026-04-01", status: "Active" },
    { category: "Cutting / Trimming Wastage", process: "Cutting", type: "Percentage", value: 1.5, basis: "Net Material", from: "2026-04-01", status: "Active" },
  ],
  conversion: conversionFor({ boxType: "RSC", joint: "Stitching" } as never).map((c) => ({ name: String(c.label), basis: "Per Box", rate: Number(c.rate), minimum: 0, from: "2026-04-01", status: c.applicable || c.key === "gluing" || c.key === "diecut" ? "Active" : "Inactive" })),
  printing: [
    { method: "Flexographic Printing", type: "Single Colour", colours: "1", basis: "Per Box", rate: 0.9, setup: 500, minBatch: 1500, from: "2026-04-01", status: "Active" },
    { method: "Flexographic Printing", type: "Multi Colour", colours: "2–4", basis: "Per Colour", rate: 0.8, setup: 900, minBatch: 2500, from: "2026-04-01", status: "Active" },
    { method: "Offset Printing with Lamination", type: "Multi Colour", colours: "4+", basis: "Per m²", rate: 14, setup: 2500, minBatch: 5000, from: "2026-04-01", status: "Inactive" },
  ],
  accessories: [
    { type: "Inner Partition", method: "BOM Quantity", source: "Raw Material Master", basis: "Per Set", rate: 0.5, wastage: "Paper Material Wastage", from: "2026-04-01", status: "Active" },
    { type: "Corrugated Pad", method: "Area-Weight Calculation", source: "Raw Material Master", basis: "Per Box", rate: 0.3, wastage: "Paper Material Wastage", from: "2026-04-01", status: "Active" },
  ],
  freight: [
    { vehicle: "Mini Truck", basis: "Per Trip", rate: 4500, destination: "Local", min: 3500, additional: 0, from: "2026-04-01", status: "Active" },
    { vehicle: "Light Commercial Vehicle", basis: "Per Trip", rate: 7500, destination: "Local", min: 6000, additional: 0, from: "2026-04-01", status: "Active" },
    { vehicle: "Medium Truck", basis: "Per Trip", rate: 12000, destination: "Inter-city", min: 10000, additional: 500, from: "2026-04-01", status: "Active" },
  ],
  profit: [
    { type: "Per Box", basis: "Flat amount added per finished box", weightBasis: "—", percentageBasis: "—", precision: 3, rounding: "Standard Rounding" },
    { type: "Per Kg", basis: "Rate × approved weight basis", weightBasis: "Finished Box Weight", percentageBasis: "—", precision: 3, rounding: "Standard Rounding" },
    { type: "Percentage", basis: "Markup or margin — must be chosen", weightBasis: "—", percentageBasis: "Markup on Cost", precision: 3, rounding: "Standard Rounding" },
  ],
});

const SEEDS: Config[] = [seed(1, "Active", false), seed(2, "Draft", true)];

type ColDef = { key: string; label: string; kind?: "text" | "number" | "select" | "date"; options?: string[]; hint?: string };

function EditTable({ rows, cols, onChange, readOnly, empty = "—" }: { rows: Row[]; cols: ColDef[]; onChange: (rows: Row[]) => void; readOnly: boolean; empty?: string }) {
  const set = (i: number, key: string, value: Row[string]) => onChange(rows.map((r, j) => (j === i ? { ...r, [key]: value } : r)));
  return (
    <MiniTable head={cols.map((c) => ({ label: c.label, ...(c.kind === "number" ? { align: "right" as const } : {}) }))}>
      {rows.map((r, i) => (
        <tr key={i}>
          {cols.map((c) => {
            const v = r[c.key];
            if (readOnly) return <td key={c.key} className={c.kind === "number" ? "text-right tabular-nums" : ""}>{v === null || v === "" ? <Badge variant="destructive">Client-approved value required</Badge> : String(v)}</td>;
            if (c.kind === "select") return <td key={c.key}><SelectBox className="h-9" value={String(v ?? "")} onChange={(e) => set(i, c.key, e.target.value)}>{c.options?.map((o) => <option key={o}>{o}</option>)}</SelectBox></td>;
            if (c.kind === "number") return <td key={c.key}><NumberInput className="h-9 w-28" value={v === null ? Number.NaN : Number(v)} onChange={(n) => set(i, c.key, Number.isNaN(n) ? null : n)} /></td>;
            if (c.kind === "date") return <td key={c.key}><Input className="h-9" type="date" value={String(v ?? "")} onChange={(e) => set(i, c.key, e.target.value)} /></td>;
            return <td key={c.key}><Input className="h-9" value={String(v ?? "")} onChange={(e) => set(i, c.key, e.target.value)} /></td>;
          })}
        </tr>
      ))}
      {rows.length === 0 ? <tr><td colSpan={cols.length} className="text-muted-foreground text-center">{empty}</td></tr> : null}
    </MiniTable>
  );
}

const ACTIVE = ["Active", "Inactive"];

function FormulaCard({ title, method, inputs, outputs }: { title: string; method: string; inputs: string; outputs: string }) {
  return (
    <div className="border-border bg-muted/40 space-y-1 rounded-lg border border-dashed p-3 text-xs">
      <p className="flex items-center gap-2 text-sm font-semibold">{title} <Badge variant="warning">Formula pending client validation</Badge></p>
      <p><span className="text-muted-foreground">Calculation method:</span> {method}</p>
      <p><span className="text-muted-foreground">Required inputs:</span> {inputs}</p>
      <p><span className="text-muted-foreground">Calculated output / breakdown:</span> {outputs}</p>
      <p className="text-muted-foreground">The final validated formula can be plugged in here without changing this screen.</p>
    </div>
  );
}

export function ParametersMaster() {
  const [configs, setConfigs] = useState<Config[]>(SEEDS);
  const { values, set, reset, resetKey } = useFilters({ q: "", status: "", view: "", mode: "" });
  const [revise, setRevise] = useState<Config | null>(null);

  if (values.view) {
    const cfg = configs.find((c) => c.id === values.view);
    if (cfg) return <ConfigWorkspace key={cfg.id + values.mode} config={cfg} configs={configs} readOnlyMode={values.mode !== "edit" || cfg.status !== "Draft"} onSave={(c) => setConfigs((all) => all.map((x) => (x.id === c.id ? c : x)))} onActivate={(c) => setConfigs((all) => all.map((x) => (x.id === c.id ? { ...c, status: "Active" } : x.status === "Active" ? { ...x, status: "Inactive", effectiveTo: dayBefore(c.effectiveFrom) } : x)))} onClose={() => set({ view: "", mode: "" })} onEdit={() => set({ mode: "edit" })} />;
  }

  const rows = configs.filter((c) => (!values.q || `${c.code} ${c.name} ${c.version}`.toLowerCase().includes(values.q.toLowerCase())) && (!values.status || c.status === values.status));
  const columns: Column<Config>[] = [
    { key: "code", header: "Configuration Code", render: (c) => <button className="text-primary font-semibold hover:underline" onClick={() => set({ view: c.id, mode: "" })}>{c.code}</button> },
    { key: "name", header: "Configuration Name", render: (c) => c.name },
    { key: "v", header: "Version", render: (c) => c.version },
    { key: "from", header: "Effective From", render: (c) => dmy(c.effectiveFrom) },
    { key: "to", header: "Effective To", render: (c) => dmy(c.effectiveTo) },
    { key: "st", header: "Status", render: (c) => <StatusPill status={c.status === "Draft" ? "Draft" : c.status} /> },
    { key: "lm", header: "Last Modified", render: (c) => dmy(c.modifiedOn) },
    { key: "by", header: "Modified By", render: (c) => c.modifiedBy },
    { key: "act", header: "Actions", render: (c) => <RowMenu label={`Actions for ${c.version}`} items={[
      { label: "View", icon: <EyeIcon className="size-4" />, onSelect: () => set({ view: c.id, mode: "" }) },
      ...(c.status === "Draft" ? [{ label: "Edit Draft", icon: <PencilIcon className="size-4" />, onSelect: () => set({ view: c.id, mode: "edit" }) }] : []),
      ...(c.status === "Active" ? [{ label: "Create Revision", icon: <CopyIcon className="size-4" />, onSelect: () => setRevise(c) }] : []),
    ]} /> },
  ];

  return (
    <>
      <PageTitle title="Manufacturing & Costing Parameters" description="Reusable rules, rates and allowances used by Costing, Re-Engineering, BOM and Purchase Planning. Editing never changes historical transactions." actions={<Button onClick={() => setRevise(configs.find((c) => c.status === "Active") ?? configs[0]!)}><PlusIcon /> New Configuration</Button>} />
      <FilterBar onReset={reset}>
        <SearchBox value={values.q} onChange={(q) => set({ q })} placeholder="Search configuration code or name" />
        <FilterField label="Status" className="min-w-36"><SelectBox value={values.status} onChange={(e) => set({ status: e.target.value })}><option value="">All</option><option>Draft</option><option>Active</option><option>Inactive</option></SelectBox></FilterField>
      </FilterBar>
      <DataGrid rows={rows} columns={columns} rowKey={(c) => c.id} resetKey={resetKey} />
      <p className="text-muted-foreground text-xs">Only one configuration is applicable for a given date. Finalized costings, revisions and completed purchase plans retain the version they used.</p>
      <ConfirmDialog open={revise !== null} onOpenChange={(o) => !o && setRevise(null)} title="Create a new draft configuration?" description="A new draft is copied from the current configuration. The active version stays untouched until the draft is validated and activated." confirmLabel="Create draft" onConfirm={() => { if (!revise) return; const next = { ...structuredClone(revise), id: newId("cfg"), version: `V${configs.length + 1}`, status: "Draft" as const, effectiveFrom: todayIso(), effectiveTo: "", reason: "", modifiedOn: todayIso() }; setConfigs((all) => [...all, next]); setRevise(null); set({ view: next.id, mode: "edit" }); toast.success(`Draft ${next.code} ${next.version} created.`); }} />
    </>
  );
}

function dayBefore(iso: string) {
  const d = new Date(`${iso}T00:00:00`);
  d.setDate(d.getDate() - 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function ConfigWorkspace({ config, configs, readOnlyMode, onSave, onActivate, onClose, onEdit }: { config: Config; configs: Config[]; readOnlyMode: boolean; onSave: (c: Config) => void; onActivate: (c: Config) => void; onClose: () => void; onEdit: () => void }) {
  const store = useAppStore();
  const { vehicles, products, rates, materials } = store;
  const [draft, setDraft] = useState<Config>(() => structuredClone(config));
  const [tab, setTab] = useState<Tab>("General");
  const [problems, setProblems] = useState<string[] | null>(null);
  const [leave, setLeave] = useState(false);
  const [activate, setActivate] = useState(false);
  const [sampleProduct, setSampleProduct] = useState(products[0]?.id ?? "");
  const [sampleQty, setSampleQty] = useState(10000);
  const [compare, setCompare] = useState(configs.find((c) => c.id !== config.id)?.id ?? "");
  const ro = readOnlyMode;
  const isDirty = !ro && dirty(draft, config);
  const upd = <K extends keyof Config>(k: K, v: Config[K]) => setDraft((d) => ({ ...d, [k]: v }));

  const validate = (): string[] => {
    const p: string[] = [];
    if (!draft.effectiveFrom) p.push("Effective From date is required.");
    draft.flute.forEach((f) => { if (f.status === "Active" && (f.factor === null || Number(f.factor) <= 0)) p.push(`Flute take-up factor for ${f.flute} flute needs a client-approved positive value.`); });
    draft.wastage.forEach((w) => { if (Number(w.value) < 0) p.push(`Wastage “${w.category}” cannot be negative.`); });
    draft.conversion.forEach((c) => { if (Number(c.rate) < 0) p.push(`Conversion charge “${c.name}” cannot be negative.`); });
    if (draft.profit.some((r) => r.type === "Per Kg" && (!r.weightBasis || r.weightBasis === "—"))) p.push("Per-kg profit needs a defined weight basis.");
    if (draft.profit.some((r) => r.type === "Percentage" && (!r.percentageBasis || r.percentageBasis === "—"))) p.push("Percentage profit must define markup vs margin.");
    vehicles.forEach((v) => { if (v.weightCapacityKg <= 0 || v.volumeM3 <= 0) p.push(`Vehicle ${v.type} needs a positive weight and volume capacity.`); });
    if (configs.some((c) => c.id !== draft.id && c.status === "Active" && c.effectiveTo === "" && draft.effectiveFrom <= c.effectiveFrom)) p.push("Effective From must be later than the currently active configuration.");
    return p;
  };

  const runValidate = () => {
    const p = validate();
    setProblems(p);
    if (p.length) toast.error(`${p.length} issue(s) found. The configuration is not ready for production costing.`);
    else toast.success("All required parameter groups are complete.");
    return p;
  };

  // preview
  const previewProduct = products.find((p) => p.id === sampleProduct);
  const preview = previewProduct ? computeCosting(
    { qty: sampleQty, rateDate: todayIso(), supplierByLayer: pickSuppliers(previewProduct, rates, materials, todayIso()), accessories: [], conversion: conversionFor(previewProduct), printingRate: previewProduct.printing.required ? 0.9 : 0, freight: { applicable: true, deliveryLocation: "", dispatchLocation: "", mode: "Hired Vehicle", vehicleId: "v2", tripRate: 7500 }, wastagePct: Number(draft.wastage[0]?.value ?? 5) },
    { product: previewProduct, materials, rates, vehicles, mapping: null },
  ) : null;
  void costingToInput;

  const other = configs.find((c) => c.id === compare);
  const diffs: string[] = [];
  if (other) {
    (["general", "sheet", "flute", "wastage", "conversion", "printing", "accessories", "freight", "profit"] as const).forEach((k) => { if (dirty(draft[k], other[k])) diffs.push(k); });
  }

  return (
    <>
      <PageTitle title={`${draft.code} · ${draft.version}`} description={draft.name} actions={<><StatusPill status={draft.status} />{ro && draft.status === "Draft" ? <Button size="sm" onClick={onEdit}><PencilIcon /> Edit Draft</Button> : null}</>} />
      <button type="button" className="text-muted-foreground -mt-3 text-xs hover:underline" onClick={() => (isDirty ? setLeave(true) : onClose())}>← Return to configurations</button>
      {draft.status !== "Draft" ? <Notice>{draft.status === "Active" ? "Active configurations are read-only. Create a revision to change values." : "Inactive configurations are kept for history."}</Notice> : null}
      <Notice tone="warning">Parameter values marked <Illustrative /> are placeholders. Unconfirmed engineering formulas are shown as “pending client validation” and are never hard-coded as production calculations.</Notice>
      {problems ? (problems.length ? <Notice tone="destructive"><strong>Validation failed:</strong><ul className="mt-1 list-disc pl-4">{problems.map((p) => <li key={p}>{p}</li>)}</ul></Notice> : <Notice>Validation passed — this draft can be activated.</Notice>) : null}

      <Tabs tabs={TABS} value={tab} onChange={setTab} />

      {tab === "General" ? (
        <Section title="A · General Calculation Settings" collapsible={false}>
          <Grid cols={4}>
            <ReadValue label="Configuration Code" value={`${draft.code}-${draft.version}`} />
            <Field label="Configuration Name"><Input disabled={ro} value={draft.name} onChange={(e) => upd("name", e.target.value)} /></Field>
            <Field label="Effective From" required><Input type="date" disabled={ro} value={draft.effectiveFrom} onChange={(e) => upd("effectiveFrom", e.target.value)} /></Field>
            <Field label="Effective To"><Input type="date" disabled={ro} value={draft.effectiveTo} onChange={(e) => upd("effectiveTo", e.target.value)} /></Field>
            <Field label="Base Dimension UOM"><SelectBox disabled={ro} value={draft.general.dimUom} onChange={(e) => upd("general", { ...draft.general, dimUom: e.target.value })}><option>mm</option><option>cm</option><option>inch</option></SelectBox></Field>
            <ReadValue label="Base Weight UOM" value="kg" /><ReadValue label="Paper Grammage" value="GSM (g/m²)" /><ReadValue label="Currency" value="INR (₹)" />
            <Field label="Quantity Precision"><NumberInput disabled={ro} step="1" value={draft.general.qtyPrecision} onChange={(v) => upd("general", { ...draft.general, qtyPrecision: v })} /></Field>
            <Field label="Cost Precision"><NumberInput disabled={ro} step="1" value={draft.general.costPrecision} onChange={(v) => upd("general", { ...draft.general, costPrecision: v })} /></Field>
            <Field label="Selling Price Precision"><NumberInput disabled={ro} step="1" value={draft.general.pricePrecision} onChange={(v) => upd("general", { ...draft.general, pricePrecision: v })} /></Field>
            <Field label="Rounding Method" hint="Applied only at its approved stage"><SelectBox disabled={ro} value={draft.general.rounding} onChange={(e) => upd("general", { ...draft.general, rounding: e.target.value })}><option>Standard Rounding</option><option>Round Up</option><option>Round Down</option></SelectBox></Field>
            <Field label="Configuration Remarks" className="sm:col-span-2 lg:col-span-4"><Textarea rows={2} disabled={ro} value={draft.remarks} onChange={(e) => upd("remarks", e.target.value)} /></Field>
          </Grid>
          <p className="text-muted-foreground text-xs">Premature rounding of intermediate paper weights can change the final selling price — precision is configurable for that reason.</p>
        </Section>
      ) : null}

      {tab === "Sheet Calculation" ? (
        <Section title="B · Manufacturing Sheet Calculation" subtitle="Calculation can differ by box style — no universal formula is assumed" collapsible={false}>
          <EditTable readOnly={ro} rows={draft.sheet} onChange={(r) => upd("sheet", r)} cols={[{ key: "boxType", label: "Box Type", kind: "select", options: ["RSC / Regular Slotted Carton", "HSC / Half Slotted Carton", "Die-Cut Box", "Full Overlap Box", "Tray", "Telescopic Box", "Other"] }, { key: "dimBasis", label: "Dimension Basis", kind: "select", options: ["Internal", "External"] }, { key: "method", label: "Blank Calculation Method", kind: "select", options: ["Approved Formula", "Specified Blank Dimensions"] }, { key: "joint", label: "Joint Allowance (mm)", kind: "number" }, { key: "flap", label: "Flap Allowance" }, { key: "trimL", label: "Trim – Length (mm)", kind: "number" }, { key: "trimW", label: "Trim – Width (mm)", kind: "number" }, { key: "slot", label: "Slotting (mm)", kind: "number" }, { key: "status", label: "Status", kind: "select", options: ACTIVE }]} />
          {!ro ? <Button size="sm" variant="outline" onClick={() => upd("sheet", [...draft.sheet, { boxType: "Other", dimBasis: "Internal", method: "Approved Formula", joint: 0, flap: "", trimL: 0, trimW: 0, slot: 0, status: "Active" }])}><PlusIcon /> Add box style</Button> : null}
          <FormulaCard title="Manufacturing blank size" method="Approved formula per box style, or specified blank dimensions for custom die-cut designs" inputs="Finished L × B × H, dimension basis, joint / flap / trim / slotting allowances" outputs="Blank length, blank width, blank area (m²), allowances applied" />
        </Section>
      ) : null}

      {tab === "Paper & Flute" ? (
        <Section title="C · Flute & Paper Consumption" collapsible={false}>
          <EditTable readOnly={ro} rows={draft.flute} onChange={(r) => upd("flute", r)} cols={[{ key: "flute", label: "Flute Type", kind: "select", options: ["A", "B", "C", "E", "Other"] }, { key: "factor", label: "Flute Take-up Factor", kind: "number" }, { key: "board", label: "Applicable Board Construction" }, { key: "from", label: "Effective From", kind: "date" }, { key: "status", label: "Status", kind: "select", options: ACTIVE }]} />
          <p className="text-muted-foreground text-xs">For a BC-flute board Fluting 1 uses the B factor and Fluting 2 the C factor — never one combined factor unless the approved method says so. Empty factors must be supplied by the client before activation.</p>
          <FormulaCard title="Paper weight & board weight" method="Flat liners: area × GSM ÷ 1000; fluting layers also apply the flute take-up factor" inputs="Blank area, GSM, flute factor, trim, reel-width utilisation, glue allowance" outputs="Layer weights, board weight, finished box weight, wastage weight" />
        </Section>
      ) : null}

      {tab === "Wastage" ? (
        <Section title="D · Wastage Configuration" collapsible={false}>
          <EditTable readOnly={ro} rows={draft.wastage} onChange={(r) => upd("wastage", r)} cols={[{ key: "category", label: "Category", kind: "select", options: ["Paper Material Wastage", "Corrugation Wastage", "Printing Wastage", "Cutting / Trimming Wastage", "Other Applicable Wastage"] }, { key: "process", label: "Applicable Process" }, { key: "type", label: "Type", kind: "select", options: ["Percentage", "Fixed Quantity"] }, { key: "value", label: "Value", kind: "number" }, { key: "basis", label: "Calculation Basis", kind: "select", options: ["Net Material", "Process Quantity", "Other"] }, { key: "from", label: "Effective From", kind: "date" }, { key: "status", label: "Status", kind: "select", options: ACTIVE }]} />
          <Notice>BOM consumption basis is configured per BOM (Net vs Wastage-Inclusive). Wastage is applied once — never twice across BOM, Costing and Purchase Planning.</Notice>
        </Section>
      ) : null}

      {tab === "Conversion" ? (
        <Section title="E · Conversion & Manufacturing Charges" subtitle="Only operations Shri Padhmam Manufacturing actually performs should be enabled" collapsible={false}>
          <EditTable readOnly={ro} rows={draft.conversion} onChange={(r) => upd("conversion", r)} cols={[{ key: "name", label: "Charge" }, { key: "basis", label: "Charge Basis", kind: "select", options: ["Per Box", "Per Kg", "Per Square Metre", "Per Batch", "Other Approved Basis"] }, { key: "rate", label: "Charge Rate (₹)", kind: "number" }, { key: "minimum", label: "Minimum Charge (₹)", kind: "number" }, { key: "from", label: "Effective From", kind: "date" }, { key: "status", label: "Status", kind: "select", options: ACTIVE }]} />
        </Section>
      ) : null}

      {tab === "Printing" ? (
        <Section title="F · Printing Cost Configuration" subtitle="Unprinted cartons never receive printing charges" collapsible={false}>
          <EditTable readOnly={ro} rows={draft.printing} onChange={(r) => upd("printing", r)} cols={[{ key: "method", label: "Printing Method", kind: "select", options: ["Flexographic Printing", "Offset Printing with Lamination", "Other"] }, { key: "type", label: "Print Type", kind: "select", options: ["Single Colour", "Two Colour", "Multi Colour"] }, { key: "colours", label: "Colours" }, { key: "basis", label: "Basis", kind: "select", options: ["Per Box", "Per m²", "Per Colour", "Per Batch"] }, { key: "rate", label: "Rate (₹)", kind: "number" }, { key: "setup", label: "Setup (₹)", kind: "number" }, { key: "minBatch", label: "Min. Batch (₹)", kind: "number" }, { key: "status", label: "Status", kind: "select", options: ACTIVE }]} />
        </Section>
      ) : null}

      {tab === "Accessories" ? (
        <Section title="G · Accessories & Inner Partition Calculation" collapsible={false}>
          <EditTable readOnly={ro} rows={draft.accessories} onChange={(r) => upd("accessories", r)} cols={[{ key: "type", label: "Accessory Type", kind: "select", options: ["Inner Partition", "Separator", "Corrugated Divider", "Corrugated Pad", "Corrugated Insert", "Other"] }, { key: "method", label: "Calculation Method", kind: "select", options: ["BOM Quantity", "Area-Weight Calculation", "Approved Method"] }, { key: "source", label: "Material Source" }, { key: "basis", label: "Quantity Basis", kind: "select", options: ["Per Box", "Per Set"] }, { key: "rate", label: "Conversion Rate (₹)", kind: "number" }, { key: "wastage", label: "Wastage Parameter" }, { key: "status", label: "Status", kind: "select", options: ACTIVE }]} />
          <p className="text-muted-foreground text-xs">Accessories use the linked Product BOM where quantities already exist, so their paper cost is never added twice.</p>
        </Section>
      ) : null}

      {tab === "Freight" ? (
        <>
          <Section title="H · Vehicle Configuration" subtitle="Capacities are configured, never inferred from the vehicle name" collapsible={false}>
            <MiniTable head={[{ label: "Vehicle Type" }, { label: "Max Loading Weight (kg)", align: "right" }, { label: "Usable Volume (m³)", align: "right" }, { label: "Loading Utilisation", align: "right" }, { label: "Trip Rate (₹)", align: "right" }]}>
              {vehicles.map((v) => (
                <tr key={v.id}>
                  <td>{v.type}</td>
                  {ro ? <><td className="text-right tabular-nums">{num(v.weightCapacityKg)}</td><td className="text-right tabular-nums">{v.volumeM3}</td><td className="text-right tabular-nums">{Math.round(v.utilisation * 100)}%</td><td className="text-right tabular-nums">{inr(v.tripRate, 0)}</td></> : <>
                    <td><NumberInput className="h-9 w-28" value={v.weightCapacityKg} onChange={(n) => store.save("vehicles", { ...v, weightCapacityKg: n })} /></td>
                    <td><NumberInput className="h-9 w-24" value={v.volumeM3} onChange={(n) => store.save("vehicles", { ...v, volumeM3: n })} /></td>
                    <td><NumberInput className="h-9 w-24" value={Math.round(v.utilisation * 100)} onChange={(n) => store.save("vehicles", { ...v, utilisation: n / 100 })} /></td>
                    <td><NumberInput className="h-9 w-28" value={v.tripRate} onChange={(n) => store.save("vehicles", { ...v, tripRate: n })} /></td></>}
                </tr>
              ))}
            </MiniTable>
            <Illustrative>Vehicle capacities are demo values</Illustrative>
          </Section>
          <Section title="Freight Rate Rules" collapsible={false}>
            <EditTable readOnly={ro} rows={draft.freight} onChange={(r) => upd("freight", r)} cols={[{ key: "vehicle", label: "Vehicle Type" }, { key: "basis", label: "Charge Basis", kind: "select", options: ["Per Trip", "Per Vehicle", "Other Approved Basis"] }, { key: "rate", label: "Freight Rate (₹)", kind: "number" }, { key: "destination", label: "Destination / Route" }, { key: "min", label: "Minimum (₹)", kind: "number" }, { key: "additional", label: "Additional (₹)", kind: "number" }, { key: "status", label: "Status", kind: "select", options: ACTIVE }]} />
            <FormulaCard title="Vehicle loading & freight allocation" method="Compare weight against vehicle weight capacity and volume against usable loading volume; the limiting factor sets the vehicle count" inputs="Packed dimensions, quantity, shipment weight, vehicle capacities, utilisation factor, freight rate" outputs="Vehicles by weight, vehicles by volume, trips, freight amount, freight per box" />
          </Section>
        </>
      ) : null}

      {tab === "Profit" ? (
        <Section title="I · Profit Calculation Rules" subtitle="Customer profit values live in Customer Master — only the rules to interpret them live here" collapsible={false}>
          <MiniTable head={[{ label: "Profit Type" }, { label: "Calculation Basis" }, { label: "Weight Basis" }, { label: "Percentage Basis" }, { label: "Precision", align: "right" }, { label: "Selling Price Rounding" }]}>
            {draft.profit.map((p, i) => (
              <tr key={p.type}>
                <td className="font-medium">{p.type}</td><td className="text-xs">{p.basis}</td>
                <td>{p.type === "Per Kg" && !ro ? <SelectBox className="h-9" value={p.weightBasis} onChange={(e) => upd("profit", draft.profit.map((x, j) => (j === i ? { ...x, weightBasis: e.target.value } : x)))}><option>Finished Box Weight</option><option>Board Weight</option><option>Approved Weight Basis</option></SelectBox> : p.weightBasis}</td>
                <td>{p.type === "Percentage" && !ro ? <SelectBox className="h-9" value={p.percentageBasis} onChange={(e) => upd("profit", draft.profit.map((x, j) => (j === i ? { ...x, percentageBasis: e.target.value } : x)))}><option>Markup on Cost</option><option>Margin on Selling Price</option></SelectBox> : p.percentageBasis}</td>
                <td className="text-right tabular-nums">{p.precision}</td><td>{p.rounding}</td>
              </tr>
            ))}
          </MiniTable>
          <Notice>Markup on cost and margin on selling price give different prices — they are never treated as equivalent. The client must approve which applies.</Notice>
        </Section>
      ) : null}

      {tab === "Version History" ? (
        <>
          <Section title="J · Calculation Preview" subtitle="Test the configuration without creating a costing" collapsible={false} right={<Illustrative />}>
            <Grid cols={4}>
              <Field label="Sample Product / SKU"><SelectBox value={sampleProduct} onChange={(e) => setSampleProduct(e.target.value)}>{products.map((p) => <option key={p.id} value={p.id}>{p.sku}</option>)}</SelectBox></Field>
              <Field label="Sample Quantity"><NumberInput step="1" value={sampleQty} onChange={setSampleQty} /></Field>
              <ReadValue label="Configuration Version" value={draft.version} />
            </Grid>
            {preview ? (
              <Grid cols={4}>
                <ReadValue label="Manufacturing Sheet" value={`${num(preview.sheetLength, 0)} × ${num(preview.sheetWidth, 0)} mm`} />
                <ReadValue label="Board Weight / Box" value={kg(preview.boardWeight)} align="right" />
                <ReadValue label="Wastage Weight / Box" value={kg(preview.wastageWeight)} align="right" />
                <ReadValue label="Conversion Cost / Box" value={inr(preview.conversionCost)} align="right" />
                <ReadValue label="Freight / Box" value={inr(preview.freightCost, 3)} align="right" />
                <ReadValue label="Mfg Cost / Box" value={inr(preview.mfgCost)} align="right" />
                <ReadValue label="Profit" value="Select customer context" />
                <ReadValue label="Missing inputs" value={preview.missingRates.length ? preview.missingRates.join(", ") : "None"} />
              </Grid>
            ) : null}
            <p className="text-muted-foreground text-xs">Previews never save a costing and never change the Customer SKU Master or BOM.</p>
          </Section>
          <Section title="13.2 · Configuration History" collapsible={false}>
            <MiniTable head={[{ label: "Configuration" }, { label: "Version" }, { label: "Effective From" }, { label: "Effective To" }, { label: "Status" }, { label: "Revision Reason" }, { label: "Modified By" }, { label: "Modified On" }]}>
              {configs.map((c) => <tr key={c.id}><td>{c.code}</td><td>{c.version}</td><td>{dmy(c.effectiveFrom)}</td><td>{dmy(c.effectiveTo)}</td><td><StatusPill status={c.status === "Inactive" ? "Inactive" : c.status} /></td><td>{c.reason}</td><td>{c.modifiedBy}</td><td>{dmy(c.modifiedOn)}</td></tr>)}
            </MiniTable>
            <Field label="Compare with version"><SelectBox value={compare} onChange={(e) => setCompare(e.target.value)}><option value="">—</option>{configs.filter((c) => c.id !== draft.id).map((c) => <option key={c.id} value={c.id}>{c.version}</option>)}</SelectBox></Field>
            {other ? <p className="text-sm">{diffs.length ? <>Parameter groups that differ from {other.version}: <strong>{diffs.join(", ")}</strong></> : `No differences from ${other.version}.`}</p> : null}
          </Section>
        </>
      ) : null}

      <StickyBar>
        {!ro ? (
          <>
            <Button variant="outline" onClick={() => (isDirty ? setLeave(true) : onClose())}>Cancel</Button>
            <Button variant="outline" onClick={() => { onSave({ ...draft, modifiedOn: todayIso() }); toast.success("Draft saved."); }}><SaveIcon /> Save Draft</Button>
            <Button variant="secondary" onClick={runValidate}>Validate Parameters</Button>
            <Button onClick={() => { if (runValidate().length === 0) setActivate(true); }}>Activate Configuration</Button>
          </>
        ) : <Button variant="outline" onClick={onClose}>Back</Button>}
      </StickyBar>

      <ConfirmDialog open={activate} onOpenChange={setActivate} title="Activate this configuration?" description="It becomes applicable from its effective date. The current active version is closed; history and finalized transactions are unaffected." confirmLabel="Activate" onConfirm={() => { onActivate({ ...draft, modifiedOn: todayIso() }); toast.success("Configuration activated."); onClose(); }} />
      <ConfirmDialog open={leave} onOpenChange={setLeave} title="Discard unsaved changes?" description="You have unsaved parameter changes." confirmLabel="Discard" variant="destructive" onConfirm={onClose} />
    </>
  );
}
