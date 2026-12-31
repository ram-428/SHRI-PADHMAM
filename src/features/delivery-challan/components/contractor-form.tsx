"use client";

import { PlusIcon, Trash2Icon } from "lucide-react";
import { useRef, useState } from "react";

import { Field, MiniTable, SelectBox } from "@/components/mfg/kit";
import { Button } from "@/components/ui/button";
import { DateInput } from "@/components/ui/date-input";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { SearchSelect } from "@/features/masters/components/search-select";

import { saveContractorDcAction } from "../actions";
import { OPERATIONS, type ContractorContext, type ContractorInput } from "../definitions";
import { FieldGrid, FormCard, FormShell, LineTable, NumberBox, num, toNumber, useDirty, useSave } from "./shared";

export type ContractorInitial = Omit<ContractorInput, "dispatch"> & { no: string };

interface DispatchRow {
  key: number;
  item: string;
  qty: string;
}

export function ContractorForm({ context, initial, today }: { context: ContractorContext; initial: ContractorInitial | null; today: string }) {
  const { run, pending, error } = useSave("returnable");
  const keySeq = useRef(initial?.lines.length ? initial.lines.length + 1 : 2);
  const emptyRow = (): DispatchRow => ({ key: keySeq.current++, item: "", qty: "" });

  const [head, setHead] = useState({
    date: initial?.date ?? today,
    dueDate: initial?.dueDate ?? "",
    contractorId: initial?.contractorId ?? "",
    indentNo: initial?.indentNo ?? "",
    productItem: initial?.productItem ?? "",
    workOrder: initial?.workOrder ?? "",
    purpose: initial?.purpose ?? "External job work",
    operation: initial?.operation ?? "",
    wastage: initial ? String(initial.wastage) : "",
    // Challans saved before the master was linked are matched to it by transporter name and truck.
    transporterId:
      initial?.transporterId ||
      context.transports.find((t) => t.transporter === initial?.transporter && t.truck === initial?.truck)?.id ||
      "",
    transporter: initial?.transporter ?? "",
    truck: initial?.truck ?? "",
    remarks: initial?.remarks ?? "",
    instructions: initial?.instructions ?? "",
    outputItem: initial?.outputItem ?? "",
    expected: initial ? String(initial.expected) : "",
  });
  const set = (patch: Partial<typeof head>) => setHead((h) => ({ ...h, ...patch }));

  // Starts with one empty row on create; preserves saved rows on edit (including older DCs without a product).
  const [rows, setRows] = useState<DispatchRow[]>(() =>
    initial?.lines.length
      ? initial.lines.map((l, idx) => ({ key: idx + 1, item: l.item, qty: String(l.qty) }))
      : [{ key: 1, item: "", qty: "" }],
  );

  const indentProducts = head.indentNo ? (context.indentProducts[head.indentNo] ?? []) : [];
  const productMaterials = head.productItem ? (context.productMaterials[head.productItem] ?? []) : [];
  // For older draft DCs saved before productItem existed, keep displaying saved material names/stock until a Product is picked.
  const lookupMaterials = head.productItem
    ? productMaterials
    : initial?.indentNo === head.indentNo
      ? (context.indentMaterials[head.indentNo] ?? [])
      : [];
  const materialById = new Map(lookupMaterials.map((m) => [m.item, m]));
  const contractor = context.contractors.find((c) => c.id === head.contractorId);
  const output = context.outputs.find((o) => o.id === head.outputItem);

  const hasRowData = rows.some((r) => r.item.trim() !== "" || r.qty.trim() !== "");
  const selectedIds = new Set(rows.map((r) => r.item).filter(Boolean));
  const noBom = Boolean(head.productItem) && productMaterials.length === 0;
  const canAddRow =
    Boolean(head.productItem) &&
    productMaterials.length > 0 &&
    rows.length < productMaterials.length &&
    selectedIds.size < productMaterials.length;

  function changeIndent(indentNo: string) {
    if (indentNo === head.indentNo) return;
    if ((head.productItem || hasRowData) && !window.confirm("Changing the Customer Indent will clear the selected product and material rows. Continue?")) {
      return;
    }
    set({ indentNo, productItem: "" });
    setRows([emptyRow()]);
  }

  function changeProduct(productItem: string) {
    if (productItem === head.productItem) return;
    if (hasRowData && !window.confirm("Changing the Product will clear the entered material rows. Continue?")) {
      return;
    }
    set({ productItem });
    setRows([emptyRow()]);
  }

  const updateRow = (key: number, patch: Partial<DispatchRow>) =>
    setRows((all) => all.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  const removeRow = (key: number) =>
    setRows((all) => (all.length === 1 ? [emptyRow()] : all.filter((r) => r.key !== key)));

  /** Choosing a transporter brings its truck number; changing it changes the truck. */
  function pickTransporter(id: string) {
    const t = context.transports.find((x) => x.id === id);
    set(
      t
        ? { transporterId: t.id, transporter: t.transporter, truck: t.truck }
        : { transporterId: "", transporter: "", truck: "" },
    );
  }
  const transportLabel = (t: (typeof context.transports)[number]) =>
    context.transports.filter((o) => o.transporter === t.transporter).length > 1
      ? `${t.transporter} — ${t.truck}`
      : t.transporter;
  // A saved challan whose transporter is not in the master still shows what it was saved with.
  const legacyTransport = !head.transporterId && head.transporter.trim();

  const rowProblem =
    rows
      .map((r) => {
        if (!r.item && r.qty.trim() === "") return null;
        if (!r.item) return "Select a material for each entered row.";
        const m = materialById.get(r.item);
        const label = m?.name ?? r.item;
        const qty = toNumber(r.qty);
        if (r.qty.trim() === "" || !(qty > 0)) return `${label}: enter an issue quantity greater than 0.`;
        if (m && qty > m.available) return `${label}: only ${m.available} ${m.uom} is in stock.`;
        return null;
      })
      .find(Boolean) ?? null;
  const validRows = rows.filter((r) => r.item && toNumber(r.qty) > 0);
  const problem = !head.date
    ? "Enter the DC date."
    : !head.dueDate
      ? "Enter the expected return date."
      : head.dueDate < head.date
        ? "The expected return date cannot be before the DC date."
        : !contractor
          ? "Choose the contractor."
          : !head.indentNo
            ? "Choose the Customer Indent."
            : !head.productItem
              ? "Choose the Product."
              : noBom
                ? "No BOM configured for this product."
                : !head.purpose.trim()
                  ? "Enter the purpose."
                  : !validRows.length && !rowProblem
                    ? "Select at least one material and enter its issue quantity."
                    : (rowProblem ??
                      (!head.operation
                        ? "Choose the job work process."
                        : head.wastage === "" || Number(head.wastage) > 100
                          ? "Enter an allowable wastage from 0 to 100%."
                          : !head.outputItem
                            ? "Choose the expected semi-finished product."
                            : !(toNumber(head.expected) > 0)
                              ? "Enter the expected output quantity."
                              : null));
  const dirty = useDirty([head, rows]);

  const save = (dispatch: boolean) => {
    if (dispatch && !window.confirm("Confirm and dispatch? The material leaves stock and the challan can no longer be changed.")) return;
    run(() =>
      saveContractorDcAction({
        ...head,
        publicId: initial?.publicId ?? null,
        version: initial?.version ?? null,
        wastage: num(head.wastage),
        expected: num(head.expected),
        lines: validRows.map((r) => ({ item: r.item, qty: num(r.qty) })),
        dispatch,
      }),
    );
  };

  const text = (key: keyof typeof head, label: string, required = false) => (
    <Field inline label={label} required={required}>
      <Input value={head[key]} onChange={(e) => set({ [key]: e.target.value })} />
    </Field>
  );

  return (
    <FormShell
      section="returnable"
      title={initial ? `Edit ${initial.no}` : "Create Contractor Returnable DC"}
      number={initial?.no ?? null}
      status={initial ? "Draft" : undefined}
      publicId={initial?.publicId}
      dirty={dirty}
      problem={problem}
      error={error}
      pending={pending}
      actions={[
        { label: "Save as Draft", onClick: () => save(false) },
        { label: "Confirm & Dispatch", onClick: () => save(true), primary: true },
      ]}
    >
      <FormCard title="Challan information">
        <FieldGrid>
          <Field inline label="DC No.">
            <Input value={initial?.no ?? "Generated on save"} readOnly disabled />
          </Field>
          <Field inline label="DC Date" required>
            <DateInput aria-label="Date" value={head.date} onChange={(date) => set({ date })} />
          </Field>
          <Field inline label="Expected Return Date" required>
            <DateInput aria-label="Expected return date" value={head.dueDate} onChange={(dueDate) => set({ dueDate })} />
          </Field>
          <Field inline label="Contractor Name" required>
            <SearchSelect
              value={head.contractorId}
              onChange={(contractorId) => set({ contractorId })}
              ariaLabel="Contractor"
              options={context.contractors.map((c) => ({ value: c.id, label: c.name }))}
            />
          </Field>
          <Field inline label="Contractor Address">
            <Input readOnly disabled value={contractor?.address ?? ""} />
          </Field>
          <Field inline label="Customer Indent" required>
            <SelectBox aria-label="Customer Indent" value={head.indentNo} onChange={(e) => changeIndent(e.target.value)}>
              <option value="">Select indent</option>
              {context.indents.map((i) => (
                <option key={i}>{i}</option>
              ))}
            </SelectBox>
          </Field>
          {text("workOrder", "Work Order")}
          {text("purpose", "Purpose", true)}
          <Field inline label="Transporter Name">
            <SelectBox
              aria-label="Transporter Name"
              value={head.transporterId || (legacyTransport ? "__saved" : "")}
              onChange={(e) => e.target.value !== "__saved" && pickTransporter(e.target.value)}
            >
              <option value="">Select transporter</option>
              {legacyTransport ? <option value="__saved">{head.transporter}</option> : null}
              {context.transports
                .filter((t) => t.active || t.id === head.transporterId)
                .map((t) => (
                  <option key={t.id} value={t.id}>
                    {transportLabel(t)}
                  </option>
                ))}
            </SelectBox>
          </Field>
          <Field inline label="Truck No.">
            <Input aria-label="Truck No." value={head.truck} readOnly disabled />
          </Field>
          <Field inline label="Product" required>
            <SearchSelect
              value={head.productItem}
              onChange={changeProduct}
              ariaLabel="Product"
              disabled={!head.indentNo}
              placeholder={head.indentNo ? "Select product" : "Select indent first"}
              options={indentProducts.map((p) => ({ value: p.id, label: p.name }))}
            />
          </Field>
        </FieldGrid>
      </FormCard>
      <FormCard
        title="Raw material dispatch"
        right={
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!canAddRow}
            onClick={() => setRows((all) => [...all, emptyRow()])}
          >
            <PlusIcon className="size-4" aria-hidden="true" />
            Add Item
          </Button>
        }
      >
        <LineTable
          headers={["Material *", "Available stock", "Issue qty *", ""]}
          empty={
            noBom
              ? "No BOM configured for this product"
              : head.indentNo
                ? "Select a Product to load its BOM materials."
                : "Select the Customer Indent and Product to load BOM materials."
          }
          rows={
            noBom && !hasRowData
              ? []
              : rows.map((row, idx) => {
                  const selected = row.item ? materialById.get(row.item) : undefined;
                  const options = (head.productItem ? productMaterials : lookupMaterials)
                    .filter((m) => m.item === row.item || !selectedIds.has(m.item))
                    .map((m) => ({ value: m.item, label: m.name }));
                  if (row.item && !options.some((o) => o.value === row.item)) {
                    options.unshift({ value: row.item, label: selected?.name ?? row.item });
                  }
                  return {
                    key: String(row.key),
                    cells: [
                      <SearchSelect
                        key="m"
                        value={row.item}
                        onChange={(item) => updateRow(row.key, { item, qty: "" })}
                        ariaLabel={`Material ${idx + 1}`}
                        disabled={!head.productItem && !row.item}
                        placeholder={
                          !head.productItem
                            ? "Select product first"
                            : noBom
                              ? "No BOM configured"
                              : "Select material"
                        }
                        options={options}
                      />,
                      selected ? `${selected.available} ${selected.uom}` : "—",
                      <NumberBox
                        key="q"
                        label={`Issue quantity ${selected?.name ?? idx + 1}`}
                        className="w-28"
                        decimals={selected?.decimals ?? 0}
                        value={row.qty}
                        onChange={(qty) => updateRow(row.key, { qty })}
                      />,
                      <Button
                        key="r"
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="text-destructive hover:bg-destructive/10 hover:text-destructive size-8"
                        aria-label={`Remove row ${idx + 1}`}
                        title="Remove"
                        disabled={rows.length === 1 && !row.item && row.qty.trim() === ""}
                        onClick={() => removeRow(row.key)}
                      >
                        <Trash2Icon className="size-4" aria-hidden="true" />
                      </Button>,
                    ],
                  };
                })
          }
        />
        {rowProblem ? <p className="text-destructive text-xs">{rowProblem}</p> : null}
      </FormCard>
      <FormCard title="Job work and expected semi-finished output">
        <div className="grid gap-x-4 gap-y-3 sm:grid-cols-2">
          <Field label="Job Work Process" required>
            <SelectBox aria-label="Job Work Process" value={head.operation} onChange={(e) => set({ operation: e.target.value })}>
              <option value="">Select process</option>
              {OPERATIONS.map((o) => (
                <option key={o}>{o}</option>
              ))}
            </SelectBox>
          </Field>
          <Field label="Allowable contractor wastage (%)" required hint="Agreed percentage of each issued raw material.">
            <NumberBox label="Allowable wastage" decimals={2} value={head.wastage} onChange={(wastage) => set({ wastage })} />
          </Field>
        </div>
        <MiniTable
          head={[{ label: "Expected semi-finished product *" }, { label: "UOM" }, { label: "Expected quantity *" }]}
        >
          <tr className="align-top">
            <td className="min-w-72">
              <SearchSelect
                value={head.outputItem}
                onChange={(outputItem) => set({ outputItem })}
                ariaLabel="Expected product"
                options={context.outputs.map((o) => ({ value: o.id, label: o.name }))}
              />
            </td>
            <td>{output?.uom ?? "—"}</td>
            <td className="w-48">
              <NumberBox label="Expected quantity" value={head.expected} onChange={(expected) => set({ expected })} />
            </td>
          </tr>
        </MiniTable>
        {context.outputs.length ? null : (
          <p className="text-muted-foreground text-[11px]">Add a Semi-Finished Goods item in the Item Master first.</p>
        )}
        <div className="grid gap-x-4 gap-y-3 sm:grid-cols-2">
          <Field label="Remarks">
            <Textarea rows={4} className="h-28! min-h-28! resize-y! text-sm!" aria-label="Remarks" value={head.remarks} onChange={(e) => set({ remarks: e.target.value })} />
          </Field>
          <Field label="Work Instructions">
            <Textarea rows={4} className="h-28! min-h-28! resize-y! text-sm!" aria-label="Work Instructions" value={head.instructions} onChange={(e) => set({ instructions: e.target.value })} />
          </Field>
        </div>
      </FormCard>
    </FormShell>
  );
}
