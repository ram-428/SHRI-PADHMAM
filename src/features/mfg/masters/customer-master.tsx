"use client";

import { EyeIcon, PencilIcon, PlusIcon, PowerIcon, SaveIcon, Trash2Icon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { DataGrid, Field, FilterBar, FilterField, Grid, MiniTable, Modal, Notice, NumberInput, PageTitle, ReadValue, SearchBox, Section, SelectBox, StatusPill, StickyBar, Tabs, type Column } from "@/components/mfg/kit";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

import { boxSpec } from "../calc";
import { CUSTOMER_TYPES, INDIAN_STATES, INDUSTRIES } from "../data";
import { dmy, todayIso } from "../format";
import { newId, nextNumber, useAppStore } from "../store";
import { useFilters } from "../use-filters";
import type { Contact, Customer, DeliveryLocation, ProfitMapping, ProfitType } from "../types";
import { dirty, profitLabel, RowMenu, validEmail, validGstin, validMobile, validPin } from "./common";

const TABS = ["Basic Details", "Contacts", "Billing & Delivery", "Associated Products & Profit"] as const;
type Tab = (typeof TABS)[number];
const DEPARTMENTS = ["Purchase", "Stores", "Accounts", "Management", "Other"];
const PROFIT_TYPES: ProfitType[] = ["Per Box", "Per Kg", "Percentage"];

export function CustomerMaster() {
  const { customers } = useAppStore();
  const { values, set, reset, resetKey } = useFilters({ q: "", industry: "", city: "", state: "", status: "Active", view: "", mode: "" });
  const [toggle, setToggle] = useState<Customer | null>(null);
  const store = useAppStore();

  if (values.view) {
    return <CustomerWorkspace id={values.view === "new" ? undefined : values.view} mode={values.view === "new" ? "create" : values.mode === "edit" ? "edit" : "view"} initialTab={values.mode === "products" ? "Associated Products & Profit" : undefined} onClose={() => set({ view: "", mode: "" })} onOpen={(id) => set({ view: id, mode: "edit" })} />;
  }

  const rows = customers.filter((c) => {
    const q = values.q.toLowerCase();
    const primary = c.contacts.find((x) => x.primary) ?? c.contacts[0];
    return (
      (!q || [c.code, c.name, primary?.name, primary?.mobile].some((t) => t?.toLowerCase().includes(q))) &&
      (!values.industry || c.industry === values.industry) &&
      (!values.city || c.billing.city === values.city) &&
      (!values.state || c.billing.state === values.state) &&
      (values.status === "All" || !values.status || c.status === values.status)
    );
  });

  const columns: Column<Customer>[] = [
    { key: "sn", header: "S.No.", render: (_, i) => i + 1 },
    { key: "code", header: "Customer Code", sort: (c) => c.code, render: (c) => <button className="text-primary font-semibold hover:underline" onClick={() => set({ view: c.id, mode: "" })}>{c.code}</button> },
    { key: "name", header: "Customer / Company Name", sort: (c) => c.name, render: (c) => c.name },
    { key: "ind", header: "Industry", render: (c) => c.industry },
    { key: "contact", header: "Primary Contact", render: (c) => (c.contacts.find((x) => x.primary) ?? c.contacts[0])?.name ?? "—" },
    { key: "mob", header: "Mobile Number", render: (c) => (c.contacts.find((x) => x.primary) ?? c.contacts[0])?.mobile ?? "—" },
    { key: "loc", header: "City / State", render: (c) => `${c.billing.city}, ${c.billing.state}` },
    { key: "gst", header: "GSTIN", render: (c) => c.gstin || <span className="text-muted-foreground">Unregistered</span> },
    { key: "prod", header: "Associated Products", align: "right", render: (c) => c.products.length },
    { key: "st", header: "Status", render: (c) => <StatusPill status={c.status} /> },
    {
      key: "act", header: "Actions",
      render: (c) => (
        <RowMenu
          label={`Actions for ${c.name}`}
          items={[
            { label: "View", icon: <EyeIcon className="size-4" />, onSelect: () => set({ view: c.id, mode: "" }) },
            { label: "Edit", icon: <PencilIcon className="size-4" />, onSelect: () => set({ view: c.id, mode: "edit" }) },
            { label: "View Products", onSelect: () => set({ view: c.id, mode: "products" }) },
            { label: c.status === "Active" ? "Deactivate" : "Activate", icon: <PowerIcon className="size-4" />, onSelect: () => setToggle(c) },
          ]}
        />
      ),
    },
  ];

  return (
    <>
      <PageTitle title="Customer Master" description="Customers, their delivery locations and the products (with customer-specific profit) they buy." actions={<Button onClick={() => set({ view: "new", mode: "" })}><PlusIcon /> Add Customer</Button>} />
      <FilterBar onReset={reset}>
        <SearchBox value={values.q} onChange={(q) => set({ q })} placeholder="Search code, name, contact person or mobile" />
        <FilterField label="Industry"><SelectBox value={values.industry} onChange={(e) => set({ industry: e.target.value })}><option value="">All</option>{INDUSTRIES.map((i) => <option key={i}>{i}</option>)}</SelectBox></FilterField>
        <FilterField label="City"><SelectBox value={values.city} onChange={(e) => set({ city: e.target.value })}><option value="">All</option>{[...new Set(customers.map((c) => c.billing.city))].map((c) => <option key={c}>{c}</option>)}</SelectBox></FilterField>
        <FilterField label="State"><SelectBox value={values.state} onChange={(e) => set({ state: e.target.value })}><option value="">All States</option>{INDIAN_STATES.map((s) => <option key={s}>{s}</option>)}</SelectBox></FilterField>
        <FilterField label="Status" className="min-w-32"><SelectBox value={values.status} onChange={(e) => set({ status: e.target.value })}><option>Active</option><option>Inactive</option><option>All</option></SelectBox></FilterField>
      </FilterBar>
      <DataGrid rows={rows} columns={columns} rowKey={(c) => c.id} resetKey={resetKey} />
      <p className="text-muted-foreground text-xs">Customers referenced by historical costings are deactivated, never deleted. Inactive customers disappear from new costings but historical records stay accessible.</p>
      <ConfirmDialog
        open={toggle !== null}
        onOpenChange={(o) => !o && setToggle(null)}
        title={toggle?.status === "Active" ? "Deactivate customer?" : "Activate customer?"}
        description={toggle?.status === "Active" ? "Inactive customers cannot be selected for new costings. Historical costings stay accessible." : "The customer becomes available for new costings."}
        confirmLabel={toggle?.status === "Active" ? "Deactivate" : "Activate"}
        onConfirm={() => {
          if (toggle) store.save("customers", { ...toggle, status: toggle.status === "Active" ? "Inactive" : "Active" });
          toast.success("Customer status updated.");
          setToggle(null);
        }}
      />
    </>
  );
}

function CustomerWorkspace({ id, mode, initialTab, onClose, onOpen }: { id?: string; mode: "create" | "edit" | "view"; initialTab?: Tab; onClose: () => void; onOpen: (id: string) => void }) {
  const store = useAppStore();
  const { customers, products } = store;
  const existing = id ? customers.find((c) => c.id === id) : undefined;
  const [draft, setDraft] = useState<Customer>(() =>
    existing
      ? structuredClone(existing)
      : {
          id: newId("c"), code: nextNumber("CUS", customers.map((c) => c.code)), name: "", displayName: "", type: "Manufacturer", industry: "FMCG", constitution: "Pvt Ltd", gstType: "Regular", gstin: "", pan: "", since: todayIso(), status: "Active",
          billing: { line1: "", line2: "", city: "", district: "", state: "Tamil Nadu", pin: "", country: "India" },
          contacts: [{ name: "", department: "Purchase", designation: "", mobile: "", email: "", primary: true }], deliveryLocations: [], products: [], remarks: "",
        },
  );
  const [tab, setTab] = useState<Tab>(initialTab ?? "Basic Details");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [assoc, setAssoc] = useState<{ index: number; value: ProfitMapping } | null>(null);
  const [leave, setLeave] = useState(false);
  const readOnly = mode === "view";
  const isDirty = dirty(draft, existing ?? null) && !readOnly;
  const upd = (c: Partial<Customer>) => setDraft((d) => ({ ...d, ...c }));
  const updBilling = (c: Partial<Customer["billing"]>) => setDraft((d) => ({ ...d, billing: { ...d.billing, ...c } }));

  const setContact = (i: number, c: Partial<Contact>) => upd({ contacts: draft.contacts.map((x, j) => (j === i ? { ...x, ...c } : c.primary ? { ...x, primary: false } : x)) });
  const setLoc = (i: number, c: Partial<DeliveryLocation>) => upd({ deliveryLocations: draft.deliveryLocations.map((x, j) => (j === i ? { ...x, ...c } : c.isDefault ? { ...x, isDefault: false } : x)) });

  const save = () => {
    const e: Record<string, string> = {};
    if (!draft.name.trim()) e.name = "Customer / Company Name is mandatory.";
    if (!validGstin(draft.gstin)) e.gstin = "GSTIN must follow the 15-character Indian format (e.g. 33AABCA1234F1Z5).";
    if (!validPin(draft.billing.pin)) e.pin = "PIN code must be six digits.";
    draft.contacts.forEach((c, i) => {
      if (!validEmail(c.email)) e[`email${i}`] = "Invalid email.";
      if (!validMobile(c.mobile)) e[`mobile${i}`] = "Invalid Indian mobile number.";
    });
    const dup = draft.contacts.find((c, i) => c.mobile && draft.contacts.findIndex((x) => x.mobile === c.mobile && x.email === c.email) !== i);
    if (dup) e.contacts = "Duplicate contact (same mobile and email).";
    setErrors(e);
    if (Object.keys(e).length) {
      toast.error("Fix the highlighted fields.");
      if (e.name || e.gstin) setTab("Basic Details");
      else if (e.contacts || Object.keys(e).some((k) => k.startsWith("email") || k.startsWith("mobile"))) setTab("Contacts");
      else setTab("Billing & Delivery");
      return;
    }
    store.save("customers", draft);
    toast.success(`${draft.name} saved.`);
    onClose();
  };

  const saveAssoc = () => {
    if (!assoc) return;
    const v = assoc.value;
    if (!v.productId) return toast.error("Select a product / SKU.");
    if (!(v.profitValue >= 0) || Number.isNaN(v.profitValue)) return toast.error("Profit value is mandatory and cannot be negative.");
    const dupe = draft.products.some((m, i) => i !== assoc.index && m.productId === v.productId && m.status === "Active" && v.status === "Active");
    if (dupe) return toast.error("This product already has an active association for the customer.");
    upd({ products: assoc.index < 0 ? [...draft.products, v] : draft.products.map((m, i) => (i === assoc.index ? v : m)) });
    setAssoc(null);
  };

  const dis = readOnly;

  return (
    <>
      <PageTitle
        title={`${draft.code} · ${draft.name || "New customer"}`}
        description="One customer, one workspace — details, contacts, delivery locations, products and profit."
        actions={<><StatusPill status={draft.status} />{readOnly && existing ? <Button size="sm" onClick={() => onOpen(existing.id)}><PencilIcon /> Edit</Button> : null}</>}
      />
      <button type="button" className="text-muted-foreground -mt-3 text-xs hover:underline" onClick={() => (isDirty ? setLeave(true) : onClose())}>← Return to customer list</button>

      <Tabs tabs={TABS} value={tab} onChange={setTab} />

      {tab === "Basic Details" ? (
        <Section title="A · Customer Basic Information" collapsible={false}>
          <Grid cols={4}>
            <ReadValue label="Customer Code" value={draft.code} />
            <Field label="Customer / Company Name" required error={errors.name} className="sm:col-span-2"><Input disabled={dis} value={draft.name} onChange={(e) => upd({ name: e.target.value })} /></Field>
            <Field label="Customer Display Name"><Input disabled={dis} value={draft.displayName} onChange={(e) => upd({ displayName: e.target.value })} /></Field>
            <Field label="Customer Type"><SelectBox disabled={dis} value={draft.type} onChange={(e) => upd({ type: e.target.value })}>{CUSTOMER_TYPES.map((t) => <option key={t}>{t}</option>)}</SelectBox></Field>
            <Field label="Industry"><SelectBox disabled={dis} value={draft.industry} onChange={(e) => upd({ industry: e.target.value })}>{INDUSTRIES.map((t) => <option key={t}>{t}</option>)}</SelectBox></Field>
            <Field label="Business Constitution"><SelectBox disabled={dis} value={draft.constitution} onChange={(e) => upd({ constitution: e.target.value })}>{["Proprietorship", "Partnership", "LLP", "Pvt Ltd", "Ltd", "Other"].map((t) => <option key={t}>{t}</option>)}</SelectBox></Field>
            <Field label="GST Registration Type"><SelectBox disabled={dis} value={draft.gstType} onChange={(e) => upd({ gstType: e.target.value })}>{["Regular", "Composition", "Unregistered", "SEZ", "Other"].map((t) => <option key={t}>{t}</option>)}</SelectBox></Field>
            <Field label="GSTIN" error={errors.gstin} hint="Not mandatory for unregistered customers"><Input disabled={dis || draft.gstType === "Unregistered"} value={draft.gstin} maxLength={15} onChange={(e) => upd({ gstin: e.target.value.toUpperCase() })} /></Field>
            <Field label="PAN"><Input disabled={dis} value={draft.pan} maxLength={10} onChange={(e) => upd({ pan: e.target.value.toUpperCase() })} /></Field>
            <Field label="Customer Since"><Input type="date" disabled={dis} value={draft.since} onChange={(e) => upd({ since: e.target.value })} /></Field>
            <Field label="Customer Status"><label className="flex h-10 items-center gap-2 text-sm"><input type="checkbox" disabled={dis} checked={draft.status === "Active"} onChange={(e) => upd({ status: e.target.checked ? "Active" : "Inactive" })} /> {draft.status}</label></Field>
            <Field label="Customer Remarks" className="sm:col-span-2 lg:col-span-4"><Textarea rows={2} disabled={dis} value={draft.remarks} onChange={(e) => upd({ remarks: e.target.value })} /></Field>
          </Grid>
          {existing ? <p className="text-muted-foreground text-xs">Created {dmy(draft.since)} · edits never alter historical finalized costings.</p> : null}
        </Section>
      ) : null}

      {tab === "Contacts" ? (
        <Section title="B · Contact Information" subtitle="Primary and additional contacts" collapsible={false} right={!dis ? <Button size="sm" variant="outline" onClick={() => upd({ contacts: [...draft.contacts, { name: "", department: "Purchase", designation: "", mobile: "", email: "", primary: draft.contacts.length === 0 }] })}><PlusIcon /> Add Contact</Button> : null}>
          {errors.contacts ? <Notice tone="destructive">{errors.contacts}</Notice> : null}
          <MiniTable head={[{ label: "Primary" }, { label: "Contact Name" }, { label: "Department" }, { label: "Designation" }, { label: "Mobile" }, { label: "Email" }, { label: "" }]}>
            {draft.contacts.map((c, i) => (
              <tr key={i}>
                <td><input type="radio" name="primary" disabled={dis} checked={c.primary} onChange={() => setContact(i, { primary: true })} aria-label="Primary contact" /></td>
                <td><Input className="h-9" disabled={dis} value={c.name} onChange={(e) => setContact(i, { name: e.target.value })} /></td>
                <td><SelectBox className="h-9" disabled={dis} value={c.department} onChange={(e) => setContact(i, { department: e.target.value })}>{DEPARTMENTS.map((d) => <option key={d}>{d}</option>)}</SelectBox></td>
                <td><Input className="h-9" disabled={dis} value={c.designation} onChange={(e) => setContact(i, { designation: e.target.value })} /></td>
                <td><Input className="h-9" disabled={dis} value={c.mobile} aria-invalid={Boolean(errors[`mobile${i}`])} onChange={(e) => setContact(i, { mobile: e.target.value })} />{errors[`mobile${i}`] ? <p className="text-destructive text-xs">{errors[`mobile${i}`]}</p> : null}</td>
                <td><Input className="h-9" disabled={dis} value={c.email} aria-invalid={Boolean(errors[`email${i}`])} onChange={(e) => setContact(i, { email: e.target.value })} />{errors[`email${i}`] ? <p className="text-destructive text-xs">{errors[`email${i}`]}</p> : null}</td>
                <td>{!dis && draft.contacts.length > 1 ? <Button variant="ghost" size="icon" aria-label="Remove contact" onClick={() => upd({ contacts: draft.contacts.filter((_, j) => j !== i) })}><Trash2Icon /></Button> : null}</td>
              </tr>
            ))}
          </MiniTable>
        </Section>
      ) : null}

      {tab === "Billing & Delivery" ? (
        <>
          <Section title="C · Billing Address" collapsible={false}>
            <Grid cols={4}>
              <Field label="Address Line 1" className="sm:col-span-2"><Input disabled={dis} value={draft.billing.line1} onChange={(e) => updBilling({ line1: e.target.value })} /></Field>
              <Field label="Address Line 2" className="sm:col-span-2"><Input disabled={dis} value={draft.billing.line2} onChange={(e) => updBilling({ line2: e.target.value })} /></Field>
              <Field label="City"><Input disabled={dis} value={draft.billing.city} onChange={(e) => updBilling({ city: e.target.value })} /></Field>
              <Field label="District"><Input disabled={dis} value={draft.billing.district} onChange={(e) => updBilling({ district: e.target.value })} /></Field>
              <Field label="State / UT"><SelectBox disabled={dis} value={draft.billing.state} onChange={(e) => updBilling({ state: e.target.value })}>{INDIAN_STATES.map((s) => <option key={s}>{s}</option>)}</SelectBox></Field>
              <Field label="PIN Code" error={errors.pin}><Input disabled={dis} value={draft.billing.pin} maxLength={6} onChange={(e) => updBilling({ pin: e.target.value })} /></Field>
              <ReadValue label="Country" value={draft.billing.country} />
              <ReadValue label="Billing GSTIN" value={draft.gstin || "—"} />
            </Grid>
          </Section>
          <Section title="Delivery Locations" subtitle="Used by Costing freight — freight itself is never stored here" collapsible={false} right={!dis ? <Button size="sm" variant="outline" onClick={() => upd({ deliveryLocations: [...draft.deliveryLocations, { code: `LOC-${draft.code.slice(-4)}${draft.deliveryLocations.length + 1}`, name: "", address: "", city: "", state: "Tamil Nadu", pin: "", isDefault: draft.deliveryLocations.length === 0 }] })}><PlusIcon /> Add Location</Button> : null}>
            {draft.deliveryLocations.length === 0 ? <p className="text-muted-foreground text-sm">No delivery locations yet.</p> : (
              <MiniTable head={[{ label: "Code" }, { label: "Location Name" }, { label: "Address" }, { label: "City" }, { label: "State" }, { label: "PIN" }, { label: "Default" }, { label: "" }]}>
                {draft.deliveryLocations.map((l, i) => (
                  <tr key={l.code}>
                    <td>{l.code}</td>
                    <td><Input className="h-9" disabled={dis} value={l.name} onChange={(e) => setLoc(i, { name: e.target.value })} /></td>
                    <td><Input className="h-9" disabled={dis} value={l.address} onChange={(e) => setLoc(i, { address: e.target.value })} /></td>
                    <td><Input className="h-9" disabled={dis} value={l.city} onChange={(e) => setLoc(i, { city: e.target.value })} /></td>
                    <td><SelectBox className="h-9" disabled={dis} value={l.state} onChange={(e) => setLoc(i, { state: e.target.value })}>{INDIAN_STATES.map((s) => <option key={s}>{s}</option>)}</SelectBox></td>
                    <td><Input className="h-9 w-24" disabled={dis} value={l.pin} onChange={(e) => setLoc(i, { pin: e.target.value })} /></td>
                    <td><input type="radio" name="defloc" disabled={dis} checked={l.isDefault} onChange={() => setLoc(i, { isDefault: true })} aria-label="Default location" /></td>
                    <td>{!dis ? <Button variant="ghost" size="icon" aria-label="Remove location" onClick={() => upd({ deliveryLocations: draft.deliveryLocations.filter((_, j) => j !== i) })}><Trash2Icon /></Button> : null}</td>
                  </tr>
                ))}
              </MiniTable>
            )}
          </Section>
        </>
      ) : null}

      {tab === "Associated Products & Profit" ? (
        <Section title="D / E · Associated Products & Customer-Specific Profit" subtitle="Profit lives on the customer–product mapping — Costing loads it automatically" collapsible={false} right={!dis ? <Button size="sm" onClick={() => setAssoc({ index: -1, value: { productId: "", customerItemCode: "", customerItemDescription: "", profitType: "Per Box", profitValue: 0, effectiveFrom: todayIso(), status: "Active" } })}><PlusIcon /> Associate Product</Button> : null}>
          {draft.products.length === 0 ? <Notice>No products are associated with this customer. Associate a product so it can be selected in Costing.</Notice> : (
            <MiniTable head={[{ label: "#" }, { label: "SKU" }, { label: "Product" }, { label: "Customer Item Code" }, { label: "Box Specification" }, { label: "Profit Type" }, { label: "Profit", align: "right" }, { label: "Effective From" }, { label: "Status" }, { label: "" }]}>
              {draft.products.map((m, i) => {
                const p = products.find((x) => x.id === m.productId);
                return (
                  <tr key={i}>
                    <td>{i + 1}</td><td className="font-medium">{p?.sku}</td><td>{p?.name}</td><td>{m.customerItemCode || "—"}</td><td className="text-xs">{p ? boxSpec(p) : ""}</td>
                    <td>{m.profitType}</td><td className="text-right tabular-nums">{profitLabel(m.profitType, m.profitValue)}</td><td>{dmy(m.effectiveFrom)}</td><td><StatusPill status={m.status} /></td>
                    <td className="whitespace-nowrap">{!dis ? <><Button size="sm" variant="ghost" onClick={() => setAssoc({ index: i, value: { ...m } })}>Edit</Button><Button size="sm" variant="ghost" onClick={() => upd({ products: draft.products.map((x, j) => (j === i ? { ...x, status: "Inactive" } : x)) })}>Remove</Button></> : null}</td>
                  </tr>
                );
              })}
            </MiniTable>
          )}
          <p className="text-muted-foreground text-xs">Removing an association only deactivates the mapping — the shared product and historical costings are untouched. Profit value cannot be negative; the percentage basis (markup vs margin) is set in Costing Parameters.</p>
        </Section>
      ) : null}

      {!readOnly ? (
        <StickyBar>
          <Button variant="outline" onClick={() => (isDirty ? setLeave(true) : onClose())}>Cancel</Button>
          <Button onClick={save}><SaveIcon /> Save Customer</Button>
        </StickyBar>
      ) : null}

      <ConfirmDialog open={leave} onOpenChange={setLeave} title="Discard unsaved changes?" description="You have unsaved customer changes. Leaving now will discard them." confirmLabel="Discard" variant="destructive" onConfirm={onClose} />

      <Modal size="lg" open={assoc !== null} onOpenChange={(o) => !o && setAssoc(null)} title="Associate product" description={`Customer: ${draft.name || draft.code}`} footer={<><Button variant="outline" onClick={() => setAssoc(null)}>Cancel</Button><Button onClick={saveAssoc}>Save Association</Button></>}>
        {assoc ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Product / SKU" required>
              <SelectBox disabled={assoc.index >= 0} value={assoc.value.productId} onChange={(e) => setAssoc({ ...assoc, value: { ...assoc.value, productId: e.target.value } })}>
                <option value="">Select product…</option>
                {products.filter((p) => p.status === "Active").map((p) => <option key={p.id} value={p.id}>{p.sku} – {p.name}</option>)}
              </SelectBox>
            </Field>
            {assoc.value.productId ? <p className="text-muted-foreground self-end pb-2 text-xs">{boxSpec(products.find((p) => p.id === assoc.value.productId)!)}</p> : null}
            <Field label="Customer Item Code"><Input value={assoc.value.customerItemCode} onChange={(e) => setAssoc({ ...assoc, value: { ...assoc.value, customerItemCode: e.target.value } })} /></Field>
            <Field label="Customer Item Description"><Input value={assoc.value.customerItemDescription} onChange={(e) => setAssoc({ ...assoc, value: { ...assoc.value, customerItemDescription: e.target.value } })} /></Field>
            <Field label="Profit Type" required><SelectBox value={assoc.value.profitType} onChange={(e) => setAssoc({ ...assoc, value: { ...assoc.value, profitType: e.target.value as ProfitType } })}>{PROFIT_TYPES.map((t) => <option key={t}>{t}</option>)}</SelectBox></Field>
            <Field label={`Profit Value (${assoc.value.profitType === "Percentage" ? "%" : assoc.value.profitType === "Per Kg" ? "₹/kg" : "₹/box"})`} required><NumberInput value={assoc.value.profitValue} onChange={(v) => setAssoc({ ...assoc, value: { ...assoc.value, profitValue: v } })} /></Field>
            <Field label="Profit Effective From"><Input type="date" value={assoc.value.effectiveFrom} onChange={(e) => setAssoc({ ...assoc, value: { ...assoc.value, effectiveFrom: e.target.value } })} /></Field>
            <Field label="Association Status"><SelectBox value={assoc.value.status} onChange={(e) => setAssoc({ ...assoc, value: { ...assoc.value, status: e.target.value as "Active" | "Inactive" } })}><option>Active</option><option>Inactive</option></SelectBox></Field>
            <Badge variant="outline">Illustrative · basis of % profit is a pending client decision</Badge>
          </div>
        ) : null}
      </Modal>
    </>
  );
}
