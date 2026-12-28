"use client";

import { useMemo, useState } from "react";

import { DataGrid, FilterBar, FilterField, PageTitle, SearchBox, SelectBox, type Column } from "@/components/mfg/kit";
import { DateInput } from "@/components/ui/date-input";
import { AUDIT_ACTION_LABELS, type AuditAction } from "@/constants/status";
import { poDateTime } from "@/features/purchase-orders/definitions";

import type { AuditTrailRow } from "../definitions";

/** Who did what, and when, on the records of the selected branch. */
export function AuditTrail({ rows }: { rows: AuditTrailRow[] }) {
  const [search, setSearch] = useState("");
  const [module, setModule] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");

  const modules = useMemo(() => [...new Set(rows.map((r) => r.module))].sort(), [rows]);
  const shown = rows.filter(
    (r) =>
      (!module || r.module === module) &&
      (!from || r.at.slice(0, 10) >= from) &&
      (!to || r.at.slice(0, 10) <= to) &&
      (!search || `${r.summary} ${r.by} ${r.module}`.toLowerCase().includes(search.toLowerCase())),
  );

  const columns: Column<AuditTrailRow>[] = [
    { key: "at", header: "Date & Time", sort: (r) => r.at, render: (r) => <span className="whitespace-nowrap">{poDateTime(r.at)}</span> },
    { key: "module", header: "Module", sort: (r) => r.module, render: (r) => r.module },
    {
      key: "action",
      header: "Action",
      sort: (r) => r.action,
      render: (r) => AUDIT_ACTION_LABELS[r.action as AuditAction] ?? r.action,
    },
    { key: "summary", header: "Details", sort: (r) => r.summary, render: (r) => r.summary || "—" },
    { key: "by", header: "Done By", sort: (r) => r.by, render: (r) => r.by },
  ];

  return (
    <div className="space-y-5">
      <PageTitle title="Audit Trail" />
      <FilterBar
        onReset={() => {
          setSearch("");
          setModule("");
          setFrom("");
          setTo("");
        }}
      >
        <SearchBox value={search} onChange={setSearch} placeholder="Search details or user" />
        <FilterField label="Module">
          <SelectBox value={module} onChange={(e) => setModule(e.target.value)}>
            <option value="">All</option>
            {modules.map((m) => (
              <option key={m} value={m}>
                {m}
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
        rows={shown}
        columns={columns}
        rowKey={(r) => r.id}
        resetKey={`${search}|${module}|${from}|${to}`}
        empty={rows.length ? "No matching activity." : "No activity recorded yet."}
      />
    </div>
  );
}
