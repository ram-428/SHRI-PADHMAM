"use client";

import { EyeIcon, FileTextIcon, MoreHorizontalIcon, PencilIcon, PlusIcon, TableIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { DataGrid, Drawer, FilterBar, FilterField, KeyValues, PageTitle, SearchBox, SelectBox, StatCard, StatusPill, type Column } from "@/components/mfg/kit";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { ROUTES } from "@/constants/routes";

import { boxSpec } from "../calc";
import { boxQty, dmy, kg } from "../format";
import { availabilityOf, planSummary, requirements, type Availability } from "../planning";
import { useAppStore } from "../store";
import { useFilters } from "../use-filters";
import type { PurchasePlan } from "../types";

export function PlanList() {
  const { plans, products, boms, snapshots } = useAppStore();
  const router = useRouter();
  const { values, set, reset, resetKey } = useFilters({ q: "", plan: "", product: "", type: "", status: "", avail: "", indent: "", from: "", to: "" });
  const [quick, setQuick] = useState<PurchasePlan | null>(null);

  const derive = (p: PurchasePlan) => {
    const product = products.find((x) => x.id === p.productId);
    const bom = boms.find((b) => b.id === p.bomId) ?? boms.find((b) => b.productId === p.productId && b.status === "Active");
    const snapshot = snapshots.find((s) => s.id === p.snapshotId);
    const reqs = p.calculated ? requirements(bom, p.qty, snapshot) : [];
    const summary = planSummary(reqs);
    const availability: Availability = availabilityOf(p, reqs);
    return { product, bom, snapshot, reqs, summary, availability, indentStatus: p.indent ? "Prepared" : "Not Prepared" };
  };

  const rows = plans
    .filter((p) => {
      const d = derive(p);
      const q = values.q.toLowerCase();
      return (
        (!q || [p.no, d.product?.sku, d.product?.name, p.indent?.no].some((t) => t?.toLowerCase().includes(q))) &&
        (!values.plan || p.id === values.plan) &&
        (!values.product || p.productId === values.product) &&
        (!values.type || d.product?.boxType === values.type) &&
        (!values.status || p.status === values.status) &&
        (!values.avail || d.availability === values.avail) &&
        (!values.indent || d.indentStatus === values.indent) &&
        (!values.from || p.date >= values.from) &&
        (!values.to || p.date <= values.to)
      );
    })
    .sort((a, b) => b.date.localeCompare(a.date) || b.no.localeCompare(a.no));

  const shortagePlans = plans.filter((p) => derive(p).availability === "Shortage Identified").length;
  const boxTypes = [...new Set(products.map((p) => p.boxType))];

  const dash = (v: number | null) => (v === null ? "—" : kg(v, 0));

  const columns: Column<PurchasePlan>[] = [
    { key: "sn", header: "S.No.", render: (_, i) => i + 1 },
    { key: "no", header: "Purchase Plan No.", sort: (p) => p.no, render: (p) => <Link href={`${ROUTES.PURCHASE_PLANNING}/${p.id}`} className="text-primary font-semibold hover:underline">{p.no}</Link> },
    { key: "date", header: "Planning Date", sort: (p) => p.date, render: (p) => dmy(p.date) },
    { key: "sku", header: "Product / SKU", render: (p) => <span>{derive(p).product?.sku}<span className="text-muted-foreground block text-xs">{derive(p).product?.name}</span></span> },
    { key: "spec", header: "Box Specifications", render: (p) => <span className="text-xs">{derive(p).product ? boxSpec(derive(p).product!) : ""}</span> },
    { key: "qty", header: "Planned Qty", align: "right", sort: (p) => p.qty, render: (p) => `${boxQty(p.qty)} Boxes` },
    { key: "bom", header: "BOM / Version", render: (p) => <span className="text-xs">{derive(p).bom?.no ?? "—"} · {derive(p).bom?.version ?? "—"}</span> },
    { key: "req", header: "Required Material", align: "right", render: (p) => (p.calculated ? dash(derive(p).summary.required) : "—") },
    { key: "av", header: "Available Stock", align: "right", render: (p) => (p.calculated ? dash(derive(p).summary.available) : "—") },
    { key: "pm", header: "Pending Mill Stock", align: "right", render: (p) => (p.calculated ? dash(derive(p).summary.pending) : "—") },
    { key: "sc", header: "Shortage Materials", align: "right", render: (p) => (p.calculated && derive(p).availability !== "Data Incomplete" ? derive(p).summary.shortageCount : "—") },
    { key: "ts", header: "Total Shortage", align: "right", render: (p) => (p.calculated ? dash(derive(p).summary.shortage) : "—") },
    { key: "ma", header: "Material Availability", render: (p) => <StatusPill status={derive(p).availability} /> },
    { key: "ind", header: "Indent", render: (p) => (p.indent ? <Link href={`${ROUTES.PURCHASE_PLANNING}/${p.id}?tab=Purchase+Indent`} className="text-primary hover:underline">{p.indent.no}</Link> : <StatusPill status="Not Prepared" />) },
    { key: "st", header: "Plan Status", render: (p) => <StatusPill status={p.status} /> },
    {
      key: "act", header: "Actions",
      render: (p) => {
        const d = derive(p);
        return (
          <DropdownMenu>
            <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" aria-label={`Actions for ${p.no}`}><MoreHorizontalIcon /></Button></DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={() => setQuick(p)}><EyeIcon className="size-4" /> Quick View</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => router.push(`${ROUTES.PURCHASE_PLANNING}/${p.id}`)}><EyeIcon className="size-4" /> View Plan</DropdownMenuItem>
              {p.status === "Draft" ? <DropdownMenuItem onSelect={() => router.push(`${ROUTES.PURCHASE_PLANNING}/${p.id}?mode=edit`)}><PencilIcon className="size-4" /> Edit Draft</DropdownMenuItem> : null}
              {p.calculated ? <DropdownMenuItem onSelect={() => router.push(`${ROUTES.PURCHASE_PLANNING}/${p.id}?tab=Shortage+Comparison`)}><TableIcon className="size-4" /> View Material Requirements</DropdownMenuItem> : null}
              {p.status === "Completed" && d.summary.shortageCount > 0 && !p.indent ? <DropdownMenuItem onSelect={() => router.push(`${ROUTES.PURCHASE_PLANNING}/${p.id}?tab=Purchase+Indent`)}><FileTextIcon className="size-4" /> Prepare Indent</DropdownMenuItem> : null}
              {p.indent ? <DropdownMenuItem onSelect={() => router.push(`${ROUTES.PURCHASE_PLANNING}/${p.id}?tab=Purchase+Indent`)}><FileTextIcon className="size-4" /> View Indent</DropdownMenuItem> : null}
              {p.calculated ? <DropdownMenuItem onSelect={() => router.push(`${ROUTES.PURCHASE_PLANNING}/${p.id}?tab=Stock+Availability`)}>View Stock Source</DropdownMenuItem> : null}
            </DropdownMenuContent>
          </DropdownMenu>
        );
      },
    },
  ];

  const qd = quick ? derive(quick) : null;

  return (
    <>
      <PageTitle
        title="Purchase Planning & Indent"
        description="Plan raw-material requirements for a product and quantity, compare them with stock, and prepare an indent — all inside one workspace."
        actions={<Button asChild><Link href={ROUTES.PURCHASE_PLANNING_NEW}><PlusIcon /> New Purchase Plan</Link></Button>}
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Total Purchase Plans" value={plans.length} active={!values.status && !values.avail && !values.indent} onClick={() => set({ status: "", avail: "", indent: "" })} />
        <StatCard label="Draft Plans" value={plans.filter((p) => p.status === "Draft").length} tone="warning" active={values.status === "Draft"} onClick={() => set({ status: "Draft" })} />
        <StatCard label="Plans with Shortage" value={shortagePlans} tone="warning" active={values.avail === "Shortage Identified"} onClick={() => set({ avail: "Shortage Identified" })} />
        <StatCard label="Pending Indents" value={plans.filter((p) => p.indent?.status === "Prepared").length} hint="Prepared indents" active={values.indent === "Prepared"} onClick={() => set({ indent: "Prepared" })} />
      </div>

      <FilterBar onReset={reset}>
        <SearchBox value={values.q} onChange={(q) => set({ q })} placeholder="Search plan no., product code/name or indent no." />
        <FilterField label="Purchase Plan No.">
          <SelectBox value={values.plan} onChange={(e) => set({ plan: e.target.value })}><option value="">All</option>{plans.map((p) => <option key={p.id} value={p.id}>{p.no}</option>)}</SelectBox>
        </FilterField>
        <FilterField label="Product / SKU">
          <SelectBox value={values.product} onChange={(e) => set({ product: e.target.value })}><option value="">All Products</option>{products.map((p) => <option key={p.id} value={p.id}>{p.sku}</option>)}</SelectBox>
        </FilterField>
        <FilterField label="Product Type">
          <SelectBox value={values.type} onChange={(e) => set({ type: e.target.value })}><option value="">All</option>{boxTypes.map((t) => <option key={t}>{t}</option>)}</SelectBox>
        </FilterField>
        <FilterField label="Plan Status" className="min-w-32">
          <SelectBox value={values.status} onChange={(e) => set({ status: e.target.value })}><option value="">All</option><option>Draft</option><option>Completed</option></SelectBox>
        </FilterField>
        <FilterField label="Material Availability">
          <SelectBox value={values.avail} onChange={(e) => set({ avail: e.target.value })}>
            <option value="">All</option><option>Sufficient Stock</option><option>Shortage Identified</option><option>Data Incomplete</option><option>Not Calculated</option>
          </SelectBox>
        </FilterField>
        <FilterField label="Indent Status" className="min-w-32">
          <SelectBox value={values.indent} onChange={(e) => set({ indent: e.target.value })}><option value="">All</option><option>Not Prepared</option><option>Prepared</option></SelectBox>
        </FilterField>
        <FilterField label="From Date" className="min-w-36"><Input type="date" value={values.from} onChange={(e) => set({ from: e.target.value })} /></FilterField>
        <FilterField label="To Date" className="min-w-36"><Input type="date" value={values.to} onChange={(e) => set({ to: e.target.value })} /></FilterField>
      </FilterBar>

      <DataGrid rows={rows} columns={columns} rowKey={(p) => p.id} resetKey={resetKey} />
      <p className="text-muted-foreground text-xs">A dash (—) means data is not available or not calculated — it is never shown as zero shortage. Material totals are only summed when units are compatible.</p>

      <Drawer
        open={quick !== null}
        onOpenChange={(o) => !o && setQuick(null)}
        title={quick?.no ?? ""}
        description="Purchase planning summary"
        footer={
          quick ? (
            <>
              <Button variant="outline" onClick={() => setQuick(null)}>Close</Button>
              <Button variant="secondary" onClick={() => router.push(`${ROUTES.PURCHASE_PLANNING}/${quick.id}?tab=Shortage+Comparison`)}>View Material Comparison</Button>
              <Button variant="secondary" onClick={() => router.push(`${ROUTES.PURCHASE_PLANNING}/${quick.id}?tab=Purchase+Indent`)}>{quick.indent ? "View" : "Prepare"} Indent</Button>
              <Button onClick={() => router.push(`${ROUTES.PURCHASE_PLANNING}/${quick.id}`)}>Open Full Plan</Button>
            </>
          ) : null
        }
      >
        {quick && qd ? (
          <>
            <p className="text-sm font-semibold">A · Planning information</p>
            <KeyValues items={[["Plan date", dmy(quick.date)], ["Status", <StatusPill key="s" status={quick.status} />], ["Product", `${qd.product?.sku} – ${qd.product?.name}`], ["Quantity", `${boxQty(quick.qty)} boxes`], ["BOM", `${qd.bom?.no ?? "—"} ${qd.bom?.version ?? ""}`]]} />
            <p className="text-sm font-semibold">B · Stock reference</p>
            <KeyValues items={[["Source", qd.snapshot?.source ?? "—"], ["Snapshot", qd.snapshot?.ref ?? "—"], ["Stock as-of", dmy(qd.snapshot?.asOf)], ["Imported", dmy(qd.snapshot?.importedOn)]]} />
            <p className="text-sm font-semibold">C · Material summary</p>
            <KeyValues items={[["Materials", quick.calculated ? qd.summary.materials : "—"], ["Required", quick.calculated ? dash(qd.summary.required) : "—"], ["Shortage materials", quick.calculated && qd.availability !== "Data Incomplete" ? qd.summary.shortageCount : "—"], ["Total shortage", quick.calculated ? dash(qd.summary.shortage) : "—"], ["Availability", <StatusPill key="a" status={qd.availability} />]]} />
            <p className="text-sm font-semibold">D · Indent</p>
            <KeyValues items={[["Indent no.", quick.indent?.no ?? "—"], ["Indent date", dmy(quick.indent?.date)], ["Status", <StatusPill key="i" status={qd.indentStatus} />]]} />
          </>
        ) : null}
      </Drawer>
    </>
  );
}
