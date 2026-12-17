"use client";

import { DownloadIcon, PlusIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";

import {
  DataGrid,
  FilterBar,
  FilterField,
  PageTitle,
  SearchBox,
  SelectBox,
  StatCard,
  StatusPill,
  type Column,
} from "@/components/mfg/kit";
import { ActionIcons } from "@/components/tables/action-icons";
import { Button } from "@/components/ui/button";
import { DateInput } from "@/components/ui/date-input";
import { ROUTES } from "@/constants/routes";
import { toCsv } from "@/utils/csv";
import { formatDate } from "@/utils/format";

import {
  PO_STATUSES,
  isEditable,
  money,
  type PoListItem,
  type PoStatus,
} from "../definitions";

const orderHref = (id: string, mode?: "edit" | "print") =>
  `${ROUTES.PURCHASE_ORDER}?id=${id}${mode === "edit" ? "&mode=edit" : mode === "print" ? "&mode=print" : ""}`;

const CARDS: readonly { label: string; status: PoStatus | "" }[] = [
  { label: "Total orders", status: "" },
  { label: "Pending approval", status: "Pending Approval" },
  { label: "Approved, to be issued", status: "Approved" },
  { label: "Issued", status: "Issued" },
];

interface ManagePurchaseOrdersProps {
  orders: PoListItem[];
  branchName: string;
  canCreate: boolean;
  canEdit: boolean;
  canExport: boolean;
}

/** Every purchase order of the selected branch, newest first. */
export function ManagePurchaseOrders({
  orders,
  branchName,
  canCreate,
  canEdit,
  canExport,
}: ManagePurchaseOrdersProps) {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [supplier, setSupplier] = useState("");
  const [status, setStatus] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");

  const suppliers = useMemo(
    () => [...new Map(orders.map((o) => [o.supplierId, o.supplierName])).entries()],
    [orders],
  );
  const rows = orders.filter(
    (o) =>
      (!supplier || o.supplierId === supplier) &&
      (!status || o.status === status) &&
      (!from || o.date >= from) &&
      (!to || o.date <= to) &&
      (!search || `${o.no} ${o.supplierName}`.toLowerCase().includes(search.toLowerCase())),
  );

  const columns: Column<PoListItem>[] = [
    {
      key: "no",
      header: "PO Number",
      sort: (r) => r.no,
      render: (r) => <span className="font-medium tabular-nums">{r.no}</span>,
    },
    { key: "date", header: "PO Date", sort: (r) => r.date, render: (r) => formatDate(r.date) },
    {
      key: "supplier",
      header: "Supplier",
      sort: (r) => r.supplierName,
      render: (r) => r.supplierName,
    },
    {
      key: "delivery",
      header: "Expected Delivery",
      sort: (r) => r.delivery,
      render: (r) => formatDate(r.delivery),
    },
    {
      key: "total",
      header: "Order Value",
      align: "right",
      sort: (r) => r.total,
      render: (r) => <span className="tabular-nums">{money(r.total)}</span>,
    },
    {
      key: "status",
      header: "Status",
      sort: (r) => r.status,
      render: (r) => <StatusPill status={r.status} />,
    },
    {
      key: "action",
      header: "Action",
      render: (r) => (
        <ActionIcons
          className="justify-start"
          label={`Purchase order ${r.no}`}
          onView={() => router.push(orderHref(r.publicId))}
          onEdit={
            canEdit && isEditable(r.status)
              ? () => router.push(orderHref(r.publicId, "edit"))
              : undefined
          }
          // Opens the order as the A4 sheet, with its Export PDF button.
          onPrint={() => router.push(orderHref(r.publicId, "print"))}
        />
      ),
    },
  ];

  function exportCsv() {
    const csv = toCsv(
      ["PO Number", "PO Date", "Supplier", "Expected Delivery", "Order Value", "Status"],
      rows.map((o) => [
        o.no,
        formatDate(o.date),
        o.supplierName,
        formatDate(o.delivery),
        o.total,
        o.status,
      ]),
    );
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "purchase-orders.csv";
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-5">
      <PageTitle
        title="Purchase Orders"
        description={`Supplier orders of ${branchName}, from draft to issue.`}
        actions={
          <>
            {canExport ? (
              <Button variant="outline" onClick={exportCsv} disabled={!rows.length}>
                <DownloadIcon className="size-4" aria-hidden="true" />
                Export CSV
              </Button>
            ) : null}
            {canCreate ? (
              <Button asChild>
                <Link href={ROUTES.PURCHASE_ORDER}>
                  <PlusIcon className="size-4" aria-hidden="true" />
                  Create PO
                </Link>
              </Button>
            ) : null}
          </>
        }
      />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {CARDS.map((c) => (
          <StatCard
            key={c.label}
            label={c.label}
            value={c.status ? orders.filter((o) => o.status === c.status).length : orders.length}
            active={status === c.status}
            onClick={() => setStatus(c.status)}
          />
        ))}
      </div>
      <FilterBar
        onReset={() => {
          setSearch("");
          setSupplier("");
          setStatus("");
          setFrom("");
          setTo("");
        }}
      >
        <SearchBox value={search} onChange={setSearch} placeholder="Search PO number or supplier" />
        <FilterField label="Supplier">
          <SelectBox value={supplier} onChange={(e) => setSupplier(e.target.value)}>
            <option value="">All</option>
            {suppliers.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </SelectBox>
        </FilterField>
        <FilterField label="Status">
          <SelectBox value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">All</option>
            {PO_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </SelectBox>
        </FilterField>
        <FilterField label="From">
          <DateInput value={from} onChange={setFrom} aria-label="From date" />
        </FilterField>
        <FilterField label="To">
          <DateInput value={to} onChange={setTo} aria-label="To date" />
        </FilterField>
      </FilterBar>
      <DataGrid
        rows={rows}
        columns={columns}
        rowKey={(r) => r.publicId}
        resetKey={`${search}|${supplier}|${status}|${from}|${to}`}
        onRowClick={(r) => router.push(orderHref(r.publicId))}
        empty={
          orders.length
            ? "No matching purchase orders."
            : "No purchase orders yet. Click Create PO to raise one."
        }
      />
    </div>
  );
}
