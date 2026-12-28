"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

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
import { Button } from "@/components/ui/button";
import { ROUTES } from "@/constants/routes";
import { poDate } from "@/features/purchase-orders/definitions";

import { QC_STATUSES, type QcListItem, type QcRights } from "../definitions";
import { QcStatusBadge } from "./qc-status-badge";

export const inspectionHref = (id: string) => `${ROUTES.GRN_QC_INSPECTION}?id=${id}`;

type Filter = "Pending" | "Completed" | "All" | (typeof QC_STATUSES)[number];

/** Every goods receipt of the branch with its incoming-inspection status. */
export function ManageGrnQc({
  receipts,
  branchName,
  rights,
}: {
  receipts: QcListItem[];
  branchName: string;
  rights: QcRights;
}) {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<Filter>("Pending");

  const pending = receipts.filter((r) => r.status === "Pending").length;
  const rows = receipts.filter(
    (r) =>
      (status === "All" || (status === "Completed" ? r.status !== "Pending" : r.status === status)) &&
      (!search ||
        `${r.no} ${r.poNo} ${r.supplierName} ${r.items.join(" ")}`.toLowerCase().includes(search.toLowerCase())),
  );

  const columns: Column<QcListItem>[] = [
    { key: "no", header: "GRN No.", sort: (r) => r.no, render: (r) => <span className="font-medium tabular-nums">{r.no}</span> },
    { key: "date", header: "GRN Date", sort: (r) => r.date, render: (r) => poDate(r.date) || "—" },
    { key: "po", header: "PO No.", sort: (r) => r.poNo, render: (r) => <span className="tabular-nums">{r.poNo}</span> },
    { key: "supplier", header: "Supplier", sort: (r) => r.supplierName, render: (r) => r.supplierName },
    {
      key: "items",
      header: "Items",
      render: (r) => (
        <div className="max-w-64">
          <span className="tabular-nums">{r.items.length}</span>
          <span className="text-muted-foreground block truncate text-xs" title={r.items.join(", ")}>
            {r.items.join(", ")}
          </span>
        </div>
      ),
    },
    { key: "status", header: "QC Status", sort: (r) => r.status, render: (r) => <QcStatusBadge status={r.status} /> },
    {
      key: "action",
      header: "Action",
      render: (r) => (
        <div className="flex flex-wrap items-center gap-2" onClick={(e) => e.stopPropagation()}>
          {r.status === "Pending" && rights.enter ? (
            <Button size="sm" asChild>
              <Link href={inspectionHref(r.publicId)}>Enter QC Results</Link>
            </Button>
          ) : null}
          <Button size="sm" variant="outline" asChild>
            <Link href={inspectionHref(r.publicId)} aria-label={`View inspection of ${r.no}`}>
              View
            </Link>
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <PageTitle
        title="GRN QC"
        description={`Incoming inspection of material received at ${branchName}. Approved material goes to the Stock Register.`}
      />
      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard label="All GRNs" value={receipts.length} />
        <StatCard label="Pending inspection" value={pending} />
        <StatCard label="Completed" value={receipts.length - pending} />
      </div>
      <FilterBar
        onReset={() => {
          setSearch("");
          setStatus("Pending");
        }}
      >
        <SearchBox value={search} onChange={setSearch} placeholder="Search GRN, PO, supplier or material" />
        <FilterField label="QC status">
          <SelectBox aria-label="QC status" value={status} onChange={(e) => setStatus(e.target.value as Filter)}>
            {(["Pending", ...QC_STATUSES.slice(1), "Completed", "All"] as Filter[]).map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </SelectBox>
        </FilterField>
      </FilterBar>
      <DataGrid
        rows={rows}
        columns={columns}
        rowKey={(r) => r.publicId}
        resetKey={`${search}|${status}`}
        onRowClick={(r) => router.push(inspectionHref(r.publicId))}
        empty={receipts.length ? "No matching goods receipts." : "No goods receipts to inspect yet."}
      />
    </div>
  );
}
