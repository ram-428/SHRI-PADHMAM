"use client";

import { EyeIcon, PencilIcon, PlusIcon, PowerIcon, SaveIcon, Trash2Icon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { DataGrid, Drawer, Field, FilterBar, FilterField, Grid, MiniTable, Notice, NumberInput, PageTitle, ReadValue, SearchBox, Section, SelectBox, StatusPill, StickyBar, Tabs, type Column } from "@/components/mfg/kit";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

import { normalizedPerKg } from "../calc";
import { INDIAN_STATES } from "../data";
import { dmy, inr, pct, todayIso } from "../format";
import { newId, nextNumber, useAppStore } from "../store";
import { useFilters } from "../use-filters";
import type { Supplier, SupplierRate } from "../types";
import { dirty, RowMenu, validEmail, validGstin, validMobile } from "./common";

const PAGE_TABS = ["Suppliers", "Rate Comparison"] as const;
const TABS = ["Supplier Details", "Contacts", "Supplied Materials", "Paper Rates", "Rate History"] as const;
type Tab = (typeof TABS)[number];
const SUPPLIER_TYPES = ["Paper Mill / Manufacturer", "Paper Dealer", "Paper Distributor", "Other Supplier"];

const today = todayIso();
const statusOf = (r: SupplierRate) => (r.from > today ? "Future" : r.to && r.to < today ? "Historical" : "Applicable");
const dayBefore = (iso: string) => {
  const d = new Date(`${iso}T00:00:00`);
  d.setDate(d.getDate() - 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

export function SupplierMaster() {
  const { values, set } = useFilters({ tab: "Suppliers", view: "", mode: "" });
  const tab = (PAGE_TABS.find((t) => t === values.tab) ?? "Suppliers") as (typeof PAGE_TABS)[number];
  if (values.view) return <SupplierWorkspace key={values.view} id={values.view === "new" ? undefined : values.view} mode={values.view === "new" ? "create" : values.mode === "edit" ? "edit" : "view"} initialTab={values.mode === "rates" ? "Paper Rates" : undefined} onClose={() => set({ view: "", mode: "" })} onEdit={(id) => set({ view: id, mode: "edit" })} />;

  return (
    <>
      <PageTitle title="Supplier / Mill Master" description="Paper mills and dealers, the materials they supply, and their dated paper rates." actions={tab === "Suppliers" ? <Button onClick={() => set({ view: "new" })}><PlusIcon /> Add Supplier</Button> : undefined} />
      <Tabs tabs={PAGE_TABS} value={tab} onChange={(t) => set({ tab: t })} />
      {tab === "Suppliers" ? <SupplierList onOpen={(id, mode) => set({ view: id, mode })} /> : <RateComparison />}
    </>
  );
}

function SupplierList({ onOpen }: { onOpen: (id: string, mode: string) => void }) {
  const store = useAppStore();
  const { suppliers, materials, rates } = store;
  const { values, set, reset, resetKey } = useFilters({ sq: "", stype: "", smat: "", sstate: "", sstatus: "Active" });
  const [toggle, setToggle] = useState<Supplier | null>(null);
  const rows = suppliers.filter((s) => {
    const q = values.sq.toLowerCase();
    return (!q || [s.code, s.name, s.contact, s.erpCode].some((t) => t.toLowerCase().includes(q))) && (!values.stype || s.type === values.stype) && (!values.smat || s.materialIds.includes(values.smat)) && (!values.sstate || s.state === values.sstate) && (values.sstatus === "All" || !values.sstatus || s.status === values.sstatus);
  });
  const lastUpdated = (s: Supplier) => rates.filter((r) => r.supplierId === s.id).map((r) => r.from).sort().pop();
  const columns: Column<Supplier>[] = [
    { key: "sn", header: "S.No.", render: (_, i) => i + 1 },
    { key: "code", header: "Supplier Code", sort: (s) => s.code, render: (s) => <button className="text-primary font-semibold hover:underline" onClick={() => onOpen(s.id, "")}>{s.code}</button> },
    { key: "name", header: "Supplier / Mill Name", sort: (s) => s.name, render: (s) => s.name },
    { key: "type", header: "Supplier Type", render: (s) => s.type },
    { key: "c", header: "Contact Person", render: (s) => s.contact },
    { key: "m", header: "Mobile", render: (s) => s.mobile },
    { key: "loc", header: "City / State", render: (s) => `${s.city}, ${s.state}` },
    { key: "g", header: "GSTIN", render: (s) => s.gstin || "—" },
    { key: "sm", header: "Supplied Materials", align: "right", render: (s) => s.materialIds.length },
    { key: "ru", header: "Rate Last Updated", render: (s) => dmy(lastUpdated(s)) },
    { key: "st", header: "Status", render: (s) => <StatusPill status={s.status} /> },
    { key: "act", header: "Actions", render: (s) => <RowMenu label={`Actions for ${s.name}`} items={[
      { label: "View", icon: <EyeIcon className="size-4" />, onSelect: () => onOpen(s.id, "") },
      { label: "Edit", icon: <PencilIcon className="size-4" />, onSelect: () => onOpen(s.id, "edit") },
      { label: "View Paper Rates", onSelect: () => onOpen(s.id, "rates") },
      { label: s.status === "Active" ? "Deactivate" : "Activate", icon: <PowerIcon className="size-4" />, onSelect: () => setToggle(s) },
    ]} /> },
  ];
  return (
    <>
      <FilterBar onReset={reset}>
        <SearchBox value={values.sq} onChange={(q) => set({ sq: q })} placeholder="Search code, name, contact or ERP code" />
        <FilterField label="Supplier Type"><SelectBox value={values.stype} onChange={(e) => set({ stype: e.target.value })}><option value="">All</option>{SUPPLIER_TYPES.map((t) => <option key={t}>{t}</option>)}</SelectBox></FilterField>
        <FilterField label="Supplied Material"><SelectBox value={values.smat} onChange={(e) => set({ smat: e.target.value })}><option value="">All</option>{materials.filter((m) => m.category === "Paper").map((m) => <option key={m.id} value={m.id}>{m.code} · {m.gsm}/{m.bf}</option>)}</SelectBox></FilterField>
        <FilterField label="State"><SelectBox value={values.sstate} onChange={(e) => set({ sstate: e.target.value })}><option value="">All</option>{INDIAN_STATES.map((s) => <option key={s}>{s}</option>)}</SelectBox></FilterField>
        <FilterField label="Status" className="min-w-32"><SelectBox value={values.sstatus} onChange={(e) => set({ sstatus: e.target.value })}><option>Active</option><option>Inactive</option><option>All</option></SelectBox></FilterField>
      </FilterBar>
      <DataGrid rows={rows} columns={columns} rowKey={(s) => s.id} resetKey={resetKey} />
      <ConfirmDialog open={toggle !== null} onOpenChange={(o) => !o && setToggle(null)} title={toggle?.status === "Active" ? "Deactivate supplier?" : "Activate supplier?"} description="Inactive suppliers cannot be selected for new costings. Historical costings keep their applied rates." confirmLabel="Confirm" onConfirm={() => { if (toggle) store.save("suppliers", { ...toggle, status: toggle.status === "Active" ? "Inactive" : "Active" }); toast.success("Supplier status updated."); setToggle(null); }} />
    </>
  );
}

function RateComparison() {
  const { suppliers, materials, rates } = useAppStore();
  const [materialId, setMaterialId] = useState("rm-1");
  const [asOf, setAsOf] = useState(today);
  const [type, setType] = useState("");
  const m = materials.find((x) => x.id === materialId);
  const rows = suppliers.filter((s) => s.status === "Active" && (!type || s.type === type)).map((s) => {
    const r = rates.filter((x) => x.supplierId === s.id && x.materialId === materialId && x.from <= asOf && (x.to === null || x.to >= asOf)).sort((a, b) => b.from.localeCompare(a.from))[0];
    return { s, r, perKg: r ? normalizedPerKg(r) : null };
  });
  const priced = rows.filter((x) => x.r).sort((a, b) => (a.perKg ?? 0) - (b.perKg ?? 0));
  const missing = rows.filter((x) => !x.r);
  const lowest = priced[0]?.perKg ?? null;
  return (
    <Section title="G · Supplier Rate Comparison" subtitle="Compare mills for the same approved material specification" collapsible={false}>
      <Grid cols={4}>
        <Field label="Raw Material" required><SelectBox value={materialId} onChange={(e) => setMaterialId(e.target.value)}>{materials.filter((x) => x.category === "Paper").map((x) => <option key={x.id} value={x.id}>{x.code} · {x.gsm}/{x.bf} · {x.shade} · {x.width} cm</option>)}</SelectBox></Field>
        <Field label="Rate As-of Date" required><Input type="date" value={asOf} onChange={(e) => setAsOf(e.target.value)} /></Field>
        <Field label="Supplier Type"><SelectBox value={type} onChange={(e) => setType(e.target.value)}><option value="">All</option>{SUPPLIER_TYPES.map((t) => <option key={t}>{t}</option>)}</SelectBox></Field>
        <ReadValue label="Specification" value={m ? `${m.paperType} · ${m.gsm}/${m.bf} · ${m.shade} · ${m.width} cm` : "—"} />
      </Grid>
      <MiniTable head={[{ label: "Supplier / Mill" }, { label: "Supplier Material Code" }, { label: "Rate", align: "right" }, { label: "Normalized ₹/kg", align: "right" }, { label: "Difference from lowest", align: "right" }, { label: "Effective" }, { label: "GST" }, { label: "Freight" }]}>
        {priced.map(({ s, r, perKg }) => (
          <tr key={s.id} className={cn(perKg === lowest && "bg-success/10")}>
            <td className="font-medium">{s.name}{perKg === lowest ? <Badge variant="success" className="ml-2">Lowest comparable</Badge> : null}</td><td>{r!.supplierMaterialCode}</td>
            <td className="text-right tabular-nums">{r!.rate} {r!.uom}</td><td className="text-right tabular-nums">{inr(perKg)}</td><td className="text-right tabular-nums">{inr((perKg ?? 0) - (lowest ?? 0))}</td>
            <td>{dmy(r!.from)}</td><td>{r!.gst}</td><td>{r!.freight}</td>
          </tr>
        ))}
      </MiniTable>
      {missing.length ? <Notice>No rate on {dmy(asOf)} (shown as “Rate Not Available”, never ₹0): {missing.map((x) => x.s.name).join(", ")}.</Notice> : null}
      <p className="text-muted-foreground text-xs">The lowest rate is highlighted only. Selecting a rate happens inside a Costing or Re-Engineering transaction — comparing here never changes any record or creates a purchase order. Rates are compared per kg after unit normalization.</p>
    </Section>
  );
}

function SupplierWorkspace({ id, mode, initialTab, onClose, onEdit }: { id?: string; mode: "create" | "edit" | "view"; initialTab?: Tab; onClose: () => void; onEdit: (id: string) => void }) {
  const store = useAppStore();
  const { suppliers, materials, rates } = store;
  const existing = id ? suppliers.find((s) => s.id === id) : undefined;
  const [draft, setDraft] = useState<Supplier>(() => existing ? structuredClone(existing) : { id: newId("s"), code: nextNumber("SUP", suppliers.map((s) => s.code)), erpCode: "", name: "", type: SUPPLIER_TYPES[0]!, gstin: "", pan: "", contact: "", mobile: "", email: "", city: "", state: "Tamil Nadu", status: "Active", materialIds: [], extraContacts: [], remarks: "" });
  const [tab, setTab] = useState<Tab>(initialTab ?? "Supplier Details");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [leave, setLeave] = useState(false);
  const [rateDraft, setRateDraft] = useState<SupplierRate | null>(null);
  const [histMaterial, setHistMaterial] = useState("");
  const [histStatus, setHistStatus] = useState("");
  const readOnly = mode === "view";
  const isDirty = !readOnly && dirty(draft, existing ?? null);
  const upd = (c: Partial<Supplier>) => setDraft((d) => ({ ...d, ...c }));
  const mat = (mid: string) => materials.find((m) => m.id === mid);
  const myRates = rates.filter((r) => r.supplierId === draft.id);
  const persisted = Boolean(existing);

  const save = () => {
    const e: Record<string, string> = {};
    if (!draft.name.trim()) e.name = "Supplier name is mandatory.";
    if (!validGstin(draft.gstin)) e.gstin = "GSTIN must follow the 15-character Indian format.";
    if (!validEmail(draft.email)) e.email = "Invalid email.";
    if (!validMobile(draft.mobile)) e.mobile = "Invalid Indian mobile number.";
    setErrors(e);
    if (Object.keys(e).length) { toast.error("Fix the highlighted fields."); setTab(e.email || e.mobile ? "Contacts" : "Supplier Details"); return; }
    store.save("suppliers", draft);
    toast.success(`${draft.name} saved.`);
    onClose();
  };

  const startRate = (materialId: string) => setRateDraft({ id: newId("r"), supplierId: draft.id, materialId, supplierMaterialCode: "", uom: "₹/kg", rate: 0, from: today, to: null, gst: "Exclusive", freight: "Excluded", ref: "" });

  const saveRate = () => {
    if (!rateDraft) return;
    const r = rateDraft;
    if (!r.materialId) return toast.error("Select the paper material.");
    if (!(r.rate > 0)) return toast.error("Paper rate must be greater than zero.");
    if (!r.from) return toast.error("Effective From date is mandatory.");
    if (r.to && r.to < r.from) return toast.error("Effective To must not be earlier than Effective From.");
    const same = myRates.filter((x) => x.materialId === r.materialId);
    const open = same.find((x) => x.to === null && x.from < r.from);
    const clash = same.some((x) => x !== open && x.from <= (r.to ?? "9999-12-31") && (x.to ?? "9999-12-31") >= r.from);
    if (clash) return toast.error("This period overlaps an existing rate for the same supplier and material.");
    if (open) store.save("rates", { ...open, to: dayBefore(r.from) });
    store.save("rates", r);
    toast.success("Rate saved. The previous rate is preserved in history.");
    setRateDraft(null);
  };

  const history = [...myRates]
    .filter((r) => (!histMaterial || r.materialId === histMaterial) && (!histStatus || statusOf(r) === histStatus))
    .sort((a, b) => b.from.localeCompare(a.from));
  const previousOf = (r: SupplierRate) => myRates.filter((x) => x.materialId === r.materialId && x.from < r.from).sort((a, b) => b.from.localeCompare(a.from))[0];

  const dis = readOnly;
  const unsaved = !persisted && !readOnly;

  return (
    <>
      <PageTitle title={`${draft.code} · ${draft.name || "New supplier"}`} description="Supplier details, supplied materials and dated paper rates in one workspace." actions={<><StatusPill status={draft.status} />{readOnly && existing ? <Button size="sm" onClick={() => onEdit(existing.id)}><PencilIcon /> Edit</Button> : null}</>} />
      <button type="button" className="text-muted-foreground -mt-3 text-xs hover:underline" onClick={() => (isDirty ? setLeave(true) : onClose())}>← Return to supplier list</button>
      <Tabs tabs={TABS} value={tab} onChange={setTab} />

      {tab === "Supplier Details" ? (
        <Section title="A / C · Supplier Identification, Address & GST" collapsible={false}>
          <Grid cols={4}>
            <ReadValue label="Supplier Code" value={draft.code} />
            <Field label="ERP Supplier Code" hint="Reuse an existing ERP identity — avoid duplicates"><Input disabled={dis} value={draft.erpCode} onChange={(e) => upd({ erpCode: e.target.value })} /></Field>
            <Field label="Supplier / Mill Name" required error={errors.name} className="sm:col-span-2"><Input disabled={dis} value={draft.name} onChange={(e) => upd({ name: e.target.value })} /></Field>
            <Field label="Supplier Type" required><SelectBox disabled={dis} value={draft.type} onChange={(e) => upd({ type: e.target.value })}>{SUPPLIER_TYPES.map((t) => <option key={t}>{t}</option>)}</SelectBox></Field>
            <Field label="GSTIN" error={errors.gstin}><Input disabled={dis} maxLength={15} value={draft.gstin} onChange={(e) => upd({ gstin: e.target.value.toUpperCase() })} /></Field>
            <Field label="PAN"><Input disabled={dis} maxLength={10} value={draft.pan} onChange={(e) => upd({ pan: e.target.value.toUpperCase() })} /></Field>
            <Field label="Status"><label className="flex h-10 items-center gap-2 text-sm"><input type="checkbox" disabled={dis} checked={draft.status === "Active"} onChange={(e) => upd({ status: e.target.checked ? "Active" : "Inactive" })} /> {draft.status}</label></Field>
            <Field label="City / Mill Location"><Input disabled={dis} value={draft.city} onChange={(e) => upd({ city: e.target.value })} /></Field>
            <Field label="State / UT"><SelectBox disabled={dis} value={draft.state} onChange={(e) => upd({ state: e.target.value })}>{INDIAN_STATES.map((s) => <option key={s}>{s}</option>)}</SelectBox></Field>
            <ReadValue label="Country" value="India" />
            <Field label="Remarks" className="sm:col-span-2 lg:col-span-4"><Textarea rows={2} disabled={dis} value={draft.remarks} onChange={(e) => upd({ remarks: e.target.value })} /></Field>
          </Grid>
        </Section>
      ) : null}

      {tab === "Contacts" ? (
        <Section title="B · Contact Information" collapsible={false} right={!dis ? <Button size="sm" variant="outline" onClick={() => upd({ extraContacts: [...draft.extraContacts, { name: "", department: "Commercial", mobile: "", email: "" }] })}><PlusIcon /> Add contact</Button> : null}>
          <Grid cols={4}>
            <Field label="Primary Contact Person"><Input disabled={dis} value={draft.contact} onChange={(e) => upd({ contact: e.target.value })} /></Field>
            <Field label="Mobile Number" error={errors.mobile}><Input disabled={dis} value={draft.mobile} onChange={(e) => upd({ mobile: e.target.value })} /></Field>
            <Field label="Email Address" error={errors.email} className="sm:col-span-2"><Input disabled={dis} value={draft.email} onChange={(e) => upd({ email: e.target.value })} /></Field>
          </Grid>
          {draft.extraContacts.length > 0 ? (
            <MiniTable head={[{ label: "Additional Contact" }, { label: "Department" }, { label: "Mobile" }, { label: "Email" }, { label: "" }]}>
              {draft.extraContacts.map((c, i) => (
                <tr key={i}>
                  <td><Input className="h-9" disabled={dis} value={c.name} onChange={(e) => upd({ extraContacts: draft.extraContacts.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)) })} /></td>
                  <td><SelectBox className="h-9" disabled={dis} value={c.department} onChange={(e) => upd({ extraContacts: draft.extraContacts.map((x, j) => (j === i ? { ...x, department: e.target.value } : x)) })}>{["Sales", "Commercial", "Dispatch", "Accounts", "Other"].map((d) => <option key={d}>{d}</option>)}</SelectBox></td>
                  <td><Input className="h-9" disabled={dis} value={c.mobile} onChange={(e) => upd({ extraContacts: draft.extraContacts.map((x, j) => (j === i ? { ...x, mobile: e.target.value } : x)) })} /></td>
                  <td><Input className="h-9" disabled={dis} value={c.email} onChange={(e) => upd({ extraContacts: draft.extraContacts.map((x, j) => (j === i ? { ...x, email: e.target.value } : x)) })} /></td>
                  <td>{!dis ? <Button variant="ghost" size="icon" aria-label="Remove contact" onClick={() => upd({ extraContacts: draft.extraContacts.filter((_, j) => j !== i) })}><Trash2Icon /></Button> : null}</td>
                </tr>
              ))}
            </MiniTable>
          ) : null}
        </Section>
      ) : null}

      {tab === "Supplied Materials" ? (
        <Section title="D · Supplied Paper Materials" subtitle="Associate existing raw materials — never duplicate a material for another mill" collapsible={false} right={!dis ? (
          <SelectBox className="h-9 w-64" value="" onChange={(e) => { if (e.target.value) upd({ materialIds: [...draft.materialIds, e.target.value] }); }}>
            <option value="">+ Associate Paper Material…</option>
            {materials.filter((m) => m.category === "Paper" && !draft.materialIds.includes(m.id)).map((m) => <option key={m.id} value={m.id}>{m.code} · {m.gsm}/{m.bf} · {m.width} cm</option>)}
          </SelectBox>
        ) : null}>
          {draft.materialIds.length === 0 ? <p className="text-muted-foreground text-sm">No materials associated yet.</p> : (
            <MiniTable head={[{ label: "Material" }, { label: "Paper Type" }, { label: "GSM / BF", align: "right" }, { label: "Shade" }, { label: "Width" }, { label: "UOM" }, { label: "Offered" }, { label: "" }]}>
              {draft.materialIds.map((mid) => { const m = mat(mid); return (
                <tr key={mid}>
                  <td className="font-medium">{m?.code}</td><td>{m?.paperType}</td><td className="text-right tabular-nums">{m?.gsm} / {m?.bf}</td><td>{m?.shade}</td><td>{m?.width} cm</td><td>{m?.uom}</td>
                  <td><Badge variant="success">Available</Badge></td>
                  <td>{!dis ? <Button variant="ghost" size="icon" aria-label="Remove association" onClick={() => upd({ materialIds: draft.materialIds.filter((x) => x !== mid) })}><Trash2Icon /></Button> : null}</td>
                </tr>
              ); })}
            </MiniTable>
          )}
          <p className="text-muted-foreground text-xs">“Available” only means the supplier offers this grade — it is not mill stock or a delivery promise.</p>
        </Section>
      ) : null}

      {tab === "Paper Rates" ? (
        <Section title="E · Supplier Paper Rates" subtitle="Rates are kept against specific materials, not GSM/BF alone" collapsible={false}>
          {unsaved ? <Notice>Save the supplier first, then maintain its paper rates.</Notice> : null}
          <MiniTable head={[{ label: "Material" }, { label: "Spec" }, { label: "Current Rate", align: "right" }, { label: "Rate UOM" }, { label: "Effective From" }, { label: "Previous Rate", align: "right" }, { label: "Difference", align: "right" }, { label: "Status" }, { label: "" }]}>
            {draft.materialIds.map((mid) => {
              const m = mat(mid);
              const current = myRates.filter((r) => r.materialId === mid && statusOf(r) === "Applicable").sort((a, b) => b.from.localeCompare(a.from))[0];
              const prev = current ? previousOf(current) : undefined;
              return (
                <tr key={mid}>
                  <td className="font-medium">{m?.code}</td><td className="text-xs">{m?.paperType} · {m?.gsm}/{m?.bf} · {m?.shade} · {m?.width} cm</td>
                  <td className="text-right tabular-nums">{current ? inr(current.rate) : <Badge variant="destructive">Rate Not Available</Badge>}</td><td>{current?.uom ?? "—"}</td><td>{dmy(current?.from)}</td>
                  <td className="text-right tabular-nums">{prev ? inr(prev.rate) : "—"}</td>
                  <td className="text-right tabular-nums">{current && prev && current.uom === prev.uom ? `${current.rate - prev.rate >= 0 ? "+" : "−"}${inr(Math.abs(current.rate - prev.rate))}` : "—"}</td>
                  <td>{current ? <StatusPill status="Applicable" /> : null}</td>
                  <td className="space-x-1 whitespace-nowrap">{persisted && !dis ? <Button size="sm" variant="outline" onClick={() => startRate(mid)}>{current ? "Add Revision" : "Add Paper Rate"}</Button> : null}<Button size="sm" variant="ghost" onClick={() => { setHistMaterial(mid); setTab("Rate History"); }}>View History</Button></td>
                </tr>
              );
            })}
          </MiniTable>
        </Section>
      ) : null}

      {tab === "Rate History" ? (
        <Section title="F · Rate Revision History" subtitle="Current, future and historical rates are clearly separated" collapsible={false}>
          <Grid cols={4}>
            <Field label="Raw Material"><SelectBox value={histMaterial} onChange={(e) => setHistMaterial(e.target.value)}><option value="">All materials</option>{draft.materialIds.map((mid) => <option key={mid} value={mid}>{mat(mid)?.code}</option>)}</SelectBox></Field>
            <Field label="Rate Status"><SelectBox value={histStatus} onChange={(e) => setHistStatus(e.target.value)}><option value="">All</option><option>Applicable</option><option>Future</option><option>Historical</option></SelectBox></Field>
          </Grid>
          <MiniTable head={[{ label: "Reference" }, { label: "Material" }, { label: "Previous Rate", align: "right" }, { label: "Revised Rate", align: "right" }, { label: "Difference", align: "right" }, { label: "Change %", align: "right" }, { label: "Effective From" }, { label: "Effective To" }, { label: "Source / Remarks" }, { label: "Status" }]}>
            {history.length === 0 ? <tr><td colSpan={10} className="text-muted-foreground text-center">No rate records.</td></tr> : history.map((r) => {
              const prev = previousOf(r);
              const comparable = prev && prev.uom === r.uom && prev.rate > 0;
              return (
                <tr key={r.id}>
                  <td>RT-{r.id.slice(-4).toUpperCase()}</td><td>{mat(r.materialId)?.code}</td>
                  <td className="text-right tabular-nums">{prev ? `${prev.rate} ${prev.uom}` : "—"}</td><td className="text-right tabular-nums">{r.rate} {r.uom}</td>
                  <td className="text-right tabular-nums">{comparable ? `${r.rate - prev!.rate >= 0 ? "+" : "−"}${Math.abs(r.rate - prev!.rate).toFixed(2)}` : "—"}</td>
                  <td className="text-right tabular-nums">{comparable ? pct(((r.rate - prev!.rate) / prev!.rate) * 100) : "—"}</td>
                  <td>{dmy(r.from)}</td><td>{dmy(r.to)}</td><td className="text-xs">{r.ref}</td><td><StatusPill status={statusOf(r)} /></td>
                </tr>
              );
            })}
          </MiniTable>
          <p className="text-muted-foreground text-xs">Finalized costings and re-engineering records keep the rates they used. Percent change is shown only when both rates share the same unit.</p>
        </Section>
      ) : null}

      {!readOnly ? <StickyBar><Button variant="outline" onClick={() => (isDirty ? setLeave(true) : onClose())}>Cancel</Button><Button onClick={save}><SaveIcon /> Save Supplier</Button></StickyBar> : null}
      <ConfirmDialog open={leave} onOpenChange={setLeave} title="Discard unsaved changes?" description="You have unsaved supplier changes." confirmLabel="Discard" variant="destructive" onConfirm={onClose} />

      <Drawer open={rateDraft !== null} onOpenChange={(o) => !o && setRateDraft(null)} title="Add paper rate" description={`${draft.name} · ${rateDraft ? mat(rateDraft.materialId)?.code : ""}`} footer={<><Button variant="outline" onClick={() => setRateDraft(null)}>Cancel</Button><Button onClick={saveRate}>Save Rate</Button></>}>
        {rateDraft ? (
          <div className="space-y-4">
            <ReadValue label="Specification (from Raw Material Master)" value={(() => { const m = mat(rateDraft.materialId); return m ? `${m.paperType} · ${m.gsm}/${m.bf} · ${m.shade} · ${m.width} cm` : "—"; })()} />
            <Field label="Supplier Material Code"><Input value={rateDraft.supplierMaterialCode} onChange={(e) => setRateDraft({ ...rateDraft, supplierMaterialCode: e.target.value })} /></Field>
            <Field label="Rate UOM" required><SelectBox value={rateDraft.uom} onChange={(e) => setRateDraft({ ...rateDraft, uom: e.target.value as SupplierRate["uom"] })}><option>₹/kg</option><option>₹/tonne</option></SelectBox></Field>
            <Field label="Paper Rate" required hint={rateDraft.rate > 0 ? `Normalized: ${inr(normalizedPerKg(rateDraft))} per kg` : undefined}><NumberInput value={rateDraft.rate} onChange={(v) => setRateDraft({ ...rateDraft, rate: v })} /></Field>
            <Field label="Rate Effective From" required><Input type="date" value={rateDraft.from} onChange={(e) => setRateDraft({ ...rateDraft, from: e.target.value })} /></Field>
            <Field label="Rate Effective To" hint="Leave empty for an open-ended rate"><Input type="date" value={rateDraft.to ?? ""} onChange={(e) => setRateDraft({ ...rateDraft, to: e.target.value || null })} /></Field>
            <Field label="GST Treatment"><SelectBox value={rateDraft.gst} onChange={(e) => setRateDraft({ ...rateDraft, gst: e.target.value as SupplierRate["gst"] })}><option>Exclusive</option><option>Inclusive</option></SelectBox></Field>
            <Field label="Freight Treatment"><SelectBox value={rateDraft.freight} onChange={(e) => setRateDraft({ ...rateDraft, freight: e.target.value as SupplierRate["freight"] })}><option>Excluded</option><option>Included</option></SelectBox></Field>
            <Field label="Rate Source / Reference"><Input value={rateDraft.ref} onChange={(e) => setRateDraft({ ...rateDraft, ref: e.target.value })} /></Field>
            <p className="text-muted-foreground text-xs">A new record is created — the earlier open-ended rate is closed the day before and kept in history.</p>
          </div>
        ) : null}
      </Drawer>
    </>
  );
}
