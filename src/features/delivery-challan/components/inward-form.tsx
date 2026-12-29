"use client";

import { useState } from "react";

import { Field, Notice } from "@/components/mfg/kit";
import { DateInput } from "@/components/ui/date-input";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { SearchSelect } from "@/features/masters/components/search-select";

import { saveInwardAction } from "../actions";
import { RECON_KEYS, RECON_LABELS, reconTotal, type InwardDc, type InwardInput, type ReconKey } from "../definitions";
import { FieldGrid, FormCard, FormShell, LineTable, NumberBox, num, toNumber, useDirty, useSave } from "./shared";

export type InwardInitial = Omit<InwardInput, "submit"> & { no: string };
type Typed = Partial<Record<ReconKey, string>>;

export function InwardForm({ challans, initial, today, dcId }: { challans: InwardDc[]; initial: InwardInitial | null; today: string; dcId: string }) {
  const { run, pending, error } = useSave("inward");
  const [head, setHead] = useState({
    date: initial?.date ?? today,
    dcPublicId: initial?.dcPublicId ?? dcId,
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
        ...head,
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
      <FormCard title="Inward information">
        <FieldGrid>
          <Field inline label="Inward No.">
            <Input value={initial?.no ?? "Generated on save"} readOnly disabled />
          </Field>
          <Field inline label="Returnable DC" required>
            <SearchSelect
              value={head.dcPublicId}
              onChange={(dcPublicId) => {
                if (dcPublicId === head.dcPublicId) return;
                set({ dcPublicId, receivedQty: "" });
                setTyped({});
              }}
              ariaLabel="Returnable DC"
              options={challans.map((c) => ({ value: c.publicId, label: `${c.no} · ${c.contractorName}` }))}
            />
          </Field>
          <Field inline label="Inward Date" required>
            <DateInput aria-label="Date" value={head.date} onChange={(date) => set({ date })} />
          </Field>
          <Field inline label="Contractor Challan Number" required>
            <Input value={head.contractorDocNo} onChange={(e) => set({ contractorDocNo: e.target.value })} />
          </Field>
          <Field inline label="Contractor Challan Date" required>
            <DateInput aria-label="Contractor challan date" value={head.contractorDocDate} onChange={(contractorDocDate) => set({ contractorDocDate })} />
          </Field>
        </FieldGrid>
      </FormCard>
      {dc ? (
        <>
          <FormCard title="Semi-finished goods receipt">
            <LineTable
              headers={["Product", "Expected", "QC accepted", "In inspection", "Receipt qty", "Pending after receipt"]}
              empty=""
              rows={[
                {
                  key: "out",
                  cells: [
                    `${dc.output.name} (${dc.output.uom})`,
                    dc.output.expected,
                    dc.output.accepted,
                    dc.output.inInspection,
                    <NumberBox key="q" label="Receipt quantity" className="w-28" value={head.receivedQty} onChange={(receivedQty) => set({ receivedQty })} />,
                    pendingOutput - (toNumber(head.receivedQty) || 0),
                  ],
                },
              ]}
            />
          </FormCard>
          <FormCard title={`Raw material reconciliation · allowed wastage ${dc.wastage}%`}>
            <LineTable
              headers={["Raw material", "Issued", "With contractor", ...RECON_KEYS.map((k) => RECON_LABELS[k]), "Remaining"]}
              empty="No raw material on this challan."
              rows={dc.lines.map((l) => ({
                key: l.lotId,
                cells: [
                  `${l.name} (${l.uom})`,
                  l.issued,
                  l.open,
                  ...RECON_KEYS.map((k) => (
                    <NumberBox
                      key={k}
                      label={`${RECON_LABELS[k]} of ${l.name}`}
                      className="w-24"
                      value={typed[l.lotId]?.[k] ?? ""}
                      onChange={(value) => setTyped((t) => ({ ...t, [l.lotId]: { ...t[l.lotId], [k]: value } }))}
                    />
                  )),
                  Math.round((l.open - reconTotal(recon(l.lotId))) * 1000) / 1000,
                ],
              }))}
            />
            <Field inline label="Inward / reconciliation remarks" hint="Required for supplier rejection or scrap.">
              <Textarea value={head.remarks} onChange={(e) => set({ remarks: e.target.value })} />
            </Field>
            <Notice>Stock is updated after the quality check: unused material goes back to its batch.</Notice>
          </FormCard>
        </>
      ) : null}
    </FormShell>
  );
}
