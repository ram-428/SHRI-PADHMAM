"use client";

import Link from "next/link";

import { DataGrid, FilterBar, FilterField, PageTitle, SearchBox, SelectBox, StatusPill, type Column } from "@/components/mfg/kit";
import { Input } from "@/components/ui/input";
import { ROUTES } from "@/constants/routes";

import { normalizedPerKg } from "../calc";
import { dmy, inr, todayIso } from "../format";
import { useAppStore } from "../store";
import { useFilters } from "../use-filters";
import type { SupplierRate } from "../types";

/** Read-only view of every supplier paper rate ever recorded. Rates are never overwritten — a new rate closes the old one. */
export function RateHistory() {
  const { rates, suppliers, materials } = useAppStore();
  const { values, set, reset, resetKey } = useFilters({ q: "", supplier: "", material: "", state: "", from: "", to: "" });
  const today = todayIso();

  const stateOf = (r: SupplierRate) => (r.from > today ? "Upcoming" : r.to && r.to < today ? "Expired" : "Active");

  const rows = rates
    .filter((r) => {
      const s = suppliers.find((x) => x.id === r.supplierId);
      const m = materials.find((x) => x.id === r.materialId);
      const q = values.q.toLowerCase();
      return (
        (!q || [s?.name, s?.code, m?.code, m?.name, r.supplierMaterialCode, r.ref].some((t) => t?.toLowerCase().includes(q))) &&
        (!values.supplier || r.supplierId === values.supplier) &&
        (!values.material || r.materialId === values.material) &&
        (!values.state || stateOf(r) === values.state) &&
        (!values.from || r.from >= values.from) &&
        (!values.to || r.from <= values.to)
      );
    })
    .sort((a, b) => b.from.localeCompare(a.from));

  const columns: Column<SupplierRate>[] = [
    { key: "sn", header: "S.No.", render: (_, i) => i + 1 },
    {
      key: "sup", header: "Supplier / Mill", sort: (r) => suppliers.find((s) => s.id === r.supplierId)?.name ?? "",
      render: (r) => {
        const s = suppliers.find((x) => x.id === r.supplierId);
        return s ? <Link href={`${ROUTES.SUPPLIERS}?view=${s.id}`} className="text-primary hover:underline">{s.name}</Link> : "—";
      },
    },
    {
      key: "mat", header: "Paper Material", sort: (r) => materials.find((m) => m.id === r.materialId)?.code ?? "",
      render: (r) => {
        const m = materials.find((x) => x.id === r.materialId);
        return m ? `${m.code} · ${m.gsm} GSM / ${m.bf} BF / ${m.shade}` : "—";
      },
    },
    { key: "smc", header: "Supplier Material Code", render: (r) => r.supplierMaterialCode || "—" },
    { key: "rate", header: "Paper Rate", align: "right", sort: (r) => r.rate, render: (r) => `${inr(r.rate)} ${r.uom === "₹/kg" ? "/ kg" : "/ tonne"}` },
    { key: "norm", header: "Normalized ₹ / Kg", align: "right", sort: (r) => normalizedPerKg(r), render: (r) => inr(normalizedPerKg(r), 3) },
    { key: "gst", header: "GST", render: (r) => r.gst },
    { key: "fr", header: "Freight", render: (r) => r.freight },
    { key: "from", header: "Effective From", sort: (r) => r.from, render: (r) => dmy(r.from) },
    { key: "to", header: "Effective To", render: (r) => (r.to ? dmy(r.to) : "Open") },
    { key: "ref", header: "Source Ref", render: (r) => r.ref || "—" },
    { key: "state", header: "Status", render: (r) => <StatusPill status={stateOf(r)} /> },
  ];

  return (
    <>
      <PageTitle title="Paper Rate History" description="Every supplier paper rate with its effective period. Finalized costings keep the rate they used — history is never overwritten." />
      <FilterBar onReset={reset}>
        <SearchBox value={values.q} onChange={(q) => set({ q })} placeholder="Search supplier, material, supplier code or reference" />
        <FilterField label="Supplier / Mill">
          <SelectBox value={values.supplier} onChange={(e) => set({ supplier: e.target.value })}>
            <option value="">All Suppliers</option>
            {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </SelectBox>
        </FilterField>
        <FilterField label="Paper Material">
          <SelectBox value={values.material} onChange={(e) => set({ material: e.target.value })}>
            <option value="">All Materials</option>
            {materials.filter((m) => m.category === "Paper").map((m) => <option key={m.id} value={m.id}>{m.code}</option>)}
          </SelectBox>
        </FilterField>
        <FilterField label="Rate Status" className="min-w-32">
          <SelectBox value={values.state} onChange={(e) => set({ state: e.target.value })}>
            <option value="">All</option>
            <option>Active</option>
            <option>Upcoming</option>
            <option>Expired</option>
          </SelectBox>
        </FilterField>
        <FilterField label="Effective From" className="min-w-36"><Input type="date" value={values.from} onChange={(e) => set({ from: e.target.value })} /></FilterField>
        <FilterField label="Effective To" className="min-w-36"><Input type="date" value={values.to} onChange={(e) => set({ to: e.target.value })} /></FilterField>
      </FilterBar>
      <DataGrid rows={rows} columns={columns} rowKey={(r) => r.id} resetKey={resetKey} />
    </>
  );
}
