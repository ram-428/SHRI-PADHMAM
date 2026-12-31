"use client";

import { PencilIcon } from "lucide-react";
import { useState } from "react";

import { Field, SelectBox } from "@/components/mfg/kit";
import { Button } from "@/components/ui/button";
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
  transporterId: string;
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
    // Lists saved before the master was linked are matched to it by transporter name and truck.
    transporterId:
      initial?.transporterId ||
      context.transports.find((t) => t.transporter === initial?.transporter && t.truck === initial?.truck)?.id ||
      "",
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

  /** The truck, driver and mobile number stay as in the Transporter Master until Edit is pressed. */
  const [editingTransport, setEditingTransport] = useState(false);
  const chosen = context.transports.find((t) => t.id === head.transporterId);
  const transportChanged =
    Boolean(chosen) && (head.truck !== chosen!.truck || head.driver !== chosen!.driver || head.mobile !== chosen!.mobile);
  /** A transporter of the master brings its truck and driver details with it. */
  function pickTransporter(id: string) {
    const t = context.transports.find((x) => x.id === id);
    setEditingTransport(false);
    set(
      t
        ? { transporterId: t.id, transporter: t.transporter, truck: t.truck, driver: t.driver, mobile: t.mobile }
        : { transporterId: "", transporter: "", truck: "", driver: "", mobile: "" },
    );
  }
  const transportLabel = (t: (typeof context.transports)[number]) =>
    context.transports.filter((o) => o.transporter === t.transporter).length > 1
      ? `${t.transporter} — ${t.truck}`
      : t.transporter;

  // With an indent chosen, only the finished products on that indent can be packed.
  const indent = context.indents.find((i) => i.no === head.indentNo);
  const productOptions = indent ? context.products.filter((p) => indent.skus.includes(p.id)) : context.products;
  /** A different indent: products that are not on it are cleared from the rows, to be chosen again. */
  function changeIndent(indentNo: string) {
    set({ indentNo });
    const next = context.indents.find((i) => i.no === indentNo);
    if (next)
      for (const r of lines.rows)
        if (r.item && !next.skus.includes(r.item)) lines.change(r.key, { item: "", unitsPerBox: "" });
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
        : !chosen
          ? "Select the transporter."
          : !head.truck.trim()
            ? "Enter the truck number."
            : !head.driver.trim()
              ? "Enter the driver's name."
              : !/^\d{10}$/.test(head.mobile.trim())
                ? "Driver's Mobile No. must be exactly 10 digits."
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

  /** Truck, driver and mobile: read-only copies of the master until Edit is pressed. */
  const transportField = (key: "truck" | "driver" | "mobile", label: string, maxLength: number) => (
    <Field inline label={label} required>
      <Input
        aria-label={label}
        value={head[key]}
        maxLength={maxLength}
        readOnly={!editingTransport}
        disabled={!editingTransport}
        inputMode={key === "mobile" ? "numeric" : undefined}
        onChange={(e) => set({ [key]: key === "mobile" ? e.target.value.replace(/\D/g, "") : e.target.value })}
      />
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
            <SelectBox aria-label="Customer Indent" value={head.indentNo} onChange={(e) => changeIndent(e.target.value)}>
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
      <FormCard
        title="Transportation information"
        right={
          <Button
            variant={editingTransport ? "secondary" : "ghost"}
            size="icon"
            className="size-8"
            disabled={!chosen}
            aria-label="Edit transportation details"
            aria-pressed={editingTransport}
            title={editingTransport ? "Stop editing" : "Edit transportation details"}
            onClick={() => setEditingTransport((v) => !v)}
          >
            <PencilIcon className="size-4" aria-hidden="true" />
          </Button>
        }
      >
        <FieldGrid>
          <Field inline label="Transporter Name" required>
            <SelectBox aria-label="Transporter Name" value={head.transporterId} onChange={(e) => pickTransporter(e.target.value)}>
              <option value="">Select transporter</option>
              {context.transports
                .filter((t) => t.active || t.id === head.transporterId)
                .map((t) => (
                  <option key={t.id} value={t.id}>
                    {transportLabel(t)}
                  </option>
                ))}
            </SelectBox>
          </Field>
          {transportField("truck", "Truck No.", 80)}
          {transportField("driver", "Driver's Name", 120)}
          {transportField("mobile", "Driver's Mobile No.", 10)}
        </FieldGrid>
        {transportChanged ? (
          <p className="text-muted-foreground text-xs">
            The changed details are saved to the Transporter Master when this Packing List is saved.
          </p>
        ) : null}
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
                    options={productOptions.map((p) => ({ value: p.id, label: p.name }))}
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
