"use client";

import Link from "next/link";
import { useState } from "react";

import { Field, Notice, SelectBox } from "@/components/mfg/kit";
import { DateInput } from "@/components/ui/date-input";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { SearchSelect } from "@/features/masters/components/search-select";
import { ROUTES } from "@/constants/routes";
import { formatDate } from "@/utils/format";

import { savePurchaseReturnAction } from "../actions";
import type { ReturnContext } from "../definitions";
import { AddButton, FieldGrid, FormCard, FormShell, LineTable, NumberBox, firstProblem, num, toNumber, useDirty, useRows, useSave } from "./shared";

export interface ReturnInitial {
  publicId: string;
  version: string;
  no: string;
  date: string;
  supplierId: string;
  grnPublicId: string;
  transporter: string;
  truck: string;
  purpose: string;
  remarks: string;
  lines: { poLine: number; qty: number }[];
}

export function ReturnForm({ context, initial, today }: { context: ReturnContext; initial: ReturnInitial | null; today: string }) {
  const { run, pending, error } = useSave("purchase-returns");
  const [head, setHead] = useState({
    date: initial?.date ?? today,
    supplierId: initial?.supplierId ?? "",
    grnPublicId: initial?.grnPublicId ?? "",
    transporter: initial?.transporter ?? "",
    truck: initial?.truck ?? "",
    purpose: initial?.purpose ?? "",
    remarks: initial?.remarks ?? "",
  });
  const set = (patch: Partial<typeof head>) => setHead((h) => ({ ...h, ...patch }));
  const [filter, setFilter] = useState<"rejected" | "all">("rejected");
  const lines = useRows(initial?.lines.map((l) => ({ poLine: l.poLine, qty: String(l.qty) })) ?? []);

  const supplier = context.suppliers.find((s) => s.id === head.supplierId);
  const grn = context.grns.find((g) => g.publicId === head.grnPublicId);
  const grns = context.grns.filter(
    (g) => g.supplierId === head.supplierId && g.lines.length && (filter === "all" || g.rejectedOpen || g.publicId === head.grnPublicId),
  );
  const unused = grn?.lines.filter((l) => !lines.rows.some((r) => r.poLine === l.poLine)) ?? [];

  function pickGrn(id: string) {
    if (id === head.grnPublicId) return;
    set({ grnPublicId: id });
    // Rejected quantities are filled in ready to go back.
    lines.replace(context.grns.find((g) => g.publicId === id)?.lines.map((l) => ({ poLine: l.poLine, qty: l.rejected ? String(l.rejected) : "0" })) ?? []);
  }

  const rowProblem = firstProblem(lines.rows, (r) => {
    const returnable = grn?.lines.find((l) => l.poLine === r.poLine)?.returnable ?? 0;
    const qty = toNumber(r.qty) || 0;
    return qty > returnable ? `Only ${returnable} can be returned.` : null;
  });
  const problem = !head.date
    ? "Enter the DC date."
    : !head.supplierId
      ? "Choose the supplier."
      : !grn
        ? "Choose the GRN."
        : !head.purpose.trim()
          ? "Enter the reason for the purchase return."
          : !lines.rows.some((r) => toNumber(r.qty) > 0)
            ? "Enter a return quantity for at least one item."
            : // Items left at zero are not sent back.
              rowProblem;
  const dirty = useDirty([head, lines.rows]);

  const save = (release: boolean) => {
    if (release && !window.confirm("Release this purchase return? Stock is updated and it can no longer be changed.")) return;
    run(() =>
      savePurchaseReturnAction({
        publicId: initial?.publicId ?? null,
        version: initial?.version ?? null,
        date: head.date,
        grnPublicId: head.grnPublicId,
        transporter: head.transporter,
        truck: head.truck,
        purpose: head.purpose,
        remarks: head.remarks,
        lines: lines.rows.filter((r) => toNumber(r.qty) > 0).map((r) => ({ poLine: r.poLine, qty: num(r.qty) })),
        release,
      }),
    );
  };

  return (
    <FormShell
      section="purchase-returns"
      title={initial ? `Edit ${initial.no}` : "Create Purchase Return DC"}
      number={initial?.no ?? null}
      status={initial ? "Draft" : undefined}
      publicId={initial?.publicId}
      dirty={dirty}
      problem={problem}
      error={error}
      pending={pending}
      actions={[
        { label: "Save as Draft", onClick: () => save(false) },
        { label: "Release Purchase Return", onClick: () => save(true), primary: true },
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
          <Field inline label="Consignee / Supplier" required>
            <SearchSelect
              value={head.supplierId}
              onChange={(supplierId) => {
                if (supplierId === head.supplierId) return;
                set({ supplierId, grnPublicId: "" });
                lines.replace([]);
              }}
              ariaLabel="Supplier"
              options={context.suppliers.map((s) => ({ value: s.id, label: s.name }))}
            />
          </Field>
          <Field inline label="GRN Filter">
            <SelectBox value={filter} onChange={(e) => setFilter(e.target.value as "rejected" | "all")}>
              <option value="rejected">QC rejected, pending return</option>
              <option value="all">All inspected GRNs</option>
            </SelectBox>
          </Field>
          <Field inline label="GRN No." required>
            <SearchSelect
              value={head.grnPublicId}
              onChange={pickGrn}
              ariaLabel="GRN"
              options={grns.map((g) => ({ value: g.publicId, label: `${g.no} · ${formatDate(g.date)}` }))}
            />
          </Field>
          <Field inline label="Supplier Invoice / DC No.">
            <Input readOnly disabled value={grn?.documentNo ?? ""} />
          </Field>
          <Field inline label="Supplier Invoice / DC Date">
            <Input readOnly disabled value={grn?.documentDate ? formatDate(grn.documentDate) : ""} />
          </Field>
          <Field inline label="Consignee Address">
            <Input readOnly disabled value={supplier?.address ?? ""} />
          </Field>
          <Field inline label="Transporter Name">
            <Input value={head.transporter} onChange={(e) => set({ transporter: e.target.value })} />
          </Field>
          <Field inline label="Truck / Vehicle No.">
            <Input value={head.truck} onChange={(e) => set({ truck: e.target.value })} />
          </Field>
          <Field inline label="Reason for Purchase Return" required>
            <Input value={head.purpose} onChange={(e) => set({ purpose: e.target.value })} />
          </Field>
          <Field inline label="Return Remarks" className="sm:col-span-2">
            <Textarea value={head.remarks} onChange={(e) => set({ remarks: e.target.value })} />
          </Field>
        </FieldGrid>
        {grn ? (
          <Notice>
            Original record:{" "}
            <Link className="text-primary font-medium underline" href={`${ROUTES.GOODS_RECEIPT}?id=${grn.publicId}`} target="_blank">
              {grn.no}
            </Link>
          </Notice>
        ) : null}
      </FormCard>
      <FormCard
        title="Purchase return items"
        right={<AddButton label="Add Item" disabled={!unused.length} onClick={() => lines.add({ poLine: unused[0]!.poLine, qty: "0" })} />}
      >
        <LineTable
          headers={["Item", "UOM", "QC rejected", "Returnable", "Return Qty *"]}
          empty="Select the supplier and GRN to load the items."
          onRemove={lines.remove}
          rows={lines.rows.map((r) => {
            const source = grn?.lines.find((l) => l.poLine === r.poLine);
            return {
              key: r.key,
              cells: [
                <SelectBox key="i" aria-label="Item" className="min-w-64" value={r.poLine} onChange={(e) => lines.change(r.key, { poLine: Number(e.target.value) })}>
                  {grn?.lines
                    .filter((l) => l.poLine === r.poLine || unused.includes(l))
                    .map((l) => (
                      <option key={l.poLine} value={l.poLine}>
                        {l.name}
                      </option>
                    ))}
                </SelectBox>,
                source?.uom ?? "—",
                source?.rejected ?? 0,
                source?.returnable ?? 0,
                <NumberBox key="q" label="Return quantity" className="w-28" value={r.qty} onChange={(qty) => lines.change(r.key, { qty })} />,
              ],
            };
          })}
        />
      </FormCard>
    </FormShell>
  );
}
