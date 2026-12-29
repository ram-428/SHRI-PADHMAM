"use client";

import { useState } from "react";

import { Field, SelectBox } from "@/components/mfg/kit";
import { DateInput } from "@/components/ui/date-input";
import { Input } from "@/components/ui/input";
import { SearchSelect } from "@/features/masters/components/search-select";

import { savePackingListAction } from "../actions";
import type { PackingContext } from "../definitions";
import { AddButton, FieldGrid, FormCard, FormShell, LineHint, LineTable, NumberBox, firstProblem, num, toNumber, useDirty, useRows, useSave } from "./shared";

export interface PackingInitial {
  publicId: string;
  version: string;
  no: string;
  date: string;
  customerId: string;
  warehouse: string;
  indentNo: string;
  gst: string;
  invoiceNo: string;
  invoiceDate: string;
  transporter: string;
  truck: string;
  driver: string;
  mobile: string;
  rows: { item: string; batch: string; boxes: number; unitsPerBox: number }[];
}

export function PackingForm({ context, initial, today }: { context: PackingContext; initial: PackingInitial | null; today: string }) {
  const { run, pending, error } = useSave("packing-lists");
  const [head, setHead] = useState({
    date: initial?.date ?? today,
    customerId: initial?.customerId ?? "",
    warehouse: initial?.warehouse ?? "",
    indentNo: initial?.indentNo ?? "",
    gst: initial?.gst ?? "",
    invoiceNo: initial?.invoiceNo ?? "",
    invoiceDate: initial?.invoiceDate ?? "",
    transporter: initial?.transporter ?? "",
    truck: initial?.truck ?? "",
    driver: initial?.driver ?? "",
    mobile: initial?.mobile ?? "",
  });
  const set = (patch: Partial<typeof head>) => setHead((h) => ({ ...h, ...patch }));
  const blank = { item: "", batch: "", boxes: "", unitsPerBox: "" };
  const lines = useRows(
    initial?.rows.map((r) => ({ item: r.item, batch: r.batch, boxes: String(r.boxes), unitsPerBox: String(r.unitsPerBox) })) ?? [blank],
  );
  const customer = context.customers.find((c) => c.id === head.customerId);
  const warehouse = customer?.warehouses.find((w) => w.name === head.warehouse);
  const address = warehouse?.address ?? (customer && !customer.warehouses.length ? customer.address : "");
  const sum = (pick: (r: (typeof lines.rows)[number]) => number) =>
    lines.rows.reduce((total, r) => total + (Number.isFinite(pick(r)) ? pick(r) : 0), 0);

  /** A transporter used before brings its truck and driver with it. */
  function pickTransporter(name: string) {
    const known = context.transports.find((t) => t.transporter === name);
    set(known ?? { transporter: name });
  }

  const rowProblem = firstProblem(lines.rows, (r) =>
    !r.item
      ? "Choose a product."
      : !r.batch.trim()
        ? "Enter the batch number."
        : !(toNumber(r.boxes) > 0)
          ? "Enter the number of boxes."
          : !(toNumber(r.unitsPerBox) > 0)
            ? "Enter the units per box."
            : null,
  );
  const problem = !head.date
    ? "Enter the date."
    : !customer
      ? "Choose the customer."
      : customer.warehouses.length && !warehouse
        ? "Choose the customer warehouse."
        : !head.transporter.trim()
          ? "Enter the transporter name."
          : !head.truck.trim()
            ? "Enter the truck number."
            : !head.driver.trim()
              ? "Enter the driver's name."
              : !/^\+?[0-9 -]{10,15}$/.test(head.mobile.trim())
                ? "Enter a valid driver mobile number."
                : !lines.rows.length
                  ? "Add at least one product."
                  : rowProblem;
  const dirty = useDirty([head, lines.rows]);

  const save = () =>
    run(() =>
      savePackingListAction({
        ...head,
        publicId: initial?.publicId ?? null,
        version: initial?.version ?? null,
        rows: lines.rows.map((r) => ({ item: r.item, batch: r.batch, boxes: num(r.boxes), unitsPerBox: num(r.unitsPerBox) })),
      }),
    );

  const text = (key: keyof typeof head, label: string, required = false) => (
    <Field inline label={label} required={required}>
      <Input value={head[key]} onChange={(e) => set({ [key]: e.target.value })} />
    </Field>
  );

  return (
    <FormShell
      section="packing-lists"
      title={initial ? `Edit ${initial.no}` : "Create Packing List"}
      number={initial?.no ?? null}
      publicId={initial?.publicId}
      dirty={dirty}
      problem={problem}
      error={error}
      pending={pending}
      actions={[{ label: "Submit Packing List", onClick: save, primary: true }]}
    >
      <FormCard title="Packing information">
        <FieldGrid>
          <Field inline label="Packing List No.">
            <Input value={initial?.no ?? "Generated on save"} readOnly disabled />
          </Field>
          <Field inline label="Date" required>
            <DateInput aria-label="Date" value={head.date} onChange={(date) => set({ date })} />
          </Field>
          <Field inline label="Consignee / Customer" required>
            <SearchSelect
              value={head.customerId}
              onChange={(customerId) => {
                if (customerId !== head.customerId) set({ customerId, warehouse: "", indentNo: "", gst: "" });
              }}
              ariaLabel="Customer"
              options={context.customers.map((c) => ({ value: c.id, label: c.name }))}
            />
          </Field>
          <Field inline label="Customer Warehouse" required={Boolean(customer?.warehouses.length)}>
            <SelectBox value={head.warehouse} disabled={!customer?.warehouses.length} onChange={(e) => set({ warehouse: e.target.value, gst: "" })}>
              <option value="">{customer && !customer.warehouses.length ? "Registered address" : "Select warehouse"}</option>
              {customer?.warehouses.map((w) => (
                <option key={w.name}>{w.name}</option>
              ))}
            </SelectBox>
          </Field>
          <Field inline label="Consignee Address">
            <Input readOnly disabled value={address} />
          </Field>
          <Field inline label="Customer Indent">
            <SelectBox value={head.indentNo} onChange={(e) => set({ indentNo: e.target.value })}>
              <option value="">Select indent</option>
              {context.indents
                .filter((i) => i.customerId === head.customerId)
                .map((i) => (
                  <option key={i.no}>{i.no}</option>
                ))}
            </SelectBox>
          </Field>
          <Field inline label="Consignee GST No." hint="Blank takes it from the Customer Master.">
            <Input value={head.gst} placeholder={warehouse?.gst ?? customer?.gst} onChange={(e) => set({ gst: e.target.value })} />
          </Field>
          {text("invoiceNo", "Invoice No.")}
          <Field inline label="Invoice Date">
            <DateInput aria-label="Invoice date" value={head.invoiceDate} onChange={(invoiceDate) => set({ invoiceDate })} />
          </Field>
        </FieldGrid>
      </FormCard>
      <FormCard title="Transportation information">
        <FieldGrid>
          <Field inline label="Transporter Name" required>
            <Input list="dc-transporters" value={head.transporter} onChange={(e) => pickTransporter(e.target.value)} />
          </Field>
          {text("truck", "Truck No.", true)}
          {text("driver", "Driver's Name", true)}
          {text("mobile", "Driver's Mobile No.", true)}
        </FieldGrid>
        <datalist id="dc-transporters">
          {context.transports.map((t) => (
            <option key={t.transporter} value={t.transporter} />
          ))}
        </datalist>
      </FormCard>
      <FormCard title="Product packing details" right={<AddButton label="Add Row" disabled={Boolean(rowProblem)} onClick={() => lines.add(blank)} />}>
        <LineHint rows={lines.rows.length} problem={rowProblem} />
        <LineTable
          headers={["Product *", "B. No. *", "Boxes in No's *", "Units / Box *", "Total Unit"]}
          empty="Add the packed products."
          onRemove={lines.remove}
          rows={lines.rows.map((r) => {
            const product = context.products.find((p) => p.id === r.item);
            const units = toNumber(r.boxes) * toNumber(r.unitsPerBox);
            return {
              key: r.key,
              cells: [
                <div key="p" className="min-w-64">
                  <SearchSelect
                    value={r.item}
                    ariaLabel="Product"
                    onChange={(item) => {
                      if (item === r.item) return;
                      const next = context.products.find((p) => p.id === item);
                      lines.change(r.key, { item, unitsPerBox: next ? String(next.unitsPerBox) : "" });
                    }}
                    options={context.products.map((p) => ({ value: p.id, label: p.name }))}
                  />
                </div>,
                <Input key="b" aria-label="Batch number" className="w-32" value={r.batch} onChange={(e) => lines.change(r.key, { batch: e.target.value })} />,
                <NumberBox key="x" label="Boxes" className="w-24" decimals={0} value={r.boxes} onChange={(boxes) => lines.change(r.key, { boxes })} />,
                <NumberBox key="u" label="Units per box" className="w-24" value={r.unitsPerBox} onChange={(unitsPerBox) => lines.change(r.key, { unitsPerBox })} />,
                Number.isFinite(units) ? `${units} ${product?.uom ?? ""}` : "—",
              ],
            };
          })}
          footer={
            <tr>
              <td colSpan={3} className="text-right">
                Total boxes
              </td>
              <td className="tabular-nums">{sum((r) => toNumber(r.boxes))}</td>
              <td colSpan={3} />
            </tr>
          }
        />
      </FormCard>
    </FormShell>
  );
}
