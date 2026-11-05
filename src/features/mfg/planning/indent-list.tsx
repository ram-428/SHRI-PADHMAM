"use client";

import { FileTextIcon, MoreHorizontalIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { DataGrid, FilterBar, FilterField, PageTitle, SearchBox, SelectBox, StatCard, StatusPill, type Column } from "@/components/mfg/kit";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { ROUTES } from "@/constants/routes";

import { dmy, kg } from "../format";
import { planSummary, requirements } from "../planning";
import { useAppStore } from "../store";
import { useFilters } from "../use-filters";
import type { PurchasePlan } from "../types";

interface IndentRow {
  plan: PurchasePlan;
  no: string;
  date: string;
  requiredBy: string;
  status: "Prepared" | "Not Prepared";
  materials: number;
  qty: number;
}

/** Purchase indents across all plans. Indents are prepared inside a plan workspace; this list only finds and opens them. */
export function IndentList() {
  const { plans, products, boms, snapshots } = useAppStore();
  const router = useRouter();
  const { values, set, reset, resetKey } = useFilters({ q: "", status: "", product: "" });

  const all: IndentRow[] = plans.flatMap((plan) => {
    if (plan.indent) {
      return [{ plan, no: plan.indent.no, date: plan.indent.date, requiredBy: plan.indent.requiredBy, status: plan.indent.status, materials: plan.indent.lines.length, qty: plan.indent.lines.reduce((s, l) => s + l.qty, 0) }];
    }
    if (!plan.calculated) return [];
    const bom = boms.find((b) => b.id === plan.bomId) ?? boms.find((b) => b.productId === plan.productId && b.status === "Active");
    const sum = planSummary(requirements(bom, plan.qty, snapshots.find((s) => s.id === plan.snapshotId)));
    return sum.shortageCount > 0
      ? [{ plan, no: "—", date: "", requiredBy: "", status: "Not Prepared" as const, materials: sum.shortageCount, qty: sum.shortage ?? 0 }]
      : [];
  });

  const rows = all
    .filter((r) => {
      const q = values.q.toLowerCase();
      const prod = products.find((p) => p.id === r.plan.productId);
      return (
        (!q || [r.no, r.plan.no, prod?.sku, prod?.name].some((t) => t?.toLowerCase().includes(q))) &&
        (!values.status || r.status === values.status) &&
        (!values.product || r.plan.productId === values.product)
      );
    })
    .sort((a, b) => (b.date || "9").localeCompare(a.date || "9"));

  const open = (r: IndentRow) => router.push(`${ROUTES.PURCHASE_PLANNING}/${r.plan.id}?tab=Purchase+Indent${r.status === "Not Prepared" ? "&mode=edit" : ""}`);

  const columns: Column<IndentRow>[] = [
    { key: "sn", header: "S.No.", render: (_, i) => i + 1 },
    { key: "no", header: "Indent Number", sort: (r) => r.no, render: (r) => (r.status === "Prepared" ? <Link href={`${ROUTES.PURCHASE_PLANNING}/${r.plan.id}?tab=Purchase+Indent`} className="text-primary font-semibold hover:underline">{r.no}</Link> : <span className="text-muted-foreground">Not yet prepared</span>) },
    { key: "date", header: "Indent Date", sort: (r) => r.date, render: (r) => (r.date ? dmy(r.date) : "—") },
    { key: "by", header: "Required By", render: (r) => (r.requiredBy ? dmy(r.requiredBy) : "—") },
    { key: "plan", header: "Purchase Plan", sort: (r) => r.plan.no, render: (r) => <Link href={`${ROUTES.PURCHASE_PLANNING}/${r.plan.id}`} className="text-primary hover:underline">{r.plan.no}</Link> },
    { key: "prod", header: "Product", render: (r) => { const p = products.find((x) => x.id === r.plan.productId); return p ? `${p.sku} – ${p.name}` : "—"; } },
    { key: "mat", header: "Materials", align: "right", render: (r) => r.materials },
    { key: "qty", header: "Indent Qty", align: "right", sort: (r) => r.qty, render: (r) => kg(r.qty, 1) },
    { key: "status", header: "Status", render: (r) => <StatusPill status={r.status} /> },
    {
      key: "act", header: "Actions",
      render: (r) => (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" aria-label={`Actions for ${r.plan.no}`}><MoreHorizontalIcon /></Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => open(r)}><FileTextIcon className="size-4" /> {r.status === "Prepared" ? "View Indent" : "Prepare Indent"}</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => router.push(`${ROUTES.PURCHASE_PLANNING}/${r.plan.id}`)}>Open Purchase Plan</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      ),
    },
  ];

  return (
    <>
      <PageTitle title="Purchase Indents" description="Material indents raised from purchase plan shortages. Preparation happens inside the plan workspace — no purchase orders are created here." />
      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard label="Total Indents" value={all.filter((r) => r.status === "Prepared").length} active={values.status === "Prepared"} onClick={() => set({ status: "Prepared" })} />
        <StatCard label="Pending Indents" value={all.filter((r) => r.status === "Not Prepared").length} tone="warning" active={values.status === "Not Prepared"} onClick={() => set({ status: "Not Prepared" })} />
        <StatCard label="All Plans with Shortage" value={all.length} active={values.status === ""} onClick={() => set({ status: "" })} />
      </div>
      <FilterBar onReset={reset}>
        <SearchBox value={values.q} onChange={(q) => set({ q })} placeholder="Search indent, plan, product or SKU" />
        <FilterField label="Product / SKU">
          <SelectBox value={values.product} onChange={(e) => set({ product: e.target.value })}>
            <option value="">All Products</option>
            {products.map((p) => <option key={p.id} value={p.id}>{p.sku} – {p.name}</option>)}
          </SelectBox>
        </FilterField>
        <FilterField label="Indent Status" className="min-w-36">
          <SelectBox value={values.status} onChange={(e) => set({ status: e.target.value })}>
            <option value="">All</option>
            <option>Prepared</option>
            <option>Not Prepared</option>
          </SelectBox>
        </FilterField>
      </FilterBar>
      <DataGrid rows={rows} columns={columns} rowKey={(r) => r.plan.id} resetKey={resetKey} />
    </>
  );
}
