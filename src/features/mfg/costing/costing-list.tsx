"use client";

import { CopyIcon, EyeIcon, FlaskConicalIcon, HistoryIcon, MoreHorizontalIcon, PencilIcon, PlusIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import {
  DataGrid,
  Drawer,
  FilterBar,
  FilterField,
  KeyValues,
  PageTitle,
  SearchBox,
  SelectBox,
  StatCard,
  StatusPill,
  type Column,
} from "@/components/mfg/kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { ROUTES } from "@/constants/routes";

import { boxSpec } from "../calc";
import { boxQty, dmy, inr, kg, todayIso } from "../format";
import { newId, nextNumber, useAppStore } from "../store";
import { useFilters } from "../use-filters";
import type { Costing } from "../types";

export function CostingList() {
  const { costings, customers, products, revisions, save } = useAppStore();
  const router = useRouter();
  const { values, set, reset, resetKey } = useFilters({ q: "", customer: "", product: "", status: "", type: "", from: "", to: "" });
  const [quick, setQuick] = useState<Costing | null>(null);

  const productsForCustomer = values.customer
    ? products.filter((p) => customers.find((c) => c.id === values.customer)?.products.some((m) => m.productId === p.id))
    : products;

  const rows = costings
    .filter((c) => {
      const cust = customers.find((x) => x.id === c.customerId);
      const prod = products.find((x) => x.id === c.productId);
      const q = values.q.toLowerCase();
      return (
        (!q || [c.no, cust?.name, prod?.name, prod?.sku].some((t) => t?.toLowerCase().includes(q))) &&
        (!values.customer || c.customerId === values.customer) &&
        (!values.product || c.productId === values.product) &&
        (!values.status || c.status === values.status) &&
        (!values.type || (c.costingType ?? "Standard") === values.type) &&
        (!values.from || c.date >= values.from) &&
        (!values.to || c.date <= values.to)
      );
    })
    .sort((a, b) => b.date.localeCompare(a.date) || b.no.localeCompare(a.no));

  const ctx = (c: Costing) => {
    const customer = customers.find((x) => x.id === c.customerId);
    const product = products.find((x) => x.id === c.productId);
    const mapping = customer?.products.find((m) => m.productId === c.productId);
    return { customer, product, mapping, revs: revisions.filter((r) => r.costingId === c.id) };
  };

  const duplicate = (c: Costing) => {
    const copy: Costing = {
      ...structuredClone(c),
      id: newId("cst"),
      no: nextNumber("CST", costings.map((x) => x.no)),
      date: todayIso(),
      rateDate: todayIso(),
      status: "Draft",
      snapshot: null,
    };
    save("costings", copy);
    toast.success(`${copy.no} created as a draft copy of ${c.no}. The original is unchanged.`);
    router.push(`${ROUTES.COSTING}/${copy.id}?mode=edit`);
  };

  const columns: Column<Costing>[] = [
    { key: "sn", header: "S.No.", render: (_, i) => i + 1 },
    {
      key: "no", header: "Costing No.", sort: (c) => c.no,
      render: (c) => (
        <Link href={`${ROUTES.COSTING}/${c.id}`} className="text-primary font-semibold hover:underline">
          {c.no}
        </Link>
      ),
    },
    { key: "type", header: "Costing Type", render: (c) => (c.costingType ?? "Standard") },
    { key: "date", header: "Costing Date", sort: (c) => c.date, render: (c) => dmy(c.date) },
    { key: "cust", header: "Customer Name", sort: (c) => ctx(c).customer?.name ?? "", render: (c) => ctx(c).customer?.name ?? "—" },
    { key: "item", header: "Customer Item Code", render: (c) => ctx(c).mapping?.customerItemCode ?? "—" },
    { key: "sku", header: "SKU / Product Code", sort: (c) => ctx(c).product?.sku ?? "", render: (c) => ctx(c).product?.sku },
    { key: "pname", header: "Product Name", render: (c) => ctx(c).product?.name },
    { key: "spec", header: "Box Specifications", render: (c) => <span className="text-xs">{ctx(c).product ? boxSpec(ctx(c).product!) : "—"}</span> },
    { key: "qty", header: "Costing Qty", align: "right", sort: (c) => c.qty, render: (c) => boxQty(c.qty) },
    { key: "mfg", header: "Mfg Cost / Box", align: "right", sort: (c) => c.result?.mfgCost ?? 0, render: (c) => inr(c.result?.mfgCost) },
    { key: "profit", header: "Profit / Box", align: "right", render: (c) => inr(c.result?.profitPerBox) },
    { key: "sell", header: "Selling Price / Box", align: "right", sort: (c) => c.result?.sellingPrice ?? 0, render: (c) => <span className="font-semibold">{inr(c.result?.sellingPrice)}</span> },
    { key: "total", header: "Total Costing Value", align: "right", sort: (c) => c.result?.totalSellingValue ?? 0, render: (c) => inr(c.result?.totalSellingValue) },
    { key: "status", header: "Status", render: (c) => <StatusPill status={c.status} /> },
    {
      key: "actions", header: "Actions",
      render: (c) => (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" aria-label={`Actions for ${c.no}`}>
              <MoreHorizontalIcon />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => setQuick(c)}>
              <EyeIcon className="size-4" /> Quick View
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => router.push(`${ROUTES.COSTING}/${c.id}`)}>
              <EyeIcon className="size-4" /> View
            </DropdownMenuItem>
            {c.status === "Draft" ? (
              <DropdownMenuItem onSelect={() => router.push(`${ROUTES.COSTING}/${c.id}?mode=edit`)}>
                <PencilIcon className="size-4" /> Edit Draft
              </DropdownMenuItem>
            ) : null}
            <DropdownMenuItem onSelect={() => duplicate(c)}>
              <CopyIcon className="size-4" /> Duplicate
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => router.push(`${ROUTES.REENGINEERING_NEW}?costing=${c.id}`)}>
              <FlaskConicalIcon className="size-4" /> Re-Engineer
            </DropdownMenuItem>
            {ctx(c).revs.length > 0 ? (
              <DropdownMenuItem onSelect={() => router.push(`${ROUTES.REENGINEERING}?costing=${c.id}`)}>
                <HistoryIcon className="size-4" /> View Revisions ({ctx(c).revs.length})
              </DropdownMenuItem>
            ) : null}
          </DropdownMenuContent>
        </DropdownMenu>
      ),
    },
  ];

  const q = quick ? ctx(quick) : null;

  return (
    <>
      <PageTitle
        title="Costing Management"
        description="Find, review and open costing transactions. All calculations happen inside the costing workspace."
        actions={
          <Button asChild>
            <Link href={ROUTES.COSTING_NEW}>
              <PlusIcon /> New Costing
            </Link>
          </Button>
        }
      />

      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard label="Total Costings" value={costings.length} active={values.status === ""} onClick={() => set({ status: "" })} />
        <StatCard label="Draft Costings" value={costings.filter((c) => c.status === "Draft").length} tone="warning" active={values.status === "Draft"} onClick={() => set({ status: "Draft" })} />
        <StatCard label="Finalized Costings" value={costings.filter((c) => c.status === "Finalized").length} tone="success" active={values.status === "Finalized"} onClick={() => set({ status: "Finalized" })} />
      </div>

      <FilterBar onReset={reset}>
        <SearchBox value={values.q} onChange={(q) => set({ q })} placeholder="Search costing no., customer, product or SKU" />
        <FilterField label="Customer">
          <SelectBox
            value={values.customer}
            onChange={(e) => {
              const customer = e.target.value;
              const allowed = customer ? customers.find((c) => c.id === customer)?.products.map((m) => m.productId) ?? [] : null;
              set({ customer, product: allowed && !allowed.includes(values.product) ? "" : values.product });
            }}
          >
            <option value="">All Customers</option>
            {customers.filter((c) => c.status === "Active").map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </SelectBox>
        </FilterField>
        <FilterField label="Product / SKU">
          <SelectBox value={values.product} onChange={(e) => set({ product: e.target.value })}>
            <option value="">All Products</option>
            {productsForCustomer.map((p) => <option key={p.id} value={p.id}>{p.sku} – {p.name}</option>)}
          </SelectBox>
        </FilterField>
        <FilterField label="Costing Status" className="min-w-32">
          <SelectBox value={values.status} onChange={(e) => set({ status: e.target.value })}>
            <option value="">All</option>
            <option>Draft</option>
            <option>Finalized</option>
          </SelectBox>
        </FilterField>
        <FilterField label="Costing Type" className="min-w-32">
          <SelectBox value={values.type} onChange={(e) => set({ type: e.target.value })}>
            <option value="">All</option>
            <option>Standard</option>
            <option>Reverse</option>
          </SelectBox>
        </FilterField>
        <FilterField label="From Date" className="min-w-36"><Input type="date" value={values.from} onChange={(e) => set({ from: e.target.value })} /></FilterField>
        <FilterField label="To Date" className="min-w-36"><Input type="date" value={values.to} onChange={(e) => set({ to: e.target.value })} /></FilterField>
      </FilterBar>

      <DataGrid rows={rows} columns={columns} rowKey={(c) => c.id} resetKey={resetKey} />

      <Drawer
        open={quick !== null}
        onOpenChange={(o) => !o && setQuick(null)}
        title={quick?.no ?? ""}
        description="Quick reference — detailed editing stays in the costing workspace."
        footer={
          quick ? (
            <>
              <Button variant="outline" onClick={() => setQuick(null)}>Close</Button>
              <Button onClick={() => router.push(`${ROUTES.COSTING}/${quick.id}`)}>Open Full Costing</Button>
            </>
          ) : null
        }
      >
        {quick && q ? (
          <KeyValues
            items={[
              ["Costing Date", dmy(quick.date)],
              ["Status", <StatusPill key="s" status={quick.status} />],
              ["Customer", q.customer?.name ?? "—"],
              ["Product", `${q.product?.sku} – ${q.product?.name}`],
              ["Box Specification", q.product ? boxSpec(q.product) : "—"],
              ["Quantity", `${boxQty(quick.qty)} boxes`],
              ["Total Paper Weight", kg(quick.result?.totalMaterialKg, 1)],
              ["Mfg Cost / Box", inr(quick.result?.mfgCost)],
              ["Profit / Box", inr(quick.result?.profitPerBox)],
              ["Selling Price / Box", inr(quick.result?.sellingPrice)],
              ["Total Selling Value", inr(quick.result?.totalSellingValue)],
            ]}
          />
        ) : null}
      </Drawer>
    </>
  );
}
