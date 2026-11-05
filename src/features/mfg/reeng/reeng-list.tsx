"use client";

import { EyeIcon, GitCompareIcon, HistoryIcon, MoreHorizontalIcon, PencilIcon, PlusIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { DataGrid, Drawer, FilterBar, FilterField, KeyValues, PageTitle, SearchBox, SelectBox, StatCard, StatusPill, type Column } from "@/components/mfg/kit";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { ROUTES } from "@/constants/routes";

import { boxSpec } from "../calc";
import { dmy, inr, kg, signedInr } from "../format";
import { useAppStore } from "../store";
import { useFilters } from "../use-filters";
import type { Revision } from "../types";
import { CostingPicker } from "./costing-picker";

/** Sign plus a text indicator — never colour alone. */
export function CostDifference({ diff }: { diff: number }) {
  const rounded = Math.round(diff * 100) / 100;
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
      <span className="font-semibold">{signedInr(rounded)}</span>
      <Badge variant={rounded < 0 ? "success" : rounded > 0 ? "warning" : "neutral"}>
        {rounded < 0 ? "▼ Saving" : rounded > 0 ? "▲ Increase" : "● No change"}
      </Badge>
    </span>
  );
}

export function ReengList() {
  const { revisions, costings, customers, products } = useAppStore();
  const router = useRouter();
  const { values, set, reset, resetKey } = useFilters({ q: "", costing: "", customer: "", product: "", status: "", from: "", to: "" });
  const [quick, setQuick] = useState<Revision | null>(null);
  const [picker, setPicker] = useState(false);

  const info = (r: Revision) => {
    const costing = costings.find((c) => c.id === r.costingId);
    return { costing, customer: customers.find((c) => c.id === costing?.customerId), product: products.find((p) => p.id === costing?.productId) };
  };

  const productsForCustomer = values.customer
    ? products.filter((p) => customers.find((c) => c.id === values.customer)?.products.some((m) => m.productId === p.id))
    : products;
  const costingsForCustomer = values.customer ? costings.filter((c) => c.customerId === values.customer) : costings;

  const rows = revisions
    .filter((r) => {
      const { costing, customer, product } = info(r);
      const q = values.q.toLowerCase();
      return (
        (!q || [r.no, costing?.no, customer?.name, product?.sku].some((t) => t?.toLowerCase().includes(q))) &&
        (!values.costing || r.costingId === values.costing) &&
        (!values.customer || costing?.customerId === values.customer) &&
        (!values.product || costing?.productId === values.product) &&
        (!values.status || r.status === values.status) &&
        (!values.from || r.date >= values.from) &&
        (!values.to || r.date <= values.to)
      );
    })
    .sort((a, b) => b.date.localeCompare(a.date));

  const diffOf = (r: Revision) => (r.result?.mfgCost ?? 0) - (info(r).costing?.result?.mfgCost ?? 0);

  const columns: Column<Revision>[] = [
    { key: "sn", header: "S.No.", render: (_, i) => i + 1 },
    { key: "no", header: "Re-Engineering No.", sort: (r) => r.no, render: (r) => <Link className="text-primary font-semibold hover:underline" href={`${ROUTES.REENGINEERING}/${r.id}`}>{r.no}</Link> },
    { key: "date", header: "Revision Date", sort: (r) => r.date, render: (r) => dmy(r.date) },
    { key: "orig", header: "Original Costing No.", render: (r) => <Link className="text-primary hover:underline" href={`${ROUTES.COSTING}/${r.costingId}`}>{info(r).costing?.no}</Link> },
    { key: "cust", header: "Customer", render: (r) => info(r).customer?.name },
    { key: "sku", header: "SKU / Product", render: (r) => <span>{info(r).product?.sku}<span className="text-muted-foreground block text-xs">{info(r).product?.name}</span></span> },
    { key: "spec", header: "Box Specification", render: (r) => <span className="text-xs">{info(r).product ? boxSpec(info(r).product!) : ""}</span> },
    { key: "rev", header: "Revision No.", render: (r) => r.revNo },
    { key: "oc", header: "Original Cost / Box", align: "right", render: (r) => inr(info(r).costing?.result?.mfgCost) },
    { key: "rc", header: "Revised Cost / Box", align: "right", render: (r) => inr(r.result?.mfgCost) },
    { key: "diff", header: "Cost Difference / Box", align: "right", sort: diffOf, render: (r) => <CostDifference diff={diffOf(r)} /> },
    { key: "rs", header: "Revised Selling Price", align: "right", render: (r) => inr(r.finalPriceOverride && r.finalPriceOverride > 0 ? r.finalPriceOverride : r.result?.sellingPrice) },
    { key: "q", header: "Quality Result", render: (r) => <StatusPill status={r.quality} /> },
    { key: "st", header: "Status", render: (r) => <StatusPill status={r.status} /> },
    {
      key: "act",
      header: "Actions",
      render: (r) => (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" aria-label={`Actions for ${r.no}`}>
              <MoreHorizontalIcon />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => setQuick(r)}><EyeIcon className="size-4" /> Quick View</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => router.push(`${ROUTES.REENGINEERING}/${r.id}`)}><EyeIcon className="size-4" /> View</DropdownMenuItem>
            {r.status === "Draft" ? <DropdownMenuItem onSelect={() => router.push(`${ROUTES.REENGINEERING}/${r.id}?mode=edit`)}><PencilIcon className="size-4" /> Edit</DropdownMenuItem> : null}
            <DropdownMenuItem onSelect={() => router.push(`${ROUTES.REENGINEERING}/${r.id}?tab=Cost+Comparison`)}><GitCompareIcon className="size-4" /> Compare</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => router.push(`${ROUTES.COSTING}/${r.costingId}`)}>Open Original Costing</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => set({ costing: r.costingId })}><HistoryIcon className="size-4" /> View Revision History</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      ),
    },
  ];

  const qi = quick ? info(quick) : null;

  return (
    <>
      <PageTitle
        title="Quality Re-Engineering"
        description="Paper-grade revision scenarios created from existing costings. Original costings are never modified."
        actions={<Button onClick={() => setPicker(true)}><PlusIcon /> New Re-Engineering</Button>}
      />

      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard label="Total Re-Engineering Transactions" value={revisions.length} active={!values.status} onClick={() => set({ status: "" })} />
        <StatCard label="Draft Revisions" value={revisions.filter((r) => r.status === "Draft").length} tone="warning" active={values.status === "Draft"} onClick={() => set({ status: "Draft" })} />
        <StatCard label="Finalized Revisions" value={revisions.filter((r) => r.status === "Finalized").length} tone="success" active={values.status === "Finalized"} onClick={() => set({ status: "Finalized" })} />
      </div>

      <FilterBar onReset={reset}>
        <SearchBox value={values.q} onChange={(q) => set({ q })} placeholder="Search re-engineering no., costing no., customer or SKU" />
        <FilterField label="Original Costing No.">
          <SelectBox value={values.costing} onChange={(e) => set({ costing: e.target.value })}>
            <option value="">All</option>
            {costingsForCustomer.map((c) => <option key={c.id} value={c.id}>{c.no}</option>)}
          </SelectBox>
        </FilterField>
        <FilterField label="Customer">
          <SelectBox
            value={values.customer}
            onChange={(e) => {
              const customer = e.target.value;
              const allowed = customer ? customers.find((c) => c.id === customer)?.products.map((m) => m.productId) ?? [] : null;
              const costing = costings.find((c) => c.id === values.costing);
              set({
                customer,
                product: allowed && !allowed.includes(values.product) ? "" : values.product,
                costing: customer && costing && costing.customerId !== customer ? "" : values.costing,
              });
            }}
          >
            <option value="">All Customers</option>
            {customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </SelectBox>
        </FilterField>
        <FilterField label="Product / SKU">
          <SelectBox value={values.product} onChange={(e) => set({ product: e.target.value })}>
            <option value="">All Products</option>
            {productsForCustomer.map((p) => <option key={p.id} value={p.id}>{p.sku}</option>)}
          </SelectBox>
        </FilterField>
        <FilterField label="Revision Status" className="min-w-32">
          <SelectBox value={values.status} onChange={(e) => set({ status: e.target.value })}>
            <option value="">All</option>
            <option>Draft</option>
            <option>Finalized</option>
          </SelectBox>
        </FilterField>
        <FilterField label="From Date" className="min-w-36"><Input type="date" value={values.from} onChange={(e) => set({ from: e.target.value })} /></FilterField>
        <FilterField label="To Date" className="min-w-36"><Input type="date" value={values.to} onChange={(e) => set({ to: e.target.value })} /></FilterField>
      </FilterBar>

      <DataGrid rows={rows} columns={columns} rowKey={(r) => r.id} resetKey={resetKey} />

      <Dialog open={picker} onOpenChange={setPicker}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>New Re-Engineering – select original costing</DialogTitle>
            <DialogDescription>Choose a saved costing. Customer, product, paper layers and profit load automatically.</DialogDescription>
          </DialogHeader>
          <DialogBody>
            <CostingPicker onCancel={() => setPicker(false)} onContinue={(id) => router.push(`${ROUTES.REENGINEERING_NEW}?costing=${id}`)} />
          </DialogBody>
        </DialogContent>
      </Dialog>

      <Drawer
        open={quick !== null}
        onOpenChange={(o) => !o && setQuick(null)}
        title={quick?.no ?? ""}
        description="Read-only quick view"
        footer={
          quick ? (
            <>
              <Button variant="outline" onClick={() => setQuick(null)}>Close</Button>
              <Button variant="secondary" onClick={() => router.push(`${ROUTES.REENGINEERING}/${quick.id}?tab=Cost+Comparison`)}>Compare</Button>
              <Button onClick={() => router.push(`${ROUTES.REENGINEERING}/${quick.id}`)}>Open Full Revision</Button>
            </>
          ) : null
        }
      >
        {quick && qi ? (
          <>
            <KeyValues
              items={[
                ["Original Costing", qi.costing?.no], ["Customer", qi.customer?.name], ["Product", qi.product?.sku], ["Revision", quick.revNo],
                ["Date", dmy(quick.date)], ["Status", <StatusPill key="s" status={quick.status} />],
              ]}
            />
            <p className="text-sm font-semibold">Quality &amp; weight</p>
            <KeyValues
              items={[
                ["Required strength", `${qi.product?.bursting} kg/cm²`],
                ["Theoretical (demo)", quick.theoreticalStrength === null ? "—" : `${quick.theoreticalStrength} kg/cm²`],
                ["Quality result", <StatusPill key="q" status={quick.quality} />],
                ["Original board weight", kg(qi.costing?.result?.boardWeight)],
                ["Revised board weight", kg(quick.result?.boardWeight)],
              ]}
            />
            <p className="text-sm font-semibold">Cost</p>
            <KeyValues
              items={[
                ["Original cost / box", inr(qi.costing?.result?.mfgCost)], ["Revised cost / box", inr(quick.result?.mfgCost)],
                ["Difference", <CostDifference key="d" diff={diffOf(quick)} />], ["Revised selling price", inr(quick.result?.sellingPrice)],
              ]}
            />
            <p className="text-muted-foreground text-xs">A lower cost does not mean the revision meets the quality requirement — check the quality result separately.</p>
          </>
        ) : null}
      </Drawer>
    </>
  );
}
