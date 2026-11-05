"use client";

import { CopyIcon, EyeIcon, PencilIcon, PlusIcon, PowerIcon, SaveIcon, Trash2Icon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { DataGrid, Field, FilterBar, FilterField, Grid, MiniTable, Notice, NumberInput, PageTitle, ReadValue, SearchBox, Section, SelectBox, StatusPill, StickyBar, Tabs, type Column } from "@/components/mfg/kit";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

import { boxSpec } from "../calc";
import { dmy, kg, todayIso } from "../format";
import { newId, nextNumber, useAppStore } from "../store";
import { useFilters } from "../use-filters";
import type { Bom, BomLine, RawMaterial } from "../types";
import { dirty, RowMenu } from "./common";

const PAGE_TABS = ["Raw Materials", "Product BOM"] as const;
type PageTab = (typeof PAGE_TABS)[number];
const BOM_TABS = ["BOM Header", "Paper Layers", "Additional Components", "Material Summary", "Revisions"] as const;
type BomTab = (typeof BOM_TABS)[number];
const COMPONENT_TYPES = ["Inner Partition", "Corrugated Divider", "Pad", "Insert", "Adhesive / Glue", "Stitching Wire", "Other Applicable Component"];
const REVISION_REASONS = ["Paper Grade Change", "Material Consumption Correction", "Product Specification Update", "Alternative Material Configuration", "Other"];

export function MaterialBomMaster() {
  const { values, set } = useFilters({ tab: "Raw Materials", view: "" });
  const tab = (PAGE_TABS.find((t) => t === values.tab) ?? "Raw Materials") as PageTab;

  if (values.view.startsWith("m:")) return <MaterialWorkspace key={values.view} id={values.view === "m:new" ? undefined : values.view.slice(2)} mode={values.view.endsWith(":edit") || values.view === "m:new" ? (values.view === "m:new" ? "create" : "edit") : "view"} onClose={() => set({ view: "" })} onEdit={(id) => set({ view: `m:${id}:edit` })} />;
  if (values.view.startsWith("b:")) return <BomWorkspace key={values.view} id={values.view === "b:new" ? undefined : values.view.slice(2).replace(":edit", "")} mode={values.view === "b:new" ? "create" : values.view.endsWith(":edit") ? "edit" : "view"} onClose={() => set({ view: "" })} onEdit={(id) => set({ view: `b:${id}:edit` })} onOpen={(id) => set({ view: `b:${id}` })} />;

  return (
    <>
      <PageTitle
        title="Paper Master & Product BOM"
        description="Common paper materials and the per-box material consumption of each product — both feed Costing and Purchase Planning."
        actions={
          tab === "Raw Materials" ? (
            <Button onClick={() => set({ view: "m:new" })}><PlusIcon /> Add Raw Material</Button>
          ) : (
            <Button onClick={() => set({ view: "b:new" })}><PlusIcon /> Create Product BOM</Button>
          )
        }
      />
      <Tabs tabs={PAGE_TABS} value={tab} onChange={(t) => set({ tab: t })} />
      {tab === "Raw Materials" ? <MaterialList onOpen={(v) => set({ view: v })} /> : <BomList onOpen={(v) => set({ view: v })} />}
    </>
  );
}

/* ------------------------------------------------------------ raw materials */

function MaterialList({ onOpen }: { onOpen: (view: string) => void }) {
  const store = useAppStore();
  const { materials, boms } = store;
  const { values, set, reset, resetKey } = useFilters({ q: "", cat: "", ptype: "", gsm: "", bf: "", shade: "", width: "", status: "Active" });
  const [toggle, setToggle] = useState<RawMaterial | null>(null);

  const rows = materials.filter((m) => {
    const q = values.q.toLowerCase();
    return (
      (!q || [m.code, m.name, m.erpCode].some((t) => t.toLowerCase().includes(q))) && (!values.cat || m.category === values.cat) && (!values.ptype || m.paperType === values.ptype) &&
      (!values.gsm || (m.category === "Paper" && String(m.gsm) === values.gsm)) && (!values.bf || (m.category === "Paper" && String(m.bf) === values.bf)) &&
      (!values.shade || m.shade === values.shade) && (!values.width || String(m.width) === values.width) && (!values.status || values.status === "All" || m.status === values.status)
    );
  });
  const usedIn = (m: RawMaterial) => new Set(boms.filter((b) => b.lines.some((l) => l.materialId === m.id)).map((b) => b.productId)).size;

  const columns: Column<RawMaterial>[] = [
    { key: "sn", header: "S.No.", render: (_, i) => i + 1 },
    { key: "code", header: "Material Code", sort: (m) => m.code, render: (m) => <button className="text-primary font-semibold hover:underline" onClick={() => onOpen(`m:${m.id}`)}>{m.code}</button> },
    { key: "erp", header: "ERP Material Code", render: (m) => m.erpCode },
    { key: "name", header: "Material Name", render: (m) => m.name },
    { key: "cat", header: "Category", render: (m) => m.category },
    { key: "pt", header: "Paper Type", render: (m) => m.paperType },
    { key: "gsm", header: "GSM", align: "right", sort: (m) => m.gsm, render: (m) => (m.category === "Paper" ? m.gsm : "—") },
    { key: "bf", header: "BF", align: "right", render: (m) => (m.category === "Paper" ? m.bf : "—") },
    { key: "sh", header: "Shade", render: (m) => m.shade },
    { key: "w", header: "Width / Deckle", align: "right", render: (m) => (m.width ? `${m.width} cm` : "—") },
    { key: "uom", header: "UOM", render: (m) => m.uom },
    { key: "used", header: "Used in Products", align: "right", render: (m) => usedIn(m) },
    { key: "st", header: "Status", render: (m) => <StatusPill status={m.status} /> },
    { key: "act", header: "Actions", render: (m) => <RowMenu label={`Actions for ${m.code}`} items={[
      { label: "View", icon: <EyeIcon className="size-4" />, onSelect: () => onOpen(`m:${m.id}`) },
      { label: "Edit", icon: <PencilIcon className="size-4" />, onSelect: () => onOpen(`m:${m.id}:edit`) },
      { label: m.status === "Active" ? "Deactivate" : "Activate", icon: <PowerIcon className="size-4" />, onSelect: () => setToggle(m) },
    ]} /> },
  ];

  return (
    <>
      <FilterBar onReset={reset}>
        <SearchBox value={values.q} onChange={(q) => set({ q })} placeholder="Search material code, name or ERP code" />
        <FilterField label="Category" className="min-w-32"><SelectBox value={values.cat} onChange={(e) => set({ cat: e.target.value })}><option value="">All</option><option>Paper</option><option>Adhesive</option><option>Other</option></SelectBox></FilterField>
        <FilterField label="Paper Type"><SelectBox value={values.ptype} onChange={(e) => set({ ptype: e.target.value })}><option value="">All</option>{[...new Set(materials.filter((m) => m.category === "Paper").map((m) => m.paperType))].map((t) => <option key={t}>{t}</option>)}</SelectBox></FilterField>
        <FilterField label="GSM" className="min-w-28"><Input type="number" value={values.gsm} onChange={(e) => set({ gsm: e.target.value })} /></FilterField>
        <FilterField label="BF" className="min-w-24"><Input type="number" value={values.bf} onChange={(e) => set({ bf: e.target.value })} /></FilterField>
        <FilterField label="Shade" className="min-w-32"><SelectBox value={values.shade} onChange={(e) => set({ shade: e.target.value })}><option value="">All</option><option>Natural</option><option>White</option></SelectBox></FilterField>
        <FilterField label="Width (cm)" className="min-w-28"><Input type="number" value={values.width} onChange={(e) => set({ width: e.target.value })} /></FilterField>
        <FilterField label="Status" className="min-w-32"><SelectBox value={values.status} onChange={(e) => set({ status: e.target.value })}><option>Active</option><option>Inactive</option><option>All</option></SelectBox></FilterField>
      </FilterBar>
      <p className="text-muted-foreground text-xs">GSM, BF, shade and width filters apply to paper materials only. A 182 cm and a 185 cm reel are different materials — never treated as identical stock.</p>
      <DataGrid rows={rows} columns={columns} rowKey={(m) => m.id} resetKey={resetKey} />
      <ConfirmDialog open={toggle !== null} onOpenChange={(o) => !o && setToggle(null)} title={toggle?.status === "Active" ? "Deactivate material?" : "Activate material?"} description="Inactive materials are not available for new BOM selections. Historical transactions keep their references." confirmLabel="Confirm" onConfirm={() => { if (toggle) store.save("materials", { ...toggle, status: toggle.status === "Active" ? "Inactive" : "Active" }); toast.success("Material status updated."); setToggle(null); }} />
    </>
  );
}

function MaterialWorkspace({ id, mode, onClose, onEdit }: { id?: string; mode: "create" | "edit" | "view"; onClose: () => void; onEdit: (id: string) => void }) {
  const store = useAppStore();
  const { materials, boms, products } = store;
  const cleanId = id?.replace(":edit", "");
  const existing = cleanId ? materials.find((m) => m.id === cleanId) : undefined;
  const [draft, setDraft] = useState<RawMaterial>(() => existing ? structuredClone(existing) : { id: newId("rm"), code: nextNumber("RM", materials.map((m) => m.code), 3).replace(/-\d{4}-/, "-"), erpCode: "", name: "", category: "Paper", paperType: "Kraft Liner", gsm: 0, bf: 0, shade: "Natural", width: 0, form: "Reel", uom: "kg", status: "Active" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [leave, setLeave] = useState(false);
  const readOnly = mode === "view";
  const isDirty = !readOnly && dirty(draft, existing ?? null);
  const upd = (c: Partial<RawMaterial>) => setDraft((d) => ({ ...d, ...c }));
  const isPaper = draft.category === "Paper";
  const generated = isPaper && draft.gsm && draft.bf ? `${draft.paperType} – ${draft.gsm} GSM – ${draft.bf} BF – ${draft.shade} – ${draft.width} cm` : draft.name;
  const usage = boms.filter((b) => b.lines.some((l) => l.materialId === draft.id));

  const save = () => {
    const e: Record<string, string> = {};
    if (!(draft.name || generated).trim()) e.name = "Material name is mandatory.";
    if (isPaper && !(draft.gsm > 0)) e.gsm = "GSM must be greater than zero.";
    if (isPaper && !(draft.bf > 0)) e.bf = "BF must be greater than zero.";
    if (isPaper && !(draft.width > 0)) e.width = "Enter the reel / deckle width.";
    if (draft.erpCode && materials.some((m) => m.erpCode === draft.erpCode && m.id !== draft.id)) e.erp = "ERP material code is already mapped to another material.";
    setErrors(e);
    if (Object.keys(e).length) return toast.error("Fix the highlighted fields.");
    store.save("materials", { ...draft, name: isPaper ? generated : draft.name });
    toast.success("Raw material saved.");
    onClose();
  };

  return (
    <>
      <PageTitle title={`${draft.code} · ${isPaper ? generated || "New material" : draft.name || "New material"}`} description="Material identity and paper specification — no prices or stock balances are kept here." actions={<><StatusPill status={draft.status} />{readOnly && existing ? <Button size="sm" onClick={() => onEdit(existing.id)}><PencilIcon /> Edit</Button> : null}</>} />
      <button type="button" className="text-muted-foreground -mt-3 text-xs hover:underline" onClick={() => (isDirty ? setLeave(true) : onClose())}>← Return to material list</button>
      <Section title="A · Material Identification" collapsible={false}>
        <Grid cols={4}>
          <ReadValue label="Raw Material Code" value={draft.code} />
          <Field label="ERP Material Code" hint="Used to match ERP / stock-file rows" error={errors.erp}><Input disabled={readOnly} value={draft.erpCode} onChange={(e) => upd({ erpCode: e.target.value })} /></Field>
          <Field label="Material Category" required><SelectBox disabled={readOnly} value={draft.category} onChange={(e) => upd({ category: e.target.value as RawMaterial["category"] })}><option>Paper</option><option>Adhesive</option><option>Other</option></SelectBox></Field>
          <Field label="Status"><label className="flex h-10 items-center gap-2 text-sm"><input type="checkbox" disabled={readOnly} checked={draft.status === "Active"} onChange={(e) => upd({ status: e.target.checked ? "Active" : "Inactive" })} /> {draft.status}</label></Field>
          <Field label="Material Name" required error={errors.name} className="sm:col-span-2" hint={isPaper ? "Auto-generated from the paper attributes below" : undefined}><Input disabled={readOnly || isPaper} value={isPaper ? generated : draft.name} onChange={(e) => upd({ name: e.target.value })} /></Field>
          <Field label="Base UOM"><SelectBox disabled={readOnly} value={draft.uom} onChange={(e) => upd({ uom: e.target.value })}><option>kg</option><option>tonne</option><option>Nos</option></SelectBox></Field>
        </Grid>
      </Section>
      {isPaper ? (
        <Section title="B · Paper Specifications" subtitle="Kept as separate fields — the name is only a display label" collapsible={false}>
          <Grid cols={4}>
            <Field label="Paper Type / Grade" required><SelectBox disabled={readOnly} value={draft.paperType} onChange={(e) => upd({ paperType: e.target.value })}>{["Kraft Liner", "Kraft Fluting", "White Top Kraft", "Test Liner", "Recycled Kraft", "Other"].map((t) => <option key={t}>{t}</option>)}</SelectBox></Field>
            <Field label="GSM" required error={errors.gsm}><NumberInput disabled={readOnly} value={draft.gsm} onChange={(v) => upd({ gsm: v })} /></Field>
            <Field label="BF" required error={errors.bf}><NumberInput disabled={readOnly} value={draft.bf} onChange={(v) => upd({ bf: v })} /></Field>
            <Field label="Paper Shade"><SelectBox disabled={readOnly} value={draft.shade} onChange={(e) => upd({ shade: e.target.value })}><option>Natural</option><option>White</option><option>Other</option></SelectBox></Field>
            <Field label="Reel / Deckle Width (cm)" required error={errors.width}><NumberInput disabled={readOnly} value={draft.width} onChange={(v) => upd({ width: v })} /></Field>
            <Field label="Paper Form"><SelectBox disabled={readOnly} value={draft.form} onChange={(e) => upd({ form: e.target.value as RawMaterial["form"] })}><option>Reel</option><option>Sheet</option></SelectBox></Field>
          </Grid>
        </Section>
      ) : null}
      <Section title="D · Material Usage / Linked Products" subtitle="Read-only — shows the impact of changing or deactivating this material" collapsible={false}>
        {usage.length === 0 ? <p className="text-muted-foreground text-sm">Not used in any BOM.</p> : (
          <MiniTable head={[{ label: "SKU" }, { label: "Product" }, { label: "BOM" }, { label: "Version" }, { label: "Layer(s)" }, { label: "Qty / Box", align: "right" }, { label: "Status" }]}>
            {usage.map((b) => { const p = products.find((x) => x.id === b.productId); const lines = b.lines.filter((l) => l.materialId === draft.id); return <tr key={b.id}><td>{p?.sku}</td><td>{p?.name}</td><td>{b.no}</td><td>{b.version}</td><td>{lines.map((l) => l.layer).join(", ")}</td><td className="text-right tabular-nums">{kg(lines.reduce((s, l) => s + l.qty, 0))}</td><td><StatusPill status={b.status} /></td></tr>; })}
          </MiniTable>
        )}
      </Section>
      {!readOnly ? <StickyBar><Button variant="outline" onClick={() => (isDirty ? setLeave(true) : onClose())}>Cancel</Button><Button onClick={save}><SaveIcon /> Save Material</Button></StickyBar> : null}
      <ConfirmDialog open={leave} onOpenChange={setLeave} title="Discard unsaved changes?" description="You have unsaved changes." confirmLabel="Discard" variant="destructive" onConfirm={onClose} />
    </>
  );
}

/* --------------------------------------------------------------------- BOM */

function BomList({ onOpen }: { onOpen: (view: string) => void }) {
  const store = useAppStore();
  const { boms, products, materials } = store;
  const { values, set, reset, resetKey } = useFilters({ bq: "", bproduct: "", bbox: "", bply: "", bstatus: "" });
  const rows = boms.filter((b) => {
    const p = products.find((x) => x.id === b.productId);
    const q = values.bq.toLowerCase();
    return (!q || [b.no, p?.sku, p?.name].some((t) => t?.toLowerCase().includes(q))) && (!values.bproduct || b.productId === values.bproduct) && (!values.bbox || p?.boxType === values.bbox) && (!values.bply || String(p?.ply) === values.bply) && (!values.bstatus || b.status === values.bstatus);
  });
  const columns: Column<Bom>[] = [
    { key: "sn", header: "S.No.", render: (_, i) => i + 1 },
    { key: "no", header: "BOM Number", sort: (b) => b.no, render: (b) => <button className="text-primary font-semibold hover:underline" onClick={() => onOpen(`b:${b.id}`)}>{b.no}</button> },
    { key: "sku", header: "SKU", render: (b) => products.find((p) => p.id === b.productId)?.sku },
    { key: "pn", header: "Product Name", render: (b) => products.find((p) => p.id === b.productId)?.name },
    { key: "spec", header: "Box Specification", render: (b) => { const p = products.find((x) => x.id === b.productId); return <span className="text-xs">{p ? boxSpec(p) : ""}</span>; } },
    { key: "v", header: "BOM Version", render: (b) => b.version },
    { key: "basis", header: "BOM Basis", render: () => "One finished box" },
    { key: "n", header: "Material Lines", align: "right", render: (b) => b.lines.length },
    { key: "tw", header: "Total Paper / Box", align: "right", render: (b) => kg(b.lines.reduce((s, l) => s + l.qty, 0)) },
    { key: "st", header: "BOM Status", render: (b) => <StatusPill status={b.status} /> },
    { key: "up", header: "Last Updated", render: (b) => dmy(b.effectiveFrom) },
    { key: "act", header: "Actions", render: (b) => <RowMenu label={`Actions for ${b.no}`} items={[
      { label: "View", icon: <EyeIcon className="size-4" />, onSelect: () => onOpen(`b:${b.id}`) },
      ...(b.status === "Draft" ? [{ label: "Edit", icon: <PencilIcon className="size-4" />, onSelect: () => onOpen(`b:${b.id}:edit`) }] : []),
      { label: "Create Revision", icon: <CopyIcon className="size-4" />, onSelect: () => { const rev = reviseBom(b, boms, materials.length > 0); store.save("boms", rev); toast.success(`${rev.no} (${rev.version}) created as a draft revision.`); onOpen(`b:${rev.id}:edit`); } },
    ]} /> },
  ];
  return (
    <>
      <FilterBar onReset={reset}>
        <SearchBox value={values.bq} onChange={(q) => set({ bq: q })} placeholder="Search BOM no., SKU or product name" />
        <FilterField label="Product / SKU"><SelectBox value={values.bproduct} onChange={(e) => set({ bproduct: e.target.value })}><option value="">All</option>{products.map((p) => <option key={p.id} value={p.id}>{p.sku}</option>)}</SelectBox></FilterField>
        <FilterField label="Number of Ply" className="min-w-32"><SelectBox value={values.bply} onChange={(e) => set({ bply: e.target.value })}><option value="">All</option><option value="3">3-Ply</option><option value="5">5-Ply</option></SelectBox></FilterField>
        <FilterField label="BOM Status" className="min-w-32"><SelectBox value={values.bstatus} onChange={(e) => set({ bstatus: e.target.value })}><option value="">All</option><option>Draft</option><option>Active</option><option>Inactive</option></SelectBox></FilterField>
      </FilterBar>
      <DataGrid rows={rows} columns={columns} rowKey={(b) => b.id} resetKey={resetKey} />
    </>
  );
}

function reviseBom(b: Bom, all: Bom[], _ok: boolean): Bom {
  const versions = all.filter((x) => x.productId === b.productId).length;
  return { ...structuredClone(b), id: newId("b"), no: nextNumber("BOM", all.map((x) => x.no), 3), version: `V${versions + 1}`, status: "Draft", effectiveFrom: todayIso(), revisionReason: "" };
}

function BomWorkspace({ id, mode, onClose, onEdit, onOpen }: { id?: string; mode: "create" | "edit" | "view"; onClose: () => void; onEdit: (id: string) => void; onOpen: (id: string) => void }) {
  const store = useAppStore();
  const { boms, products, materials } = store;
  const existing = id ? boms.find((b) => b.id === id) : undefined;
  const [draft, setDraft] = useState<Bom>(() => existing ? structuredClone(existing) : { id: newId("b"), no: nextNumber("BOM", boms.map((b) => b.no), 3), productId: "", version: "V1", effectiveFrom: todayIso(), status: "Draft", basis: "Net Consumption", quantityMethod: "Manually Maintained", lines: [], revisionReason: "" });
  const [tab, setTab] = useState<BomTab>("BOM Header");
  const [sample, setSample] = useState(10000);
  const [leave, setLeave] = useState(false);
  const [activate, setActivate] = useState(false);
  const readOnly = mode === "view" || draft.status !== "Draft";
  const isDirty = !readOnly && dirty(draft, existing ?? null);
  const product = products.find((p) => p.id === draft.productId);
  const paper = materials.filter((m) => m.category === "Paper" && m.status === "Active");
  const layerLines = draft.lines.filter((l) => !l.component);
  const componentLines = draft.lines.filter((l) => l.component);
  const total = draft.lines.reduce((s, l) => s + l.qty, 0);
  const upd = (c: Partial<Bom>) => setDraft((d) => ({ ...d, ...c }));
  const mat = (mid: string) => materials.find((m) => m.id === mid);

  const selectProduct = (productId: string) => {
    const p = products.find((x) => x.id === productId);
    upd({ productId, lines: p ? p.layers.map((l) => ({ layer: l.name, materialId: l.materialId, qty: 0 })) : [] });
  };
  const setLine = (index: number, c: Partial<BomLine>) => upd({ lines: draft.lines.map((l, i) => (i === index ? { ...l, ...c } : l)) });

  const consolidated = [...draft.lines.reduce((m, l) => { const e = m.get(l.materialId) ?? { used: [] as string[], qty: 0 }; e.used.push(l.layer); e.qty += l.qty; return m.set(l.materialId, e); }, new Map<string, { used: string[]; qty: number }>()).entries()];

  const problems = () => {
    const e: string[] = [];
    if (!draft.productId) e.push("Select a product / SKU.");
    if (product && layerLines.length !== product.layers.length) e.push("The BOM must contain every paper layer of the product construction.");
    if (layerLines.some((l) => !(l.qty > 0))) e.push("Quantity per box must be greater than zero for every layer.");
    if (layerLines.some((l) => !l.materialId)) e.push("Select a raw material for every layer.");
    if (componentLines.some((l) => !l.materialId || !(l.qty > 0))) e.push("Additional components need a material and a positive quantity.");
    return e;
  };

  const saveDraft = () => {
    if (!draft.productId) return toast.error("Select a product / SKU.");
    store.save("boms", { ...draft, status: "Draft" });
    toast.success("BOM draft saved.");
    onClose();
  };
  const doActivate = () => {
    const e = problems();
    if (e.length) {
      toast.error(e[0]!);
      return;
    }
    // never leave two active versions for the same product
    boms.filter((b) => b.productId === draft.productId && b.status === "Active" && b.id !== draft.id).forEach((b) => store.save("boms", { ...b, status: "Inactive" }));
    store.save("boms", { ...draft, status: "Active" });
    toast.success(`${draft.no} is now the active BOM. Previous versions are kept for history.`);
    onClose();
  };
  const siblings = boms.filter((b) => b.productId === draft.productId);

  return (
    <>
      <PageTitle title={`${draft.no} · ${product?.sku ?? "New BOM"}`} description={product ? `${product.name} · ${boxSpec(product)}` : "Select a product to generate its paper layers."} actions={<><StatusPill status={draft.status} /><span className="text-muted-foreground text-xs">Version {draft.version}</span>{(mode === "view" && draft.status === "Draft") ? <Button size="sm" onClick={() => onEdit(draft.id)}><PencilIcon /> Edit</Button> : null}</>} />
      <button type="button" className="text-muted-foreground -mt-3 text-xs hover:underline" onClick={() => (isDirty ? setLeave(true) : onClose())}>← Return to BOM list</button>
      {draft.status !== "Draft" ? <Notice>Active and inactive BOMs are read-only. Use “Create Revision” to prepare a new version — completed plans and finalized costings keep the version they used.</Notice> : null}
      <Tabs tabs={BOM_TABS} value={tab} onChange={setTab} />

      {tab === "BOM Header" ? (
        <Section title="A · BOM Header" collapsible={false}>
          <Grid cols={4}>
            <ReadValue label="BOM Number" value={draft.no} />
            <ReadValue label="BOM Version" value={draft.version} />
            <Field label="Product / SKU" required><SelectBox disabled={readOnly || Boolean(existing)} value={draft.productId} onChange={(e) => selectProduct(e.target.value)}><option value="">Select product…</option>{products.filter((p) => p.status === "Active").map((p) => <option key={p.id} value={p.id}>{p.sku} – {p.name}</option>)}</SelectBox></Field>
            <Field label="BOM Effective From"><Input type="date" disabled={readOnly} value={draft.effectiveFrom} onChange={(e) => upd({ effectiveFrom: e.target.value })} /></Field>
            <ReadValue label="Box Type" value={product?.boxType ?? "—"} className="sm:col-span-2" />
            <ReadValue label="Dimensions" value={product ? `${product.length} × ${product.breadth} × ${product.height} ${product.uom}` : "—"} />
            <ReadValue label="Ply / Flute" value={product ? `${product.ply}-Ply / ${product.flute}` : "—"} />
            <ReadValue label="BOM Basis" value="One finished box" />
            <Field label="Quantity Method" hint="Client has not confirmed which method applies"><SelectBox disabled={readOnly} value={draft.quantityMethod} onChange={(e) => upd({ quantityMethod: e.target.value as Bom["quantityMethod"] })}><option>Manually Maintained</option><option>Calculation-Based</option></SelectBox></Field>
            <Field label="Consumption Basis" hint="Must match Costing and Purchase Planning — avoids double-counted wastage"><SelectBox disabled={readOnly} value={draft.basis} onChange={(e) => upd({ basis: e.target.value as Bom["basis"] })}><option>Net Consumption</option><option>Wastage-Inclusive</option></SelectBox></Field>
            <ReadValue label="BOM Status" value={draft.status} />
          </Grid>
        </Section>
      ) : null}

      {tab === "Paper Layers" ? (
        <Section title="B · Paper Layer BOM" subtitle="Layer positions follow the product — the same material may appear in several layers" collapsible={false}>
          {!product ? <Notice>Select a product in the BOM Header first.</Notice> : (
            <MiniTable head={[{ label: "Layer" }, { label: "Raw Material" }, { label: "Paper Type" }, { label: "GSM / BF", align: "right" }, { label: "Shade" }, { label: "Width" }, { label: "Qty per Box (kg)", align: "right" }]} footer={<tr><td colSpan={6}>Total paper per box</td><td className="text-right tabular-nums">{kg(layerLines.reduce((s, l) => s + l.qty, 0))}</td></tr>}>
              {draft.lines.map((l, i) => {
                if (l.component) return null;
                const m = mat(l.materialId);
                const isFl = product.layers.find((x) => x.name === l.layer)?.isFluting ?? false;
                return (
                  <tr key={i}>
                    <td className="font-medium">{l.layer}</td>
                    <td className="min-w-52"><SelectBox className="h-9" disabled={readOnly} value={l.materialId} onChange={(e) => setLine(i, { materialId: e.target.value })}>{paper.filter((x) => x.paperType.includes("Fluting") === isFl).map((x) => <option key={x.id} value={x.id}>{x.code} · {x.gsm}/{x.bf} · {x.width} cm</option>)}</SelectBox></td>
                    <td>{m?.paperType}</td><td className="text-right tabular-nums">{m?.gsm} / {m?.bf}</td><td>{m?.shade}</td><td>{m?.width} cm</td>
                    <td><NumberInput className="h-9 w-28" disabled={readOnly} step="0.001" value={l.qty} onChange={(v) => setLine(i, { qty: v })} /></td>
                  </tr>
                );
              })}
            </MiniTable>
          )}
        </Section>
      ) : null}

      {tab === "Additional Components" ? (
        <Section title="D · Additional BOM Components" subtitle="Only when the product needs them — never costed twice in an accessory section" collapsible={false} right={!readOnly ? <Button size="sm" variant="outline" onClick={() => upd({ lines: [...draft.lines, { layer: COMPONENT_TYPES[0]!, materialId: materials[0]?.id ?? "", qty: 0, component: true }] })}><PlusIcon /> Add component</Button> : null}>
          {componentLines.length === 0 ? <p className="text-muted-foreground text-sm">No additional components.</p> : (
            <MiniTable head={[{ label: "Component Type" }, { label: "Raw Material" }, { label: "Quantity / Box", align: "right" }, { label: "UOM" }, { label: "" }]}>
              {draft.lines.map((l, i) => l.component ? (
                <tr key={i}>
                  <td><SelectBox className="h-9" disabled={readOnly} value={l.layer} onChange={(e) => setLine(i, { layer: e.target.value })}>{COMPONENT_TYPES.map((t) => <option key={t}>{t}</option>)}</SelectBox></td>
                  <td><SelectBox className="h-9" disabled={readOnly} value={l.materialId} onChange={(e) => setLine(i, { materialId: e.target.value })}>{materials.filter((m) => m.status === "Active").map((m) => <option key={m.id} value={m.id}>{m.code} · {m.name.slice(0, 40)}</option>)}</SelectBox></td>
                  <td><NumberInput className="h-9 w-28" disabled={readOnly} step="0.001" value={l.qty} onChange={(v) => setLine(i, { qty: v })} /></td><td>{mat(l.materialId)?.uom}</td>
                  <td>{!readOnly ? <Button variant="ghost" size="icon" aria-label="Remove component" onClick={() => upd({ lines: draft.lines.filter((_, j) => j !== i) })}><Trash2Icon /></Button> : null}</td>
                </tr>
              ) : null)}
            </MiniTable>
          )}
        </Section>
      ) : null}

      {tab === "Material Summary" ? (
        <>
          <Section title="E · BOM Material Summary" subtitle="Consolidated by material identity — Purchase Planning uses this view" collapsible={false}>
            <MiniTable head={[{ label: "Raw Material" }, { label: "Specification" }, { label: "Used In" }, { label: "Total Qty / Box", align: "right" }]} footer={<tr><td colSpan={3}>Total</td><td className="text-right tabular-nums">{kg(total)}</td></tr>}>
              {consolidated.map(([mid, e]) => { const m = mat(mid); return <tr key={mid}><td className="font-medium">{m?.code}</td><td className="text-xs">{m?.gsm}/{m?.bf} · {m?.shade} · {m?.width} cm</td><td>{e.used.join(", ")}</td><td className="text-right tabular-nums">{kg(e.qty)}</td></tr>; })}
            </MiniTable>
          </Section>
          <Section title="F · Production Quantity Preview" subtitle="Verification only — does not create or save a purchase plan" collapsible={false}>
            <Grid cols={4}><Field label="Sample Production Quantity (boxes)"><NumberInput step="1" value={sample} onChange={setSample} /></Field></Grid>
            <MiniTable head={[{ label: "Material" }, { label: "Qty / Box", align: "right" }, { label: "Total Required", align: "right" }]}>
              {consolidated.map(([mid, e]) => <tr key={mid}><td>{mat(mid)?.code}</td><td className="text-right tabular-nums">{kg(e.qty)}</td><td className="text-right tabular-nums">{kg(e.qty * (Number.isNaN(sample) ? 0 : sample), 0)}</td></tr>)}
            </MiniTable>
          </Section>
        </>
      ) : null}

      {tab === "Revisions" ? (
        <Section title="G · BOM Version & Status" subtitle="Previous versions are preserved — never overwritten" collapsible={false}>
          <Grid cols={3}>
            <Field label="Revision Reason"><SelectBox disabled={readOnly} value={draft.revisionReason} onChange={(e) => upd({ revisionReason: e.target.value })}><option value="">Select…</option>{REVISION_REASONS.map((r) => <option key={r}>{r}</option>)}</SelectBox></Field>
            <ReadValue label="Status behaviour" value={draft.status === "Draft" ? "Draft — editable" : draft.status === "Active" ? "Available for new transactions" : "History only"} className="sm:col-span-2" />
          </Grid>
          <MiniTable head={[{ label: "BOM" }, { label: "Version" }, { label: "Effective From" }, { label: "Total / Box", align: "right" }, { label: "Status" }, { label: "" }]}>
            {siblings.map((b) => <tr key={b.id} className={b.id === draft.id ? "bg-primary/5" : ""}><td>{b.no}</td><td>{b.version}</td><td>{dmy(b.effectiveFrom)}</td><td className="text-right tabular-nums">{kg(b.lines.reduce((s, l) => s + l.qty, 0))}</td><td><StatusPill status={b.status} /></td><td><Button size="sm" variant="ghost" onClick={() => onOpen(b.id)}>View</Button></td></tr>)}
          </MiniTable>
          <p className="text-muted-foreground text-xs">Saving a Quality Re-Engineering scenario never replaces the active BOM — approved paper changes come through a controlled revision here.</p>
        </Section>
      ) : null}

      <StickyBar>
        {draft.status === "Draft" && mode !== "view" ? (
          <>
            <Button variant="outline" onClick={() => (isDirty ? setLeave(true) : onClose())}>Cancel</Button>
            <Button variant="outline" onClick={saveDraft}><SaveIcon /> Save Draft</Button>
            <Button onClick={() => { const e = problems(); if (e.length) toast.error(e[0]); else setActivate(true); }}>Activate BOM</Button>
          </>
        ) : null}
        {existing ? <Button variant="secondary" onClick={() => { const rev = reviseBom(existing, boms, true); store.save("boms", rev); toast.success(`${rev.no} (${rev.version}) created as a draft revision.`); onOpen(`${rev.id}`); }}><CopyIcon /> Create Revision</Button> : null}
      </StickyBar>

      <ConfirmDialog open={activate} onOpenChange={setActivate} title="Activate this BOM?" description="It becomes the BOM used for new costings and purchase plans. Any other active version of this SKU becomes inactive; history is preserved." confirmLabel="Activate" onConfirm={doActivate} />
      <ConfirmDialog open={leave} onOpenChange={setLeave} title="Discard unsaved changes?" description="You have unsaved BOM changes." confirmLabel="Discard" variant="destructive" onConfirm={onClose} />
    </>
  );
}
