"use client";

import { useState } from "react";

import { Field, Notice, SelectBox } from "@/components/mfg/kit";
import { DateInput } from "@/components/ui/date-input";
import { Input } from "@/components/ui/input";
import { SearchSelect } from "@/features/masters/components/search-select";

import { saveHistoricalDcAction } from "../actions";
import { lineValue, money, totalValue, type HistoricalContext } from "../definitions";
import { AddButton, FieldGrid, FormCard, FormShell, LineHint, LineTable, NumberBox, firstProblem, num, toNumber, useDirty, useRows, useSave } from "./shared";

export function HistoricalForm({ context }: { context: HistoricalContext }) {
  const { run, pending, error } = useSave("sales");
  const [head, setHead] = useState({
    date: "",
    customerId: "",
    warehouse: "",
    indentNo: "",
    invoiceNo: "",
    invoiceDate: "",
    transporter: "",
    truck: "",
    purpose: "Customer delivery",
  });
  const set = (patch: Partial<typeof head>) => setHead((h) => ({ ...h, ...patch }));
  const blank = { item: "", qty: "", rate: "" };
  const lines = useRows([blank]);
  const customer = context.customers.find((c) => c.id === head.customerId);
  const priced = lines.rows.map((r) => ({ qty: toNumber(r.qty) || 0, rate: toNumber(r.rate) || 0 }));

  const rowProblem = firstProblem(lines.rows, (r) =>
    !r.item
      ? "Choose a product."
      : !(toNumber(r.qty) > 0)
        ? "Enter the total units."
        : r.rate === ""
          ? "Enter the unit rate."
          : null,
  );
  const problem = !head.date
    ? "Enter the DC date."
    : !customer
      ? "Choose the customer."
      : customer.warehouses.length && !head.warehouse
        ? "Choose the customer warehouse."
        : !head.indentNo
          ? "Choose the customer indent."
          : !head.purpose.trim()
            ? "Enter the purpose."
            : !lines.rows.length
              ? "Add at least one product."
              : rowProblem;
  const dirty = useDirty([head, lines.rows]);

  const save = () =>
    run(() =>
      saveHistoricalDcAction({ ...head, lines: lines.rows.map((r) => ({ item: r.item, qty: num(r.qty), rate: num(r.rate) })) }),
    );

  return (
    <FormShell section="sales" title="Create Historical Despatch" number={null} dirty={dirty} problem={problem} error={error} pending={pending} actions={[{ label: "Save Historical DC", onClick: save, primary: true }]}>
      <Notice>Records an earlier dispatch for indent reconciliation. Nothing moves in stock.</Notice>
      <FormCard title="Challan information">
        <FieldGrid>
          <Field inline label="DC No.">
            <Input value={"Generated on save"} readOnly disabled />
          </Field>
          <Field inline label="DC Date" required>
            <DateInput aria-label="Date" value={head.date} onChange={(date) => set({ date })} />
          </Field>
          <Field inline label="Customer" required>
            <SearchSelect
              value={head.customerId}
              onChange={(customerId) => {
                if (customerId !== head.customerId) set({ customerId, warehouse: "", indentNo: "" });
              }}
              ariaLabel="Customer"
              options={context.customers.map((c) => ({ value: c.id, label: c.name }))}
            />
          </Field>
          <Field inline label="Customer Warehouse" required={Boolean(customer?.warehouses.length)}>
            <SelectBox value={head.warehouse} disabled={!customer?.warehouses.length} onChange={(e) => set({ warehouse: e.target.value })}>
              <option value="">Select warehouse</option>
              {customer?.warehouses.map((w) => (
                <option key={w.name}>{w.name}</option>
              ))}
            </SelectBox>
          </Field>
          <Field inline label="Customer Indent" required>
            <SelectBox value={head.indentNo} onChange={(e) => set({ indentNo: e.target.value })}>
              <option value="">Select indent</option>
              {context.indents
                .filter((i) => i.customerId === head.customerId)
                .map((i) => (
                  <option key={i.no}>{i.no}</option>
                ))}
            </SelectBox>
          </Field>
          <Field inline label="Invoice No.">
            <Input value={head.invoiceNo} onChange={(e) => set({ invoiceNo: e.target.value })} />
          </Field>
          <Field inline label="Invoice Date">
            <DateInput aria-label="Invoice date" value={head.invoiceDate} onChange={(invoiceDate) => set({ invoiceDate })} />
          </Field>
          <Field inline label="Transporter Name">
            <Input value={head.transporter} onChange={(e) => set({ transporter: e.target.value })} />
          </Field>
          <Field inline label="Truck No.">
            <Input value={head.truck} onChange={(e) => set({ truck: e.target.value })} />
          </Field>
          <Field inline label="Purpose" required>
            <Input value={head.purpose} onChange={(e) => set({ purpose: e.target.value })} />
          </Field>
        </FieldGrid>
      </FormCard>
      <FormCard title="Finished goods" right={<AddButton label="Add Item" disabled={Boolean(rowProblem)} onClick={() => lines.add(blank)} />}>
        <LineHint rows={lines.rows.length} problem={rowProblem} />
        <LineTable
          headers={["Product *", "Total Unit *", "Unit Rate *", "Value"]}
          empty="Add the dispatched products."
          onRemove={lines.remove}
          rows={lines.rows.map((r, i) => ({
            key: r.key,
            cells: [
              <div key="p" className="min-w-64">
                <SearchSelect
                  value={r.item}
                  ariaLabel="Product"
                  onChange={(item) => lines.change(r.key, { item })}
                  options={context.products
                    .filter((p) => p.id === r.item || !lines.rows.some((x) => x.item === p.id))
                    .map((p) => ({ value: p.id, label: `${p.name} (${p.uom})` }))}
                />
              </div>,
              <NumberBox key="q" label="Quantity" className="w-28" value={r.qty} onChange={(qty) => lines.change(r.key, { qty })} />,
              <NumberBox key="r" label="Unit rate" className="w-28" decimals={4} value={r.rate} onChange={(rate) => lines.change(r.key, { rate })} />,
              money(lineValue(priced[i]!.qty, priced[i]!.rate)),
            ],
          }))}
        />
        <p className="text-right text-sm font-semibold">Total value: {money(totalValue(priced))}</p>
      </FormCard>
    </FormShell>
  );
}
