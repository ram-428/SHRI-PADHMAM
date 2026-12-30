"use client";

import { useState } from "react";

import { Field, MiniTable, SelectBox } from "@/components/mfg/kit";
import { DateInput } from "@/components/ui/date-input";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { grnQty } from "@/features/goods-receipts/definitions";
import { SearchSelect } from "@/features/masters/components/search-select";

import { saveInwardAction } from "../actions";
import { RECON_KEYS, RECON_LABELS, reconTotal, type InwardDc, type InwardInput, type ReconKey } from "../definitions";
import { FormCard, FormShell, NumberBox, num, toNumber, useDirty, useSave } from "./shared";

export type InwardInitial = Omit<InwardInput, "submit"> & { no: string };
type Typed = Partial<Record<ReconKey, string>>;

export function InwardForm({ challans, initial, today, dcId }: { challans: InwardDc[]; initial: InwardInitial | null; today: string; dcId: string }) {
  const { run, pending, error } = useSave("inward");
  const [head, setHead] = useState({
    date: initial?.date ?? today,
    dcPublicId: initial?.dcPublicId ?? dcId,
    // Customer Indent and Contractor narrow the Returnable DCs; choosing a DC fills both in.
    indentNo: challans.find((c) => c.publicId === (initial?.dcPublicId ?? dcId))?.indentNo ?? "",
    contractorId: challans.find((c) => c.publicId === (initial?.dcPublicId ?? dcId))?.contractorId ?? "",
    contractorDocNo: initial?.contractorDocNo ?? "",
    contractorDocDate: initial?.contractorDocDate ?? "",
    receivedQty: initial ? String(initial.receivedQty) : "",
    remarks: initial?.remarks ?? "",
  });
  const set = (patch: Partial<typeof head>) => setHead((h) => ({ ...h, ...patch }));
  const [typed, setTyped] = useState<Record<string, Typed>>(() =>
    Object.fromEntries((initial?.lines ?? []).map((l) => [l.lotId, Object.fromEntries(RECON_KEYS.map((k) => [k, String(l[k])]))])),
  );
  const dc = challans.find((c) => c.publicId === head.dcPublicId);
  const recon = (lotId: string) =>
    Object.fromEntries(RECON_KEYS.map((k) => [k, toNumber(typed[lotId]?.[k] ?? "") || 0])) as Record<ReconKey, number>;
  const pendingOutput = dc ? dc.output.expected - dc.output.accepted - dc.output.inInspection : 0;

  // Dropdown choices: every list is narrowed by what is already chosen above or beside it.
  const unique = <T,>(values: T[]) => [...new Set(values)];
  const indents = unique(challans.map((c) => c.indentNo).filter(Boolean));
  const contractors = unique(challans.filter((c) => !head.indentNo || c.indentNo === head.indentNo).map((c) => c.contractorId)).map(
    (id) => ({ id, name: challans.find((c) => c.contractorId === id)!.contractorName }),
  );
  const matching = challans.filter(
    (c) => (!head.indentNo || c.indentNo === head.indentNo) && (!head.contractorId || c.contractorId === head.contractorId),
  );

  function chooseDc(dcPublicId: string) {
    if (dcPublicId === head.dcPublicId) return;
    const chosen = challans.find((c) => c.publicId === dcPublicId);
    set({
      dcPublicId,
      receivedQty: "",
      ...(chosen ? { indentNo: chosen.indentNo, contractorId: chosen.contractorId } : {}),
    });
    setTyped({});
  }
  /** Indent or contractor changed: keep the challan only if it still matches, and take a sole match. */
  function narrow(next: { indentNo: string; contractorId: string }) {
    const fits = challans.filter(
      (c) => (!next.indentNo || c.indentNo === next.indentNo) && (!next.contractorId || c.contractorId === next.contractorId),
    );
    const keep = fits.find((c) => c.publicId === head.dcPublicId);
    const pick = keep ?? (fits.length === 1 ? fits[0]! : undefined);
    if (pick?.publicId !== head.dcPublicId) {
      set({ ...(pick ? { indentNo: pick.indentNo, contractorId: pick.contractorId } : next), dcPublicId: pick?.publicId ?? "", receivedQty: "" });
      setTyped({});
    } else set(next);
  }

  // One row per raw material in DC Items; reconciliation stays per stock batch, where unused material returns.
  const issuedItems = dc
    ? [...dc.lines.reduce((m, l) => m.set(l.item, { name: l.name, uom: l.uom, issued: (m.get(l.item)?.issued ?? 0) + l.issued }), new Map<string, { name: string; uom: string; issued: number }>()).values()]
    : [];
  const nameOf = (l: InwardDc["lines"][number]) =>
    dc!.lines.filter((x) => x.item === l.item).length > 1 ? `${l.name} · ${l.grnNo}` : l.name;

  const entered = Boolean(toNumber(head.receivedQty) > 0) || (dc?.lines ?? []).some((l) => reconTotal(recon(l.lotId)) > 0);
  const over = dc?.lines.find((l) => reconTotal(recon(l.lotId)) - l.open > 1e-6);
  const rejected = (dc?.lines ?? []).some((l) => recon(l.lotId).rejected > 0 || recon(l.lotId).scrap > 0);
  const problem = !dc
    ? "Choose the Returnable DC."
    : !head.date
      ? "Enter the inward date."
      : !head.contractorDocNo.trim()
        ? "Enter the contractor challan number."
        : !head.contractorDocDate
          ? "Enter the contractor challan date."
          : !entered
            ? "Enter a goods receipt or a raw material quantity."
            : over
              ? `${over.name}: more than the ${over.open} ${over.uom} with the contractor.`
              : rejected && !head.remarks.trim()
                ? "Enter remarks for rejected or scrap material."
                : null;
  const dirty = useDirty([head, typed]);

  const save = (submit: boolean) => {
    if (submit && !window.confirm("Post this inward for quality check?")) return;
    run(() =>
      saveInwardAction({
        date: head.date,
        dcPublicId: head.dcPublicId,
        contractorDocNo: head.contractorDocNo,
        contractorDocDate: head.contractorDocDate,
        remarks: head.remarks,
        publicId: initial?.publicId ?? null,
        version: initial?.version ?? null,
        receivedQty: head.receivedQty.trim() === "" ? 0 : num(head.receivedQty),
        lines: (dc?.lines ?? []).map((l) => ({ lotId: l.lotId, ...recon(l.lotId) })),
        submit,
      }),
    );
  };

  return (
    <FormShell
      section="inward"
      title={initial ? `Edit ${initial.no}` : "Create Contractor Material Inward"}
      number={initial?.no ?? null}
      status={initial ? "Draft" : undefined}
      publicId={initial?.publicId}
      dirty={dirty}
      problem={problem}
      error={error}
      pending={pending}
      actions={[
        { label: "Save as Draft", onClick: () => save(false) },
        { label: "Confirm Inward", onClick: () => save(true), primary: true },
      ]}
    >
      <FormCard title="Challan information">
        <div className="grid gap-x-4 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="DC Number">
            <Input value={initial?.no ?? "Generated on save"} readOnly disabled />
          </Field>
          <Field label="Customer Indent" required>
            <SelectBox
              aria-label="Customer Indent"
              value={head.indentNo}
              onChange={(e) => {
                const indentNo = e.target.value;
                // The contractor stays only if it has a challan on the newly chosen indent.
                const keep = !indentNo || challans.some((c) => c.indentNo === indentNo && c.contractorId === head.contractorId);
                narrow({ indentNo, contractorId: keep ? head.contractorId : "" });
              }}
            >
              <option value="">Select indent</option>
              {indents.map((i) => (
                <option key={i}>{i}</option>
              ))}
            </SelectBox>
          </Field>
          <Field label="Work Order">
            <Input aria-label="Work Order" value={dc?.workOrder ?? ""} readOnly disabled />
          </Field>
          <Field label="Inward Date" required>
            <DateInput aria-label="Date" value={head.date} onChange={(date) => set({ date })} />
          </Field>
          <Field label="Contractor Name" required>
            <SelectBox
              aria-label="Contractor Name"
              value={head.contractorId}
              onChange={(e) => narrow({ indentNo: head.indentNo, contractorId: e.target.value })}
            >
              <option value="">Select contractor</option>
              {contractors.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </SelectBox>
          </Field>
          <Field label="Returnable DC" required>
            <SearchSelect
              value={head.dcPublicId}
              onChange={chooseDc}
              ariaLabel="Returnable DC"
              options={matching.map((c) => ({ value: c.publicId, label: `${c.no} · ${c.operation}` }))}
            />
          </Field>
          <Field label="Contractor Challan Number" required>
            <Input value={head.contractorDocNo} onChange={(e) => set({ contractorDocNo: e.target.value })} />
          </Field>
          <Field label="Contractor Challan Date" required>
            <DateInput aria-label="Contractor challan date" value={head.contractorDocDate} onChange={(contractorDocDate) => set({ contractorDocDate })} />
          </Field>
        </div>
      </FormCard>
      {dc ? (
        <>
          <FormCard title="DC Items">
            <p className="text-muted-foreground text-xs">
              Raw materials issued against the selected Returnable DC. Read-only reference; issued quantity is not actual consumption.
            </p>
            <MiniTable head={[{ label: "Raw material" }, { label: "Issued qty" }]}>
              {issuedItems.map((m) => (
                <tr key={m.name}>
                  <td className="font-medium">{m.name}</td>
                  <td className="tabular-nums">
                    {grnQty(m.issued)} {m.uom}
                  </td>
                </tr>
              ))}
            </MiniTable>
            <p className="text-muted-foreground text-xs">
              {issuedItems.length} of {issuedItems.length} issued material lines displayed · All issued items displayed.
            </p>
          </FormCard>
          <FormCard title="Semi-finished goods receipt">
            <MiniTable
              head={[
                { label: "Semi-finished product" },
                { label: "UOM" },
                { label: "Expected" },
                { label: "QC accepted" },
                { label: "In inspection" },
                { label: "Receipt qty" },
                { label: "Pending after receipt" },
              ]}
            >
              <tr>
                <td className="font-medium">{dc.output.name}</td>
                <td>{dc.output.uom}</td>
                <td className="tabular-nums">{grnQty(dc.output.expected)}</td>
                <td className="tabular-nums">{grnQty(dc.output.accepted)}</td>
                <td className="tabular-nums">{grnQty(dc.output.inInspection)}</td>
                <td>
                  <NumberBox label="Receipt quantity" className="w-32 text-left" value={head.receivedQty} onChange={(receivedQty) => set({ receivedQty })} />
                </td>
                <td className="tabular-nums">{grnQty(pendingOutput - (toNumber(head.receivedQty) || 0))}</td>
              </tr>
            </MiniTable>
          </FormCard>
          <FormCard title="Raw material reconciliation" right={<span className="text-muted-foreground text-xs">Allowed wastage: {dc.wastage}%</span>}>
            <p className="text-muted-foreground text-xs">
              Enter actual quantities for this inward in each material&apos;s own UOM. Supplier rejection returns the original raw material, not the converted product.
            </p>
            <MiniTable
              head={[
                { label: "Raw material" },
                { label: "UOM" },
                { label: "Available at contractor" },
                ...RECON_KEYS.map((k) => ({ label: RECON_LABELS[k] })),
                { label: "Remaining" },
              ]}
            >
              {dc.lines.map((l) => (
                <tr key={l.lotId}>
                  <td className="font-medium">{nameOf(l)}</td>
                  <td>{l.uom}</td>
                  <td className="tabular-nums">{grnQty(l.open)}</td>
                  {RECON_KEYS.map((k) => (
                    <td key={k}>
                      <NumberBox
                        label={`${RECON_LABELS[k]} of ${l.name}`}
                        className="w-28 text-left"
                        value={typed[l.lotId]?.[k] ?? ""}
                        onChange={(value) => setTyped((t) => ({ ...t, [l.lotId]: { ...t[l.lotId], [k]: value } }))}
                      />
                    </td>
                  ))}
                  <td className="tabular-nums">{grnQty(Math.round((l.open - reconTotal(recon(l.lotId))) * 1000) / 1000)}</td>
                </tr>
              ))}
              {!dc.lines.length ? (
                <tr>
                  <td colSpan={RECON_KEYS.length + 4} className="text-muted-foreground">
                    No raw material on this challan.
                  </td>
                </tr>
              ) : null}
            </MiniTable>
          </FormCard>
          <FormCard title="Inward / reconciliation remarks">
            <Textarea
              rows={4}
              className="h-28! min-h-28! resize-y! text-sm!"
              aria-label="Inward / reconciliation remarks"
              value={head.remarks}
              onChange={(e) => set({ remarks: e.target.value })}
            />
            <p className="text-muted-foreground text-xs">
              Required for supplier rejection or scrap. Stock posts only after QC. A raw-material-only inward is permitted.
            </p>
          </FormCard>
        </>
      ) : null}
    </FormShell>
  );
}
