"use client";

import { useState } from "react";

import { Field, Notice } from "@/components/mfg/kit";
import { DateInput } from "@/components/ui/date-input";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { SearchSelect } from "@/features/masters/components/search-select";

import { saveCustomerPoAction } from "../actions";
import { applicableRate, type CpoContext } from "../definitions";
import { AddButton, FieldGrid, FormCard, FormShell, LineHint, LineTable, NumberBox, firstProblem, num, useDirty, useRows, useSave } from "./shared";

export interface CpoInitial {
  no: string;
  customerId: string;
  address: string;
}

export function CpoForm({ context, initial, today }: { context: CpoContext; initial: CpoInitial | null; today: string }) {
  const { run, pending, error } = useSave("customer-po");
  const [customerId, setCustomerId] = useState(initial?.customerId ?? "");
  const [address, setAddress] = useState(initial?.address ?? "");
  const [reference, setReference] = useState("");
  const [effectiveFrom, setEffectiveFrom] = useState(today);

  /** The customer's rates in force on a date: the starting point of a new revision. */
  const current = (customer: string, date: string) =>
    context.products.flatMap((p) => {
      const applied = applicableRate(context.revisions, customer, p.id, date);
      return applied ? [{ item: p.id, rate: String(applied.rate) }] : [];
    });
  const blank = { item: "", rate: "" };
  const lines = useRows(initial ? current(initial.customerId, today) : [blank]);

  function reload(customer: string, date: string) {
    const rates = current(customer, date);
    lines.replace(rates.length ? rates : [blank]);
  }
  function pickCustomer(id: string) {
    if (id === customerId) return;
    setCustomerId(id);
    setAddress(context.customers.find((c) => c.id === id)?.address ?? "");
    reload(id, effectiveFrom);
  }

  const rowProblem = firstProblem(lines.rows, (r) =>
    !r.item ? "Choose a product." : r.rate === "" ? "Enter the unit rate." : null,
  );
  const problem = !customerId
    ? "Choose the customer."
    : !effectiveFrom
      ? "Enter the Effective From date."
      : !address.trim()
        ? "Enter the customer address."
        : !lines.rows.length
          ? "Add at least one product."
          : rowProblem;
  const dirty = useDirty([customerId, address, reference, effectiveFrom, lines.rows]);

  const save = () =>
    run(() =>
      saveCustomerPoAction({
        customerId,
        address,
        reference,
        effectiveFrom,
        revisionOf: initial?.no ?? "",
        items: lines.rows.map((r) => ({ item: r.item, rate: num(r.rate) })),
      }),
    );

  return (
    <FormShell
      section="customer-po"
      title={initial ? `Revise rates of ${initial.no}` : "Create Customer Purchase Order"}
      number={null}
      dirty={dirty}
      problem={problem}
      error={error}
      pending={pending}
      actions={[{ label: "Save Customer PO", onClick: save, primary: true }]}
    >
      <FormCard title="Purchase order information">
        <FieldGrid>
          <Field inline label="CPO No.">
            <Input value={"Generated on save"} readOnly disabled />
          </Field>
          <Field inline label="Customer" required>
            <SearchSelect
              value={customerId}
              onChange={pickCustomer}
              ariaLabel="Customer"
              options={context.customers.map((c) => ({ value: c.id, label: c.name }))}
            />
          </Field>
          <Field inline label="Effective From" required>
            <DateInput
              aria-label="Effective from"
              value={effectiveFrom}
              onChange={(v) => {
                setEffectiveFrom(v);
                if (v) reload(customerId, v);
              }}
            />
          </Field>
          <Field inline label="Customer PO No.">
            <Input value={reference} onChange={(e) => setReference(e.target.value)} />
          </Field>
          <Field inline label="Address" required className="sm:col-span-2">
            <Textarea value={address} onChange={(e) => setAddress(e.target.value)} />
          </Field>
        </FieldGrid>
        <Notice>
          Rates apply from the Effective From date until a newer one is saved for the same customer and product,
          and show on that customer&apos;s Sales DCs, including those already made. Saving adds a new record; earlier
          ones are kept.
        </Notice>
      </FormCard>
      <FormCard title="Product rates" right={<AddButton label="Add Product" disabled={Boolean(rowProblem)} onClick={() => lines.add(blank)} />}>
        <LineHint rows={lines.rows.length} problem={rowProblem} />
        <LineTable
          headers={["Product *", "UOM", "Unit Rate (₹) *"]}
          empty="Add a product to maintain its unit rate."
          onRemove={lines.remove}
          rows={lines.rows.map((r) => ({
            key: r.key,
            cells: [
              <div key="p" className="min-w-64">
                <SearchSelect
                  value={r.item}
                  ariaLabel="Product"
                  onChange={(item) => {
                    if (item === r.item) return;
                    const applied = applicableRate(context.revisions, customerId, item, effectiveFrom);
                    lines.change(r.key, { item, rate: applied ? String(applied.rate) : "" });
                  }}
                  options={context.products
                    .filter((p) => p.id === r.item || !lines.rows.some((x) => x.item === p.id))
                    .map((p) => ({ value: p.id, label: p.name }))}
                />
              </div>,
              context.products.find((p) => p.id === r.item)?.uom ?? "—",
              <NumberBox key="r" label="Unit rate" className="w-36" decimals={4} value={r.rate} onChange={(rate) => lines.change(r.key, { rate })} />,
            ],
          }))}
        />
      </FormCard>
    </FormShell>
  );
}
