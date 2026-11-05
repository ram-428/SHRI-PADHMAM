"use client";

import { EyeIcon, PencilIcon, PlusIcon, PowerIcon, SaveIcon } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";

import { DataGrid, Field, FilterBar, FilterField, Grid, Illustrative, MiniTable, Notice, NumberInput, PageTitle, ReadValue, SearchBox, Section, SelectBox, StatusPill, StickyBar, Tabs, type Column } from "@/components/mfg/kit";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ROUTES } from "@/constants/routes";

import { boxSpec, sheetSize } from "../calc";
import { BOX_TYPES } from "../data";
import { kg, num } from "../format";
import { newId, useAppStore } from "../store";
import { useFilters } from "../use-filters";
import type { Product, ProductLayer } from "../types";
import { dirty, profitLabel, RowMenu } from "./common";

const TABS = ["General Specifications", "Paper Construction", "Printing & Quality", "BOM & Customers"] as const;
type Tab = (typeof TABS)[number];
const FLUTES: Record<3 | 5, string[]> = { 3: ["A", "B", "C", "E"], 5: ["BC", "EB", "AB", "Other"] };
const LAYER_NAMES: Record<3 | 5, string[]> = { 3: ["Top Liner", "Fluting 1", "Bottom Liner"], 5: ["Top Liner", "Fluting 1", "Middle Liner", "Fluting 2", "Bottom Liner"] };

function layersFor(ply: 3 | 5, flute: string, previous: ProductLayer[], defaultMaterial: string): ProductLayer[] {
  return LAYER_NAMES[ply].map((name, i) => {
    const isFluting = name.startsWith("Fluting");
    const prev = previous.find((p) => p.name === name);
    const letter = flute.length === 2 && isFluting ? flute[name.endsWith("2") ? 1 : 0] : flute;
    return { seq: i + 1, name, materialId: prev?.materialId ?? defaultMaterial, isFluting, ...(isFluting ? { flute: letter } : {}) };
  });
}

export function ProductMaster() {
  const store = useAppStore();
  const { products, customers, boms } = store;
  const { values, set, reset, resetKey } = useFilters({ q: "", category: "", box: "", ply: "", flute: "", print: "", feas: "", status: "Active", view: "", mode: "" });
  const [toggle, setToggle] = useState<Product | null>(null);

  if (values.view) {
    return <ProductWorkspace key={values.view} id={values.view === "new" ? undefined : values.view} mode={values.view === "new" ? "create" : values.mode === "edit" ? "edit" : "view"} initialTab={values.mode === "bom" ? "BOM & Customers" : undefined} onClose={() => set({ view: "", mode: "" })} onOpen={(id) => set({ view: id, mode: "edit" })} />;
  }

  const rows = products.filter((p) => {
    const q = values.q.toLowerCase();
    return (
      (!q || [p.sku, p.name].some((t) => t.toLowerCase().includes(q))) &&
      (!values.category || p.category === values.category) && (!values.box || p.boxType === values.box) &&
      (!values.ply || String(p.ply) === values.ply) && (!values.flute || p.flute === values.flute) &&
      (!values.print || (values.print === "Printed" ? p.printing.required : !p.printing.required)) &&
      (!values.feas || p.feasibility === values.feas) && (!values.status || values.status === "All" || p.status === values.status)
    );
  });

  const columns: Column<Product>[] = [
    { key: "sn", header: "S.No.", render: (_, i) => i + 1 },
    { key: "sku", header: "SKU / Product Code", sort: (p) => p.sku, render: (p) => <button className="text-primary font-semibold hover:underline" onClick={() => set({ view: p.id, mode: "" })}>{p.sku}</button> },
    { key: "name", header: "Product / Item Name", sort: (p) => p.name, render: (p) => p.name },
    { key: "box", header: "Box Type", render: (p) => p.boxType.split(" /")[0] },
    { key: "dim", header: "Dimensions (L × B × H)", render: (p) => `${p.length} × ${p.breadth} × ${p.height} ${p.uom}` },
    { key: "ply", header: "No. of Ply", render: (p) => `${p.ply}-Ply` },
    { key: "fl", header: "Flute", render: (p) => p.flute },
    { key: "pt", header: "Printing", render: (p) => (p.printing.required ? "Printed" : "Unprinted") },
    { key: "bs", header: "Req. Bursting", align: "right", render: (p) => `${p.bursting} kg/cm²` },
    { key: "ac", header: "Associated Customers", align: "right", render: (p) => customers.filter((c) => c.products.some((m) => m.productId === p.id)).length },
    { key: "bom", header: "BOM Status", render: (p) => (boms.some((b) => b.productId === p.id && b.status === "Active") ? <StatusPill status="Active" /> : <span className="text-muted-foreground text-xs">Not Configured</span>) },
    { key: "fs", header: "Feasibility", render: (p) => <StatusPill status={p.feasibility} /> },
    { key: "st", header: "Status", render: (p) => <StatusPill status={p.status} /> },
    {
      key: "act", header: "Actions",
      render: (p) => (
        <RowMenu label={`Actions for ${p.sku}`} items={[
          { label: "View", icon: <EyeIcon className="size-4" />, onSelect: () => set({ view: p.id, mode: "" }) },
          { label: "Edit", icon: <PencilIcon className="size-4" />, onSelect: () => set({ view: p.id, mode: "edit" }) },
          { label: "View BOM", onSelect: () => set({ view: p.id, mode: "bom" }) },
          { label: "View Associated Customers", onSelect: () => set({ view: p.id, mode: "bom" }) },
          { label: p.status === "Active" ? "Deactivate" : "Activate", icon: <PowerIcon className="size-4" />, onSelect: () => setToggle(p) },
        ]} />
      ),
    },
  ];

  return (
    <>
      <PageTitle title="Customer SKU Master" description="Common technical specifications for corrugated boxes — created once, used by every customer." actions={<Button onClick={() => set({ view: "new", mode: "" })}><PlusIcon /> Add Product</Button>} />
      <FilterBar onReset={reset}>
        <SearchBox value={values.q} onChange={(q) => set({ q })} placeholder="Search SKU code or product name" />
        <FilterField label="Product Type" className="min-w-36"><SelectBox value={values.category} onChange={(e) => set({ category: e.target.value })}><option value="">All</option><option>Corrugated Box</option><option>Corrugated Sheet</option><option>Other</option></SelectBox></FilterField>
        <FilterField label="Box Type"><SelectBox value={values.box} onChange={(e) => set({ box: e.target.value })}><option value="">All</option>{BOX_TYPES.map((b) => <option key={b}>{b}</option>)}</SelectBox></FilterField>
        <FilterField label="Number of Ply" className="min-w-32"><SelectBox value={values.ply} onChange={(e) => set({ ply: e.target.value })}><option value="">All</option><option value="3">3-Ply</option><option value="5">5-Ply</option></SelectBox></FilterField>
        <FilterField label="Flute Type" className="min-w-28"><SelectBox value={values.flute} onChange={(e) => set({ flute: e.target.value })}><option value="">All</option>{["A", "B", "C", "E", "BC", "EB"].map((f) => <option key={f}>{f}</option>)}</SelectBox></FilterField>
        <FilterField label="Printing" className="min-w-32"><SelectBox value={values.print} onChange={(e) => set({ print: e.target.value })}><option value="">All</option><option>Printed</option><option>Unprinted</option></SelectBox></FilterField>
        <FilterField label="Feasibility"><SelectBox value={values.feas} onChange={(e) => set({ feas: e.target.value })}><option value="">All</option><option>Pending Evaluation</option><option>Feasible</option><option>Not Feasible</option></SelectBox></FilterField>
        <FilterField label="Product Status" className="min-w-32"><SelectBox value={values.status} onChange={(e) => set({ status: e.target.value })}><option>Active</option><option>Inactive</option><option>All</option></SelectBox></FilterField>
      </FilterBar>
      <DataGrid rows={rows} columns={columns} rowKey={(p) => p.id} resetKey={resetKey} />
      <ConfirmDialog open={toggle !== null} onOpenChange={(o) => !o && setToggle(null)} title={toggle?.status === "Active" ? "Deactivate product?" : "Activate product?"} description="Inactive products are unavailable for new costings and purchase plans. BOM and customer associations are kept." confirmLabel={toggle?.status === "Active" ? "Deactivate" : "Activate"} onConfirm={() => { if (toggle) store.save("products", { ...toggle, status: toggle.status === "Active" ? "Inactive" : "Active" }); toast.success("Product status updated."); setToggle(null); }} />
    </>
  );
}

function ProductWorkspace({ id, mode, initialTab, onClose, onOpen }: { id?: string; mode: "create" | "edit" | "view"; initialTab?: Tab; onClose: () => void; onOpen: (id: string) => void }) {
  const store = useAppStore();
  const { products, materials, customers, boms } = store;
  const existing = id ? products.find((p) => p.id === id) : undefined;
  const [draft, setDraft] = useState<Product>(() =>
    existing
      ? structuredClone(existing)
      : {
          id: newId("p"), sku: `BOX-${String(products.length + 1).padStart(3, "0")}`, name: "", category: "Corrugated Box", boxType: BOX_TYPES[0]!, length: 0, breadth: 0, height: 0, uom: "mm", dimType: "Internal", ply: 3, flute: "B", joint: "Stitching",
          printing: { required: false, type: "No Print", method: "—", colours: 0, ink: "—" }, bursting: 0, ect: null, bct: null, feasibility: "Pending Evaluation", status: "Active", specRevision: "SR-01",
          layers: layersFor(3, "B", [], materials.find((m) => m.category === "Paper")?.id ?? ""),
        },
  );
  const [tab, setTab] = useState<Tab>(initialTab ?? "General Specifications");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [leave, setLeave] = useState(false);
  const readOnly = mode === "view";
  const isDirty = !readOnly && dirty(draft, existing ?? null);
  const upd = (c: Partial<Product>) => setDraft((d) => ({ ...d, ...c }));
  const paper = materials.filter((m) => m.category === "Paper" && m.status === "Active");
  const used = Boolean(existing) && (boms.some((b) => b.productId === existing?.id));
  const sheet = draft.length && draft.breadth && draft.height ? sheetSize(draft) : null;
  const bom = boms.find((b) => b.productId === draft.id && b.status === "Active");
  const linked = customers.filter((c) => c.products.some((m) => m.productId === draft.id));

  const setPly = (ply: 3 | 5) => upd({ ply, flute: FLUTES[ply][0]!, layers: layersFor(ply, FLUTES[ply][0]!, draft.layers, draft.layers[0]?.materialId ?? "") });
  const setFlute = (flute: string) => upd({ flute, layers: layersFor(draft.ply, flute, draft.layers, draft.layers[0]?.materialId ?? "") });

  const save = () => {
    const e: Record<string, string> = {};
    if (!draft.name.trim()) e.name = "Product name is mandatory.";
    if (!draft.sku.trim()) e.sku = "SKU code is mandatory.";
    else if (products.some((p) => p.sku.toLowerCase() === draft.sku.toLowerCase() && p.id !== draft.id)) e.sku = "SKU code must be unique.";
    for (const k of ["length", "breadth", "height"] as const) if (!(draft[k] > 0)) e[k] = "Must be greater than zero.";
    draft.layers.forEach((l) => { if (!l.materialId) e[`layer${l.seq}`] = "Select the raw material."; });
    setErrors(e);
    if (Object.keys(e).length) {
      toast.error("Fix the highlighted fields.");
      setTab(e.layer1 || Object.keys(e).some((k) => k.startsWith("layer")) ? "Paper Construction" : "General Specifications");
      return;
    }
    const specChanged = existing && (dirty([existing.length, existing.breadth, existing.height, existing.ply, existing.flute, existing.layers], [draft.length, draft.breadth, draft.height, draft.ply, draft.flute, draft.layers]));
    store.save("products", { ...draft, specRevision: specChanged ? `SR-${String(Number(draft.specRevision.split("-")[1] ?? 1) + 1).padStart(2, "0")}` : draft.specRevision });
    toast.success(specChanged ? "Product saved with a new specification revision. Finalized costings keep their original specification." : "Product saved.");
    onClose();
  };

  const dis = readOnly;
  const updPrint = (c: Partial<Product["printing"]>) => upd({ printing: { ...draft.printing, ...c } });

  return (
    <>
      <PageTitle title={`${draft.sku} · ${draft.name || "New product"}`} description={draft.length ? boxSpec(draft) : "Technical specification — no costs or selling prices are stored here."} actions={<><StatusPill status={draft.status} /><span className="text-muted-foreground text-xs">Spec rev. {draft.specRevision}</span>{readOnly && existing ? <Button size="sm" onClick={() => onOpen(existing.id)}><PencilIcon /> Edit</Button> : null}</>} />
      <button type="button" className="text-muted-foreground -mt-3 text-xs hover:underline" onClick={() => (isDirty ? setLeave(true) : onClose())}>← Return to product list</button>
      {used && !readOnly ? <Notice tone="warning">This product is referenced by BOMs/transactions. Significant specification changes create a new specification revision — historical costings are never silently modified.</Notice> : null}
      <Tabs tabs={TABS} value={tab} onChange={setTab} />

      {tab === "General Specifications" ? (
        <>
          <Section title="A · Product Identification" collapsible={false}>
            <Grid cols={4}>
              <Field label="SKU / Product Code" required error={errors.sku}><Input disabled={dis} value={draft.sku} onChange={(e) => upd({ sku: e.target.value.toUpperCase() })} /></Field>
              <Field label="Product / Item Name" required error={errors.name} className="sm:col-span-2"><Input disabled={dis} value={draft.name} onChange={(e) => upd({ name: e.target.value })} /></Field>
              <Field label="Product Category"><SelectBox disabled={dis} value={draft.category} onChange={(e) => upd({ category: e.target.value })}><option>Corrugated Box</option><option>Corrugated Sheet</option><option>Other</option></SelectBox></Field>
              <Field label="Box Type" required><SelectBox disabled={dis} value={draft.boxType} onChange={(e) => upd({ boxType: e.target.value })}>{BOX_TYPES.map((b) => <option key={b}>{b}</option>)}</SelectBox></Field>
              <ReadValue label="Finished Goods UOM" value="Boxes / Nos" />
              <Field label="Product Status"><label className="flex h-10 items-center gap-2 text-sm"><input type="checkbox" disabled={dis} checked={draft.status === "Active"} onChange={(e) => upd({ status: e.target.checked ? "Active" : "Inactive" })} /> {draft.status}</label></Field>
            </Grid>
            <p className="text-muted-foreground text-xs">Customer name, item codes and profit are not product fields — they live in the customer–product mapping.</p>
          </Section>
          <Section title="B · Box Dimensions" subtitle="Length × Breadth × Height" collapsible={false}>
            <Grid cols={4}>
              <Field label="Length (L)" required error={errors.length}><NumberInput disabled={dis} value={draft.length} onChange={(v) => upd({ length: v })} /></Field>
              <Field label="Breadth / Width (B)" required error={errors.breadth}><NumberInput disabled={dis} value={draft.breadth} onChange={(v) => upd({ breadth: v })} /></Field>
              <Field label="Height (H)" required error={errors.height}><NumberInput disabled={dis} value={draft.height} onChange={(v) => upd({ height: v })} /></Field>
              <Field label="Dimension UOM" required><SelectBox disabled={dis} value={draft.uom} onChange={(e) => upd({ uom: e.target.value as Product["uom"] })}><option value="mm">Millimetres (mm)</option><option value="cm">Centimetres (cm)</option><option value="inch">Inches (in)</option></SelectBox></Field>
              <Field label="Dimension Type"><SelectBox disabled={dis} value={draft.dimType} onChange={(e) => upd({ dimType: e.target.value as Product["dimType"] })}><option>Internal</option><option>External</option></SelectBox></Field>
              <ReadValue label="Manufacturing Blank Length" value={sheet ? num(sheet.length, 0) : "—"} unit="mm" align="right" />
              <ReadValue label="Manufacturing Blank Width" value={sheet ? num(sheet.width, 0) : "—"} unit="mm" align="right" />
              <ReadValue label="Manufacturing Blank Area" value={sheet ? num(sheet.area, 4) : "—"} unit="m²" align="right" />
            </Grid>
            <p className="text-muted-foreground text-xs">Blank outputs are calculated, not entered. <Illustrative /> Formulas await client validation; die-cut designs may need approved blank dimensions or drawings instead.</p>
          </Section>
          <Section title="C · Box Construction" collapsible={false}>
            <Grid cols={4}>
              <Field label="Number of Ply" required><SelectBox disabled={dis} value={draft.ply} onChange={(e) => setPly(Number(e.target.value) as 3 | 5)}><option value={3}>3-Ply (single wall)</option><option value={5}>5-Ply (double wall)</option></SelectBox></Field>
              <Field label="Flute Type / Combination" required><SelectBox disabled={dis} value={draft.flute} onChange={(e) => setFlute(e.target.value)}>{FLUTES[draft.ply].map((f) => <option key={f}>{f}</option>)}</SelectBox></Field>
              <ReadValue label="Board Type (suggested)" value={draft.ply === 3 ? "Single Wall" : "Double Wall"} />
              <Field label="Joint Type"><SelectBox disabled={dis} value={draft.joint} onChange={(e) => upd({ joint: e.target.value })}>{["Stitching", "Gluing", "Stitching + Gluing", "No Joint / Die-Cut Construction", "Other"].map((j) => <option key={j}>{j}</option>)}</SelectBox></Field>
            </Grid>
            {draft.joint.includes("Stitching") ? <Notice>Stitching selected — stitching parameters (stitch type, number of stitches) are maintained in Costing Parameters.</Notice> : null}
            {draft.joint.includes("Gluing") ? <Notice>Gluing selected — glue-joint width is configured in Costing Parameters.</Notice> : null}
            {draft.joint.startsWith("No Joint") ? <Notice>Die-cut construction — die-cutting information applies in manufacturing parameters.</Notice> : null}
          </Section>
        </>
      ) : null}

      {tab === "Paper Construction" ? (
        <>
          <Section title="D · Paper Layer Configuration" subtitle={`${draft.ply} layers — the table follows the selected ply count`} collapsible={false}>
            <MiniTable head={[{ label: "Seq" }, { label: "Layer" }, { label: "Raw Material" }, { label: "Paper Type" }, { label: "GSM", align: "right" }, { label: "BF", align: "right" }, { label: "Shade" }, { label: "Flute" }, { label: "Width (cm)", align: "right" }]}>
              {draft.layers.map((l) => {
                const m = materials.find((x) => x.id === l.materialId);
                const pool = paper.filter((x) => x.paperType.includes("Fluting") === l.isFluting);
                return (
                  <tr key={l.seq}>
                    <td>{l.seq}</td><td className="font-medium">{l.name}</td>
                    <td className="min-w-56"><SelectBox className="h-9" disabled={dis} value={l.materialId} aria-invalid={Boolean(errors[`layer${l.seq}`])} onChange={(e) => upd({ layers: draft.layers.map((x) => (x.seq === l.seq ? { ...x, materialId: e.target.value } : x)) })}><option value="">Select material…</option>{pool.map((x) => <option key={x.id} value={x.id}>{x.code} · {x.gsm}/{x.bf} · {x.shade} · {x.width} cm</option>)}</SelectBox>{errors[`layer${l.seq}`] ? <p className="text-destructive text-xs">{errors[`layer${l.seq}`]}</p> : null}</td>
                    <td>{m?.paperType}</td><td className="text-right tabular-nums">{m?.gsm}</td><td className="text-right tabular-nums">{m?.bf}</td><td>{m?.shade}</td><td>{l.flute ?? "—"}</td><td className="text-right tabular-nums">{m?.width}</td>
                  </tr>
                );
              })}
            </MiniTable>
            <p className="text-muted-foreground text-xs">Selecting a raw material fills GSM, BF, shade and width from the Raw Material Master — values are never typed twice and cannot contradict the material.</p>
          </Section>
          <Section title="G · Manufacturing Allowances" subtitle="Defaults come from Costing Parameters" collapsible={false} right={<Illustrative>Configured defaults</Illustrative>}>
            <Grid cols={4}>
              <ReadValue label="Joint Allowance" value="50" unit="mm" align="right" />
              <ReadValue label="Trimming Allowance" value="10" unit="mm" align="right" />
              <ReadValue label="Flap Allowance" value={draft.boxType.startsWith("Die-Cut") ? "n/a" : "B ÷ 2 per flap"} />
              <ReadValue label="Die-Cut Allowance" value={draft.boxType.startsWith("Die-Cut") ? "From parameters" : "n/a"} />
              <ReadValue label="Corrugation Wastage" value="5" unit="%" align="right" />
              <ReadValue label="Printing Wastage" value={draft.printing.required ? "2" : "n/a"} unit={draft.printing.required ? "%" : ""} align="right" />
            </Grid>
          </Section>
        </>
      ) : null}

      {tab === "Printing & Quality" ? (
        <>
          <Section title="E · Printing Specifications" collapsible={false}>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" disabled={dis} checked={draft.printing.required} onChange={(e) => updPrint(e.target.checked ? { required: true, type: "Single Colour", method: "Flexographic Printing", colours: 1, ink: "Black" } : { required: false, type: "No Print", method: "—", colours: 0, ink: "—" })} /> Printing required</label>
            {draft.printing.required ? (
              <Grid cols={4}>
                <Field label="Print Type"><SelectBox disabled={dis} value={draft.printing.type} onChange={(e) => updPrint({ type: e.target.value })}>{["Single Colour", "Two Colour", "Multi Colour", "Other"].map((t) => <option key={t}>{t}</option>)}</SelectBox></Field>
                <Field label="Printing Method"><SelectBox disabled={dis} value={draft.printing.method} onChange={(e) => updPrint({ method: e.target.value })}>{["Flexographic Printing", "Offset Printing with Lamination", "Other"].map((t) => <option key={t}>{t}</option>)}</SelectBox></Field>
                <Field label="Number of Print Colours"><NumberInput disabled={dis} min={1} step="1" value={draft.printing.colours} onChange={(v) => updPrint({ colours: v })} /></Field>
                <Field label="Print Ink Colour"><Input disabled={dis} value={draft.printing.ink} onChange={(e) => updPrint({ ink: e.target.value })} /></Field>
              </Grid>
            ) : <p className="text-muted-foreground text-sm">Print Type: No Print. Printing charges are not applied.</p>}
          </Section>
          <Section title="F · Quality & Feasibility" subtitle="Bursting, ECT and BCT are distinct parameters" collapsible={false}>
            <Grid cols={4}>
              <Field label="Required Bursting Strength of Board (kg/cm²)"><NumberInput disabled={dis} value={draft.bursting} onChange={(v) => upd({ bursting: v })} /></Field>
              <Field label="Required ECT (optional)"><NumberInput disabled={dis} value={draft.ect ?? Number.NaN} onChange={(v) => upd({ ect: Number.isNaN(v) ? null : v })} /></Field>
              <Field label="Required BCT (optional)"><NumberInput disabled={dis} value={draft.bct ?? Number.NaN} onChange={(v) => upd({ bct: Number.isNaN(v) ? null : v })} /></Field>
              <Field label="Feasibility Status" required><SelectBox disabled={dis} value={draft.feasibility} onChange={(e) => upd({ feasibility: e.target.value as Product["feasibility"] })}><option>Pending Evaluation</option><option>Feasible</option><option>Not Feasible</option></SelectBox></Field>
            </Grid>
            <p className="text-muted-foreground text-xs">Feasibility is never set automatically from GSM/BF entries — it follows approved manufacturing and quality rules.</p>
          </Section>
        </>
      ) : null}

      {tab === "BOM & Customers" ? (
        <>
          <Section title="H · Linked Product BOM" subtitle="Read-only — BOMs are maintained in Paper Master & BOM" collapsible={false} right={<Button asChild size="sm" variant="outline"><Link href={`${ROUTES.RAW_MATERIALS}?tab=Product+BOM`}>Manage BOM</Link></Button>}>
            {bom ? (
              <>
                <Grid cols={4}><ReadValue label="BOM Number" value={bom.no} /><ReadValue label="BOM Version" value={bom.version} /><ReadValue label="Status" value={bom.status} /><ReadValue label="Total Paper / Box" value={kg(bom.lines.reduce((s, l) => s + l.qty, 0))} align="right" /></Grid>
                <MiniTable head={[{ label: "Layer / Component" }, { label: "Material" }, { label: "Specification" }, { label: "Quantity per Box", align: "right" }]}>
                  {bom.lines.map((l, i) => { const m = materials.find((x) => x.id === l.materialId); return <tr key={i}><td>{l.layer}</td><td>{m?.code}</td><td className="text-xs">{m?.gsm}/{m?.bf} · {m?.shade} · {m?.width} cm</td><td className="text-right tabular-nums">{kg(l.qty)}</td></tr>; })}
                </MiniTable>
              </>
            ) : <Notice>No active BOM is configured for this product yet.</Notice>}
          </Section>
          <Section title="I · Associated Customers" subtitle="Read-only — associations are added in Customer Master" collapsible={false}>
            {linked.length === 0 ? <p className="text-muted-foreground text-sm">No customers use this SKU yet.</p> : (
              <MiniTable head={[{ label: "Customer Code" }, { label: "Customer" }, { label: "Customer Item Code" }, { label: "Profit Type" }, { label: "Profit", align: "right" }, { label: "Status" }, { label: "" }]}>
                {linked.map((c) => { const m = c.products.find((x) => x.productId === draft.id)!; return <tr key={c.id}><td>{c.code}</td><td>{c.name}</td><td>{m.customerItemCode}</td><td>{m.profitType}</td><td className="text-right tabular-nums">{profitLabel(m.profitType, m.profitValue)}</td><td><StatusPill status={m.status} /></td><td><Button asChild size="sm" variant="ghost"><Link href={`${ROUTES.CUSTOMERS}?view=${c.id}`}>View Customer</Link></Button></td></tr>; })}
              </MiniTable>
            )}
            <p className="text-muted-foreground text-xs">The dimensions, GSM, BF, construction and BOM are common across all of these customers.</p>
          </Section>
        </>
      ) : null}

      {!readOnly ? (
        <StickyBar>
          <Button variant="outline" onClick={() => (isDirty ? setLeave(true) : onClose())}>Cancel</Button>
          <Button onClick={save}><SaveIcon /> Save Product</Button>
        </StickyBar>
      ) : null}
      <ConfirmDialog open={leave} onOpenChange={setLeave} title="Discard unsaved changes?" description="You have unsaved product changes. Leaving now will discard them." confirmLabel="Discard" variant="destructive" onConfirm={onClose} />
    </>
  );
}
