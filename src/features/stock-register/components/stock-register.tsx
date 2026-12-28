"use client";

import { DownloadIcon, PlusIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";

import {
  DataGrid,
  Field,
  FilterBar,
  FilterField,
  Modal,
  Notice,
  PageTitle,
  ReadValue,
  SearchBox,
  SelectBox,
  StatCard,
  Tabs,
  type Column,
} from "@/components/mfg/kit";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DateInput } from "@/components/ui/date-input";
import { Input } from "@/components/ui/input";
import { grnAmount, grnMoney, grnQty } from "@/features/goods-receipts/definitions";
import { cleanNumber, poDate } from "@/features/purchase-orders/definitions";
import { toCsv } from "@/utils/csv";

import { recordMaterialIssueAction } from "../actions";
import {
  STOCK_TYPES,
  issueValue,
  type StockLot,
  type StockRegisterData,
  type StockRights,
  type StockStatementRow,
  type StockTransaction,
} from "../definitions";

const TABS = ["Stock Statement", "Stock Transaction"] as const;
type Tab = (typeof TABS)[number];

const download = (name: string, csv: string) => {
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
};

interface StockRegisterProps {
  data: StockRegisterData;
  rights: StockRights;
  branchName: string;
  today: string;
}

/** QC-accepted stock on hand, the stock-in / stock-out ledger, and material issues. */
export function StockRegister({ data, rights, branchName, today }: StockRegisterProps) {
  const [tab, setTab] = useState<Tab>("Stock Statement");
  const [issuing, setIssuing] = useState(false);

  // ---- statement filters
  const [grn, setGrn] = useState("");
  const [search, setSearch] = useState("");
  const statement = useMemo(
    () =>
      data.statement.filter(
        (r) =>
          (!grn || r.grnNos.includes(grn)) &&
          (!search || `${r.name} ${r.item}`.toLowerCase().includes(search.toLowerCase())),
      ),
    [data.statement, grn, search],
  );
  const totalValue = statement.reduce((s, r) => s + r.value, 0);

  // ---- transaction filters
  const [type, setType] = useState("");
  const [material, setMaterial] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const materials = useMemo(
    () => [...new Map(data.transactions.map((t) => [t.item, t.name])).entries()].sort((a, b) => a[1].localeCompare(b[1])),
    [data.transactions],
  );
  const transactions = data.transactions.filter(
    (t) =>
      (!type || t.type === type) &&
      (!material || t.item === material) &&
      (!from || t.date >= from) &&
      (!to || t.date <= to),
  );

  const statementColumns: Column<StockStatementRow>[] = [
    {
      key: "material",
      header: "Material",
      sort: (r) => r.name,
      render: (r) => (
        <>
          <b className="font-semibold">{r.name}</b>
          <span className="text-muted-foreground block text-xs">{r.item}</span>
        </>
      ),
    },
    { key: "uom", header: "UOM", render: (r) => r.uom },
    {
      key: "qty",
      header: "Quantity",
      align: "right",
      sort: (r) => r.qty,
      render: (r) => <span className="tabular-nums">{grnQty(r.qty)}</span>,
    },
    {
      key: "value",
      header: "Value (INR)",
      align: "right",
      sort: (r) => r.value,
      render: (r) => <span className="tabular-nums">{grnMoney(r.value)}</span>,
    },
  ];

  const transactionColumns: Column<StockTransaction>[] = [
    { key: "date", header: "Date", sort: (r) => r.date, render: (r) => poDate(r.date) },
    {
      key: "type",
      header: "Transaction Type",
      sort: (r) => r.type,
      render: (r) => (
        <Badge variant={r.type === "GRN QC" ? "success" : "warning"}>{r.type}</Badge>
      ),
    },
    {
      key: "material",
      header: "Material",
      sort: (r) => r.name,
      render: (r) => (
        <>
          <b className="font-semibold">{r.name}</b>
          <span className="text-muted-foreground block text-xs">{r.item}</span>
        </>
      ),
    },
    { key: "uom", header: "UOM", render: (r) => r.uom },
    { key: "batch", header: "Batch", render: (r) => r.batch || "—" },
    { key: "ref", header: "Reference", render: (r) => <span className="tabular-nums">{r.ref}</span> },
    {
      key: "in",
      header: "Stock In",
      align: "right",
      sort: (r) => r.qtyIn,
      render: (r) => <span className="tabular-nums">{r.qtyIn ? grnQty(r.qtyIn) : "-"}</span>,
    },
    {
      key: "out",
      header: "Stock Out",
      align: "right",
      sort: (r) => r.qtyOut,
      render: (r) => <span className="tabular-nums">{r.qtyOut ? grnQty(r.qtyOut) : "-"}</span>,
    },
  ];

  function exportCsv() {
    if (tab === "Stock Statement")
      download(
        "stock-statement.csv",
        toCsv(
          ["Material", "Item Code", "UOM", "Quantity", "Value (INR)"],
          statement.map((r) => [r.name, r.item, r.uom, r.qty, r.value]),
        ),
      );
    else
      download(
        "stock-transactions.csv",
        toCsv(
          ["Date", "Type", "Material", "Item Code", "UOM", "Batch", "Reference", "Stock In", "Stock Out", "Value (INR)"],
          transactions.map((t) => [poDate(t.date), t.type, t.name, t.item, t.uom, t.batch, t.ref, t.qtyIn, t.qtyOut, t.value]),
        ),
      );
  }

  const stockOnHand = data.statement.reduce((s, r) => s + r.value, 0);

  return (
    <div className="space-y-5">
      <PageTitle
        title="Stock Register"
        description={`Material accepted by GRN QC at ${branchName}, less what has been issued.`}
        actions={
          <>
            {rights.export ? (
              <Button
                variant="outline"
                onClick={exportCsv}
                disabled={tab === "Stock Statement" ? !statement.length : !transactions.length}
              >
                <DownloadIcon className="size-4" aria-hidden="true" />
                Export CSV
              </Button>
            ) : null}
            {rights.issue ? (
              <Button onClick={() => setIssuing(true)}>
                <PlusIcon className="size-4" aria-hidden="true" />
                Record Material Issue
              </Button>
            ) : null}
          </>
        }
      />
      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard label="Items in stock" value={data.statement.length} />
        <StatCard label="Stock value (INR)" value={grnAmount(stockOnHand)} />
        <StatCard label="Transactions" value={data.transactions.length} />
      </div>
      <Tabs tabs={TABS} value={tab} onChange={setTab} />

      {tab === "Stock Statement" ? (
        <div className="space-y-4">
          <FilterBar
            onReset={() => {
              setGrn("");
              setSearch("");
            }}
          >
            <SearchBox value={search} onChange={setSearch} placeholder="Search material name or code" />
            <FilterField label="GRN No.">
              <SelectBox aria-label="GRN No." value={grn} onChange={(e) => setGrn(e.target.value)}>
                <option value="">All QC-accepted GRNs</option>
                {data.grnNos.map((n) => (
                  <option key={n}>{n}</option>
                ))}
              </SelectBox>
            </FilterField>
          </FilterBar>
          <DataGrid
            rows={statement}
            columns={statementColumns}
            rowKey={(r) => r.item}
            resetKey={`${grn}|${search}`}
            empty="No available QC-accepted stock matches the filters."
          />
          <p className="text-muted-foreground text-xs">
            Quantity and value include QC-accepted material, less stock issued. Value is the landed cost
            excluding GST.
            {statement.length ? (
              <>
                {" "}
                Total value shown: <b className="tabular-nums">{grnMoney(totalValue)}</b>
              </>
            ) : null}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          <FilterBar
            onReset={() => {
              setType("");
              setMaterial("");
              setFrom("");
              setTo("");
            }}
          >
            <FilterField label="Transaction type">
              <SelectBox aria-label="Transaction type" value={type} onChange={(e) => setType(e.target.value)}>
                <option value="">All transactions</option>
                {STOCK_TYPES.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </SelectBox>
            </FilterField>
            <FilterField label="Material">
              <SelectBox aria-label="Material" value={material} onChange={(e) => setMaterial(e.target.value)}>
                <option value="">All materials</option>
                {materials.map(([code, name]) => (
                  <option key={code} value={code}>
                    {name} · {code}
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
            rows={transactions}
            columns={transactionColumns}
            rowKey={(r) => r.id}
            resetKey={`${type}|${material}|${from}|${to}`}
            empty="No stock transactions match the selected filters."
          />
          <p className="text-muted-foreground text-xs">
            GRN QC posts the accepted quantity to Stock In. A Material Issue posts the issued quantity to
            Stock Out.
          </p>
        </div>
      )}

      {issuing ? (
        <IssueDialog lots={data.lots} today={today} onClose={() => setIssuing(false)} />
      ) : null}
    </div>
  );
}

/** Issues material out of one accepted batch. */
function IssueDialog({ lots, today, onClose }: { lots: StockLot[]; today: string; onClose: () => void }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [lotId, setLotId] = useState("");
  const [date, setDate] = useState(today);
  const [qty, setQty] = useState("");
  const [ref, setRef] = useState("");
  const [error, setError] = useState<string | null>(null);

  const lot = lots.find((l) => l.id === lotId);
  const n = Number(qty);
  const value = lot && n > 0 && n <= lot.available ? issueValue(lot, lot.available, lot.availableValue, n) : null;

  function save() {
    if (!lot) return setError("Select an available QC-accepted batch.");
    if (!date || date < lot.date || date > today)
      return setError("The issue date must be between the date the lot was released and today.");
    if (!(n > 0)) return setError("Enter the quantity to issue.");
    if (n > lot.available) return setError(`Only ${grnQty(lot.available)} ${lot.uom} is available in this batch.`);
    if (!ref.trim()) return setError("Enter the production or issue reference.");
    setError(null);
    startTransition(async () => {
      const result = await recordMaterialIssueAction({ lotId: lot.id, date, qty: n, ref });
      if (!result.success) {
        const message =
          result.errors.find((e) => e.field === "root")?.message ?? result.errors[0]?.message ?? result.message;
        setError(message);
        toast.error(message);
        return;
      }
      toast.success(`Stock out saved as ${result.data.no}`);
      onClose();
      router.refresh();
    });
  }

  return (
    <Modal
      open
      onOpenChange={(open) => !open && !pending && onClose()}
      title="Record Material Issue"
      description="Issue material out of a QC-accepted batch (stock out)."
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={pending}>
            Cancel
          </Button>
          <Button onClick={save} disabled={pending || !lots.length}>
            Save Stock Out
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {error ? <Notice tone="destructive">{error}</Notice> : null}
        {!lots.length ? <Notice tone="warning">No QC-accepted batch has stock available.</Notice> : null}
        <Field label="Material / Batch" required>
          <SelectBox
            aria-label="Material / Batch"
            value={lotId}
            onChange={(e) => {
              setLotId(e.target.value);
              setQty("");
            }}
          >
            <option value="">Select available QC-accepted batch</option>
            {lots.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name} · {l.batch || "No batch"} · {l.grnNo} · {grnQty(l.available)} {l.uom} available
              </option>
            ))}
          </SelectBox>
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Date" required>
            <DateInput value={date} aria-label="Issue date" onChange={setDate} />
          </Field>
          <Field
            label="Quantity"
            required
            hint={lot ? `Available: ${grnQty(lot.available)} ${lot.uom}` : undefined}
          >
            <Input
              aria-label="Quantity"
              inputMode={lot && lot.decimals === 0 ? "numeric" : "decimal"}
              maxLength={12}
              className="text-right tabular-nums"
              value={qty}
              onChange={(e) => setQty(cleanNumber(e.target.value, lot?.decimals ?? 3))}
            />
          </Field>
          <Field label="Production / Issue Reference" required>
            <Input
              aria-label="Production / Issue Reference"
              maxLength={120}
              placeholder="Production order or issue reference"
              value={ref}
              onChange={(e) => setRef(e.target.value)}
            />
          </Field>
          <ReadValue label="Value (INR)" value={value === null ? "—" : grnMoney(value)} />
        </div>
      </div>
    </Modal>
  );
}
