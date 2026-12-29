"use client";

import { DownloadIcon, PlusIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import {
  DataGrid,
  FilterBar,
  Field,
  FilterField,
  Modal,
  PageTitle,
  SearchBox,
  SelectBox,
  StatusPill,
  type Column,
} from "@/components/mfg/kit";
import { ActionIcons } from "@/components/tables/action-icons";
import { Button } from "@/components/ui/button";
import { DateInput } from "@/components/ui/date-input";
import { SearchSelect } from "@/features/masters/components/search-select";
import { toCsv } from "@/utils/csv";

import { convertPackingListAction } from "../actions";
import { SECTION_TITLES, recordHref, type ListModel, type ListRow, type Option, type Section } from "../definitions";
import { COMPACT_CONTROLS, useSave } from "./shared";

interface Props {
  section: Section;
  model: ListModel;
  branchName: string;
  canCreate: boolean;
  canExport: boolean;
  /** Sales DC: the Packing Lists ready to be converted. */
  convertible?: Option[];
}

/** The history page of any Delivery Challan module. */
export function ChallanList({ section, model, branchName, canCreate, canExport, convertible }: Props) {
  const router = useRouter();
  const { run, pending } = useSave(section);
  const [search, setSearch] = useState("");
  const [party, setParty] = useState("");
  const [status, setStatus] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [picking, setPicking] = useState(false);
  const [packingId, setPackingId] = useState("");
  const title = SECTION_TITLES[section];

  const statuses = [...new Set(model.rows.map((r) => r.status).filter(Boolean))];
  const rows = model.rows.filter(
    (r) =>
      (!party || r.party === party) &&
      (!status || r.status === status) &&
      (!from || r.date >= from) &&
      (!to || r.date <= to) &&
      (!search || r.cells.join(" ").toLowerCase().includes(search.toLowerCase())),
  );

  const convert = (id: string) =>
    run(() => convertPackingListAction({ packingId: id }), () => setPicking(false), "sales");

  const columns: Column<ListRow>[] = [
    ...model.columns.map((c, i): Column<ListRow> => ({
      key: `c${i}`,
      header: c.label,
      align: c.align,
      sort: (r) => (c.label.endsWith("Date") || c.label === "Effective From" ? r.date : (r.cells[i] ?? "")),
      render: (r) => <span className={i === 0 ? "font-medium tabular-nums" : "tabular-nums"}>{r.cells[i]}</span>,
    })),
    {
      key: "status",
      header: "Status",
      hidden: !statuses.length,
      sort: (r) => r.status,
      render: (r) => <StatusPill status={r.status} />,
    },
    {
      key: "action",
      header: "Action",
      render: (r) => (
        <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
          <ActionIcons
            className="justify-start"
            label={`${title} ${r.cells[0]}`}
            onView={() => router.push(recordHref(section, r.id))}
            onEdit={r.canEdit ? () => router.push(recordHref(section, r.id, "edit")) : undefined}
            onPrint={
              section === "customer-po" || r.status === "Draft"
                ? undefined
                : () => router.push(recordHref(section, r.id, "print"))
            }
          />
          {r.convertBlock !== undefined ? (
            <Button
              size="sm"
              disabled={pending || r.convertBlock !== ""}
              title={r.convertBlock || undefined}
              onClick={() => convert(r.id)}
            >
              Convert to DC
            </Button>
          ) : null}
        </div>
      ),
    },
  ];

  function exportCsv() {
    const csv = toCsv(
      [...model.columns.map((c) => c.label), "Status"],
      rows.map((r) => [...r.cells, r.status]),
    );
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `${section}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-5">
      <PageTitle
        title={title}
        description={`${title} records of ${branchName}, newest first.`}
        actions={
          <>
            {canExport ? (
              <Button variant="outline" onClick={exportCsv} disabled={!rows.length}>
                <DownloadIcon className="size-4" aria-hidden="true" />
                Export CSV
              </Button>
            ) : null}
            {canCreate && section === "sales" ? (
              <>
                <Button asChild variant="outline">
                  <Link href={recordHref(section)}>Historical Despatch</Link>
                </Button>
                <Button onClick={() => setPicking(true)}>
                  <PlusIcon className="size-4" aria-hidden="true" />
                  Create Sales DC
                </Button>
              </>
            ) : canCreate ? (
              <Button asChild>
                <Link href={recordHref(section)}>
                  <PlusIcon className="size-4" aria-hidden="true" />
                  New {title}
                </Link>
              </Button>
            ) : null}
          </>
        }
      />
      <FilterBar
        onReset={() => {
          setSearch("");
          setParty("");
          setStatus("");
          setFrom("");
          setTo("");
        }}
      >
        <SearchBox value={search} onChange={setSearch} placeholder="Search number, party or reference" />
        <FilterField label="Party">
          <SelectBox value={party} onChange={(e) => setParty(e.target.value)}>
            <option value="">All</option>
            {[...new Set(model.rows.map((r) => r.party))].sort().map((p) => (
              <option key={p}>{p}</option>
            ))}
          </SelectBox>
        </FilterField>
        {statuses.length ? (
          <FilterField label="Status">
            <SelectBox value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="">All</option>
              {statuses.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </SelectBox>
          </FilterField>
        ) : null}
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
        rowKey={(r) => r.id}
        resetKey={`${search}|${party}|${status}|${from}|${to}`}
        onRowClick={(r) => router.push(recordHref(section, r.id))}
        empty={model.rows.length ? "No matching records." : "No records yet."}
      />
      <Modal
        open={picking}
        onOpenChange={setPicking}
        title="Create Sales DC"
        description="The Packing List is converted with the Customer PO rates in force today."
        footer={
          <Button disabled={!packingId || pending} onClick={() => convert(packingId)}>
            Convert to DC
          </Button>
        }
      >
        {convertible?.length ? (
          <div className={COMPACT_CONTROLS}>
            <Field inline label="Packing List" required>
              <SearchSelect
                value={packingId}
                onChange={setPackingId}
                ariaLabel="Packing List"
                options={convertible.map((o) => ({ value: o.id, label: o.name }))}
              />
            </Field>
          </div>
        ) : (
          <p className="text-muted-foreground text-sm">
            No Packing List is ready. Create one, and maintain a Customer PO rate for each of its products.
          </p>
        )}
      </Modal>
    </div>
  );
}
