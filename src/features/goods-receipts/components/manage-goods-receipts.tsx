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
  type Column,
} from "@/components/mfg/kit";
import { ActionIcons } from "@/components/tables/action-icons";
import { Button } from "@/components/ui/button";
import { DateInput } from "@/components/ui/date-input";
import { ROUTES } from "@/constants/routes";
import { poDate } from "@/features/purchase-orders/definitions";
import { toCsv } from "@/utils/csv";

import { QcStatusBadge } from "@/features/grn-qc/components/qc-status-badge";

import { grnMoney, type GrnListItem, type GrnRights } from "../definitions";

const receiptHref = (id: string, mode?: "edit" | "print") =>
  `${ROUTES.GOODS_RECEIPT}?id=${id}${mode ? `&mode=${mode}` : ""}`;

interface ManageGoodsReceiptsProps {
  receipts: GrnListItem[];
  branchName: string;
  rights: GrnRights;
}

/** Every goods receipt of the selected branch, newest first. */
export function ManageGoodsReceipts({ receipts, branchName, rights }: ManageGoodsReceiptsProps) {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [supplier, setSupplier] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");

  const suppliers = useMemo(() => [...new Set(receipts.map((r) => r.supplierName))].sort(), [receipts]);
  const rows = receipts.filter(
    (r) =>
      (!supplier || r.supplierName === supplier) &&
      (!from || r.date >= from) &&
      (!to || r.date <= to) &&
      (!search || `${r.no} ${r.poNo} ${r.supplierName}`.toLowerCase().includes(search.toLowerCase())),
  );
  const thisMonth = new Date().toISOString().slice(0, 7);

  const columns: Column<GrnListItem>[] = [
    {
      key: "no",
      header: "GRN No.",
      sort: (r) => r.no,
      render: (r) => <span className="font-medium tabular-nums">{r.no}</span>,
    },
    { key: "date", header: "GRN Date", sort: (r) => r.date, render: (r) => poDate(r.date) || "—" },
    { key: "po", header: "PO No.", sort: (r) => r.poNo, render: (r) => <span className="tabular-nums">{r.poNo}</span> },
    { key: "supplier", header: "Vendor", sort: (r) => r.supplierName, render: (r) => r.supplierName },
    { key: "items", header: "Items", align: "right", sort: (r) => r.items, render: (r) => r.items },
    { key: "qc", header: "QC", sort: (r) => r.qcStatus, render: (r) => <QcStatusBadge status={r.qcStatus} /> },
    {
      key: "total",
      header: "Total Cost (INR)",
      align: "right",
      sort: (r) => r.total,
      render: (r) => <span className="tabular-nums">{grnMoney(r.total)}</span>,
    },
    {
      key: "action",
      header: "Action",
      render: (r) => (
        <ActionIcons
          className="justify-start"
          label={`Goods receipt ${r.no}`}
          onView={() => router.push(receiptHref(r.publicId))}
          onEdit={rights.edit && r.qcStatus === "Pending" ? () => router.push(receiptHref(r.publicId, "edit")) : undefined}
          onPrint={() => router.push(receiptHref(r.publicId, "print"))}
        />
      ),
    },
  ];

  function exportCsv() {
    const csv = toCsv(
      ["GRN No.", "GRN Date", "PO No.", "Vendor", "Items", "Total Cost (INR)"],
      rows.map((r) => [r.no, poDate(r.date), r.poNo, r.supplierName, r.items, r.total]),
    );
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "goods-receipt-notes.csv";
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-5">
      <PageTitle
        title="Goods Receipt Notes"
        description={`Material received at ${branchName} against issued purchase orders.`}
        actions={
          <>
            {rights.export ? (
              <Button variant="outline" onClick={exportCsv} disabled={!rows.length}>
                <DownloadIcon className="size-4" aria-hidden="true" />
                Export CSV
              </Button>
            ) : null}
            {rights.create ? (
              <Button asChild>
                <Link href={ROUTES.GOODS_RECEIPT}>
                  <PlusIcon className="size-4" aria-hidden="true" />
                  Create GRN
                </Link>
              </Button>
            ) : null}
          </>
        }
      />
      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard label="Total receipts" value={receipts.length} />
        <StatCard label="This month" value={receipts.filter((r) => r.date.startsWith(thisMonth)).length} />
        <StatCard label="Vendors received from" value={suppliers.length} />
      </div>
      <FilterBar
        onReset={() => {
          setSearch("");
          setSupplier("");
          setFrom("");
          setTo("");
        }}
      >
        <SearchBox value={search} onChange={setSearch} placeholder="Search GRN, PO or vendor" />
        <FilterField label="Vendor">
          <SelectBox value={supplier} onChange={(e) => setSupplier(e.target.value)}>
            <option value="">All</option>
            {suppliers.map((s) => (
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
        resetKey={`${search}|${supplier}|${from}|${to}`}
        onRowClick={(r) => router.push(receiptHref(r.publicId))}
        empty={
          receipts.length
            ? "No matching goods receipts."
            : "No goods receipts yet. Click Create GRN to record one."
        }
      />
    </div>
  );
}
