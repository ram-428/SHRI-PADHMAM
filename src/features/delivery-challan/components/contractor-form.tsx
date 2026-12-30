"use client";

import { useState } from "react";

import { Field, MiniTable, SelectBox } from "@/components/mfg/kit";
import { DateInput } from "@/components/ui/date-input";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { SearchSelect } from "@/features/masters/components/search-select";

import { saveContractorDcAction } from "../actions";
import { OPERATIONS, type ContractorContext, type ContractorInput } from "../definitions";
import { FieldGrid, FormCard, FormShell, LineTable, NumberBox, num, toNumber, useDirty, useSave } from "./shared";

export type ContractorInitial = Omit<ContractorInput, "dispatch"> & { no: string };

export function ContractorForm({ context, initial, today }: { context: ContractorContext; initial: ContractorInitial | null; today: string }) {
  const { run, pending, error } = useSave("returnable");
  const [head, setHead] = useState({
    date: initial?.date ?? today,
    dueDate: initial?.dueDate ?? "",
    contractorId: initial?.contractorId ?? "",
    indentNo: initial?.indentNo ?? "",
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
  // The raw materials are those of the BOM behind the chosen Customer Indent: one row each.
  const [issue, setIssue] = useState<Record<string, string>>(
    Object.fromEntries((initial?.lines ?? []).map((l) => [l.item, String(l.qty)])),
  );
  const materials = context.indentMaterials[head.indentNo] ?? [];
  const contractor = context.contractors.find((c) => c.id === head.contractorId);
  const output = context.outputs.find((o) => o.id === head.outputItem);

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

  // Each row names its material, so the message needs no item number.
  const rowProblem =
    materials
      .map((m) => {
        const raw = issue[m.item] ?? "";
        if (raw.trim() === "" || toNumber(raw) === 0) return null;
        const qty = toNumber(raw);
        if (!(qty > 0)) return `${m.name}: enter the issue quantity.`;
        return qty > m.available ? `${m.name}: only ${m.available} ${m.uom} is in stock.` : null;
      })
      .find(Boolean) ?? null;
  const issuing = materials.filter((m) => toNumber(issue[m.item] ?? "") > 0);
  const problem = !head.date
    ? "Enter the DC date."
    : !head.dueDate
      ? "Enter the expected return date."
      : head.dueDate < head.date
        ? "The expected return date cannot be before the DC date."
        : !contractor
          ? "Choose the contractor."
          : !head.indentNo
            ? "Choose the Customer Indent to load its raw materials."
            : !materials.length
              ? "The BOM of this Customer Indent has no raw materials."
              : !head.purpose.trim()
                ? "Enter the purpose."
                : !issuing.length && !rowProblem
                  ? "Enter the issue quantity of at least one raw material."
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
  const dirty = useDirty([head, issue]);

  const save = (dispatch: boolean) => {
    if (dispatch && !window.confirm("Confirm and dispatch? The material leaves stock and the challan can no longer be changed.")) return;
    run(() =>
      saveContractorDcAction({
        ...head,
        publicId: initial?.publicId ?? null,
        version: initial?.version ?? null,
        wastage: num(head.wastage),
        expected: num(head.expected),
        lines: issuing.map((m) => ({ item: m.item, qty: num(issue[m.item] ?? "") })),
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
            <SelectBox aria-label="Customer Indent" value={head.indentNo} onChange={(e) => set({ indentNo: e.target.value })}>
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
        </FieldGrid>
      </FormCard>
      <FormCard title="Raw material dispatch">
        <LineTable
          headers={["Raw material", "Available stock", "Issue qty *"]}
          empty={
            head.indentNo
              ? "The BOM of this Customer Indent has no raw materials."
              : "Select the Customer Indent to load the raw materials of its BOM."
          }
          rows={materials.map((m) => ({
            key: m.item,
            cells: [
              <span key="n" className="font-medium">
                {m.name}
              </span>,
              `${m.available} ${m.uom}`,
              <NumberBox
                key="q"
                label={`Issue quantity ${m.name}`}
                className="w-28"
                decimals={m.decimals}
                value={issue[m.item] ?? ""}
                onChange={(qty) => setIssue((all) => ({ ...all, [m.item]: qty }))}
              />,
            ],
          }))}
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
