"use client";

import { PlusIcon, Trash2Icon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";

import { Field, MiniTable, Modal, Notice, PageTitle, ReadValue, SelectBox } from "@/components/mfg/kit";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DateInput } from "@/components/ui/date-input";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ROUTES } from "@/constants/routes";
import { SearchSelect } from "@/features/masters/components/search-select";
import { cleanNumber, poDate } from "@/features/purchase-orders/definitions";

import { saveGoodsReceiptAction } from "../actions";
import {
  CERTIFICATE_OPTIONS,
  COA_OPTIONS,
  DELIVERY_OPTIONS,
  FREIGHT_BILLING_OPTIONS,
  FREIGHT_OPTIONS,
  PURCHASE_TYPES,
  WHOLE_UOMS,
  costCalc,
  freightNote,
  grnMoney,
  grnQty,
  shortExcess,
  type GrnContext,
  type GrnDetail,
  type GrnLine,
  type GrnPoLine,
} from "../definitions";
import { GoodsReceiptDocument } from "./goods-receipt-document";

interface FormRow {
  /** Stable row key, so typed values stay with their row when another is removed. */
  key: number;
  /** Position of the schedule line on the order; null until the item and date are chosen. */
  poLine: number | null;
  item: string;
  received: string;
  batch: string;
  mfg: string;
  expiry: string;
  duty: string;
  cess: string;
  gst: string;
}

interface GoodsReceiptFormProps {
  context: GrnContext;
  /** The receipt being changed; null for a new one. */
  detail: GrnDetail | null;
  /** Order to start the receipt from (the Create GRN button of an issued order). */
  initialPo: string;
  today: string;
  company: string;
  unit: string;
}

const money = (v: string) => (v === "" ? 0 : Number(v) || 0);

export function GoodsReceiptForm({
  context,
  detail,
  initialPo,
  today,
  company,
  unit,
}: GoodsReceiptFormProps) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const saved = detail !== null;
  const startPo = detail?.poPublicId ?? initialPo;
  const startOrder = context.orders.find((o) => o.publicId === startPo);

  const [supplierId, setSupplierId] = useState(detail?.supplierId ?? startOrder?.supplierId ?? "");
  const [poId, setPoId] = useState(startOrder ? startPo : "");
  const [date, setDate] = useState(detail?.date ?? today);
  const [documentNo, setDocumentNo] = useState(detail?.documentNo ?? "");
  const [documentDate, setDocumentDate] = useState(detail?.documentDate ?? "");
  const [gateNo, setGateNo] = useState(detail?.gateNo ?? "");
  const [gateDate, setGateDate] = useState(detail?.gateDate ?? "");
  const [boxCount, setBoxCount] = useState(detail?.boxCount ?? "");
  const [coaEnclosed, setCoaEnclosed] = useState(detail?.coaEnclosed ?? "");
  const [certificate, setCertificate] = useState(detail?.certificate ?? "");
  const [transporter, setTransporter] = useState(detail?.transporter ?? "");
  const [freight, setFreight] = useState(detail?.freight ?? "");
  const [freightBilled, setFreightBilled] = useState(detail?.freightBilled ?? "");
  const [freightAmount, setFreightAmount] = useState(detail?.freightAmount ? String(detail.freightAmount) : "");
  const [delivery, setDelivery] = useState(detail?.delivery ?? "");
  const [collection, setCollection] = useState(detail?.collection ? String(detail.collection) : "");
  const [handling, setHandling] = useState(detail?.handling ? String(detail.handling) : "");
  const [lrNo, setLrNo] = useState(detail?.lrNo ?? "");
  const [lrDate, setLrDate] = useState(detail?.lrDate ?? "");
  const [lrDetails, setLrDetails] = useState(detail?.lrDetails ?? "");
  const [purchaseType, setPurchaseType] = useState(detail?.purchaseType ?? "");
  const [rows, setRows] = useState<FormRow[]>(
    () =>
      detail?.lines.map((l, key) => ({
        key,
        poLine: l.poLine,
        item: l.item,
        received: String(l.received),
        batch: l.batch,
        mfg: l.mfg,
        expiry: l.expiry,
        duty: String(l.duty),
        cess: String(l.cess),
        gst: String(l.gst),
      })) ?? [],
  );
  const [preview, setPreview] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const order = context.orders.find((o) => o.publicId === poId);
  const poLines = useMemo(() => order?.lines ?? [], [order]);
  const imported = purchaseType === "Imported";
  const openOrders = context.orders.filter((o) => o.lines.length > 0 || o.publicId === poId);
  const vendorOptions = openOrders.map((o) => {
    const name = context.suppliers.find((s) => s.id === o.supplierId)?.name ?? "";
    const several = openOrders.filter((x) => x.supplierId === o.supplierId).length > 1;
    return { value: o.publicId, label: several ? `${name} — ${o.no}` : name };
  });
  const supplierName = detail?.supplierName ?? context.suppliers.find((s) => s.id === supplierId)?.name ?? "";

  const lineOf = (r: FormRow): GrnPoLine | undefined =>
    r.poLine === null ? undefined : poLines.find((l) => l.poLine === r.poLine);
  const usedElsewhere = (key: number) =>
    new Set(rows.filter((r) => r.key !== key && r.poLine !== null).map((r) => r.poLine));
  /** Schedule lines of an item a row can still pick. */
  const schedulesFor = (key: number, item: string) =>
    poLines.filter((l) => l.item === item && !usedElsewhere(key).has(l.poLine));
  const itemChoices = (key: number) => {
    const used = usedElsewhere(key);
    return [...new Map(poLines.filter((l) => !used.has(l.poLine)).map((l) => [l.item, l])).values()];
  };
  const canAddRow = !saved && order && rows.length < poLines.length;

  function change<T>(setter: (value: T) => void, value: T) {
    setter(value);
    setDirty(true);
  }
  const setRow = (key: number, next: Partial<FormRow>) =>
    change(
      setRows,
      rows.map((r) => (r.key === key ? { ...r, ...next } : r)),
    );

  // The vendor list holds one entry per open order; choosing it fills the (read-only) PO No.
  function changeVendor(id: string) {
    if (id === poId) return;
    if (rows.length && !window.confirm("Changing the vendor clears the order and all added items. Continue?"))
      return;
    setPoId(id);
    setSupplierId(context.orders.find((o) => o.publicId === id)?.supplierId ?? "");
    setRows([]);
    setDirty(true);
  }

  function pickItem(key: number, item: string) {
    const options = schedulesFor(key, item);
    setRow(key, {
      item,
      // Only one delivery date to choose from: take it.
      poLine: options.length === 1 ? options[0]!.poLine : null,
      received: "",
    });
  }

  const addRow = () =>
    change(setRows, [
      ...rows,
      {
        key: Math.max(-1, ...rows.map((r) => r.key)) + 1,
        poLine: null,
        item: "",
        received: "",
        batch: "",
        mfg: "",
        expiry: "",
        duty: "",
        cess: "",
        gst: "",
      },
    ]);

  // ---- freight rules
  const absorbed = freight === "Paid" && freightBilled === "Supplier absorbs freight";
  function changeFreight(v: string) {
    setFreight(v);
    if (v !== "Paid") setFreightBilled("");
    if (!v) setFreightAmount("");
    setDirty(true);
  }
  function changeBilled(v: string) {
    setFreightBilled(v);
    if (v === "Supplier absorbs freight") setFreightAmount("");
    setDirty(true);
  }
  function changeDelivery(v: string) {
    setDelivery(v);
    if (v !== "Godown") setCollection("");
    setDirty(true);
  }

  // ---- validation
  function rowProblem(r: FormRow): string | null {
    const l = lineOf(r);
    if (!l) return "Choose the item and its delivery date.";
    const qty = Number(r.received);
    if (!(qty > 0)) return "Enter the received quantity.";
    if (qty > l.pending) return `Received quantity exceeds the outstanding ${grnQty(l.pending)} ${l.uom}.`;
    if (r.mfg && r.expiry && r.expiry < r.mfg)
      return "The expiry date must be on or after the manufacturing date.";
    if (imported && (r.duty === "" || r.cess === ""))
      return "Enter both Duty and Cess for imported material (0 if not applicable).";
    return null;
  }
  const firstRowProblem = (() => {
    for (const [i, r] of rows.entries()) {
      const p = rowProblem(r);
      if (p) return `Item ${i + 1}: ${p}`;
    }
    return null;
  })();
  const problem = (() => {
    if (!order) return "Choose the vendor and the purchase order.";
    if (!date) return "Enter the GRN date.";
    if (date < order.date) return "The GRN date must not be before the PO date.";
    if (date > today) return "The GRN date must not be in the future.";
    if (!purchaseType) return "Select Domestic or Imported in Purchase Type.";
    if (money(freightAmount) > 0 && !freight) return "Select Paid or To Pay for freight.";
    if (freight === "Paid" && money(freightAmount) > 0 && !freightBilled)
      return "Select whether supplier-paid freight is in the supplier invoice or absorbed by the supplier.";
    if (freight === "To pay" && !delivery) return "Select Door or Godown delivery for To Pay freight.";
    if (!rows.length) return "Click Add Item and choose at least one delivery schedule.";
    return firstRowProblem;
  })();

  // ---- cost
  const cost = useMemo(
    () =>
      costCalc(
        {
          freight,
          freightBilled,
          freightAmount: money(freightAmount),
          delivery,
          collection: money(collection),
          handling: money(handling),
        },
        rows.map((r) => ({
          received: Number(r.received) || 0,
          rate: poLines.find((l) => l.poLine === r.poLine)?.rate ?? 0,
          duty: money(r.duty),
          cess: money(r.cess),
          gst: money(r.gst),
        })),
      ),
    [rows, poLines, freight, freightBilled, freightAmount, delivery, collection, handling],
  );

  /** The receipt as typed, for the preview. */
  const typed: GrnDetail | null = order
    ? {
        publicId: detail?.publicId ?? "",
        qcStatus: "Pending",
        company,
        unit,
        no: detail?.no ?? "Generated on save",
        date,
        supplierId,
        supplierName,
        poPublicId: order.publicId,
        poNo: order.no,
        poDate: order.date,
        documentNo,
        documentDate,
        gateNo,
        gateDate,
        boxCount,
        coaEnclosed,
        certificate,
        transporter,
        freight,
        freightBilled: freight === "Paid" ? freightBilled : "",
        freightAmount: absorbed ? 0 : money(freightAmount),
        delivery,
        collection: delivery === "Godown" ? money(collection) : 0,
        handling: money(handling),
        lrNo,
        lrDate,
        lrDetails,
        purchaseType,
        lines: rows.flatMap((r, i): GrnLine[] => {
          const l = lineOf(r);
          if (!l) return [];
          return [
            {
              poLine: l.poLine,
              item: l.item,
              name: l.name,
              sap: l.sap,
              uom: l.uom,
              delivery: l.delivery,
              ordered: l.ordered,
              pending: l.pending,
              received: Number(r.received) || 0,
              batch: r.batch,
              mfg: r.mfg,
              expiry: r.expiry,
              rate: l.rate,
              duty: money(r.duty),
              cess: money(r.cess),
              gst: money(r.gst),
              landed: cost.lines[i]!,
            },
          ];
        }),
        totals: cost.totals,
        history: [],
        version: detail?.version ?? "",
      }
    : null;

  function save() {
    setError(null);
    if (problem) {
      setError(problem);
      toast.error(problem);
      return;
    }
    startTransition(async () => {
      const result = await saveGoodsReceiptAction({
        publicId: detail?.publicId ?? null,
        version: detail?.version ?? null,
        poPublicId: poId,
        date,
        documentNo,
        documentDate,
        gateNo,
        gateDate,
        boxCount,
        coaEnclosed,
        certificate,
        transporter,
        freight,
        freightBilled: freight === "Paid" ? freightBilled : "",
        freightAmount: absorbed ? 0 : money(freightAmount),
        delivery,
        collection: delivery === "Godown" ? money(collection) : 0,
        handling: money(handling),
        lrNo,
        lrDate,
        lrDetails,
        purchaseType,
        lines: rows.map((r) => ({
          poLine: r.poLine ?? -1,
          received: Number(r.received) || 0,
          batch: r.batch,
          mfg: r.mfg,
          expiry: r.expiry,
          duty: r.duty === "" ? null : money(r.duty),
          cess: r.cess === "" ? null : money(r.cess),
          gst: r.gst === "" ? null : money(r.gst),
        })),
      });
      if (!result.success) {
        const message =
          result.errors.find((e) => e.field === "root")?.message ??
          result.errors[0]?.message ??
          result.message;
        setError(message);
        toast.error(message);
        return;
      }
      toast.success(saved ? `Updated ${result.data.no}` : `Goods receipt saved as ${result.data.no}`);
      setDirty(false);
      router.push(`${ROUTES.GOODS_RECEIPT}?id=${result.data.publicId}`);
      router.refresh();
    });
  }

  function cancel() {
    if (dirty && !window.confirm("Discard unsaved changes?")) return;
    router.push(detail ? `${ROUTES.GOODS_RECEIPT}?id=${detail.publicId}` : ROUTES.GOODS_RECEIPTS);
  }

  function showPreview() {
    if (!typed || !typed.lines.length) {
      setError("Choose the order and add at least one item to preview the receipt.");
      return;
    }
    setError(null);
    setPreview(true);
  }

  const amountInput = (value: string, set: (v: string) => void, label: string, disabled = false) => (
    <Input
      className="text-right tabular-nums"
      inputMode="decimal"
      maxLength={14}
      placeholder="0.00"
      aria-label={label}
      value={value}
      disabled={disabled}
      onChange={(e) => change(set, cleanNumber(e.target.value, 2))}
    />
  );

  return (
    <div className="space-y-5">
      <PageTitle
        title={saved ? "Edit Goods Receipt Note" : "Create Goods Receipt Note"}
        description={`Material received against an approved purchase order · ${unit}`}
        back={{ href: ROUTES.GOODS_RECEIPTS, label: "Goods Receipt Notes" }}
        actions={
          <span className="text-sm font-semibold tabular-nums">
            {detail?.no ?? <span className="text-muted-foreground font-normal">Number assigned on save</span>}
          </span>
        }
      />
      {error ? <Notice tone="destructive">{error}</Notice> : null}
      {!saved && !context.orders.some((o) => o.lines.length) ? (
        <Notice tone="warning">
          No approved purchase order has material left to receive. Approve a purchase order first.
        </Notice>
      ) : null}

      <Card className="space-y-4 p-4 sm:p-5">
        <h2 className="text-sm font-semibold">Goods Receipt &amp; Purchase Order Details</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="Vendor" required>
            {saved ? (
              <Input value={detail.supplierName} readOnly disabled />
            ) : (
              <SearchSelect
                value={poId}
                onChange={changeVendor}
                ariaLabel="Vendor"
                placeholder="Select vendor"
                options={vendorOptions}
              />
            )}
          </Field>
          <Field label="PO No." required>
            <Input value={detail?.poNo ?? order?.no ?? ""} placeholder="Filled from the vendor" readOnly disabled />
          </Field>
          <ReadValue label="PO Date" value={order ? poDate(order.date) : "—"} />
          <Field label="GRN No.">
            <Input value={detail?.no ?? "Generated on save"} readOnly disabled />
          </Field>
          <Field label="GRN Date" required>
            <DateInput value={date} aria-label="GRN date" onChange={(iso) => change(setDate, iso)} />
          </Field>
          <Field label="No. of Boxes (if applicable)">
            <Input
              inputMode="numeric"
              maxLength={9}
              value={boxCount}
              onChange={(e) => change(setBoxCount, cleanNumber(e.target.value, 0))}
            />
          </Field>
          <Field label="DC / Invoice No.">
            <Input value={documentNo} maxLength={150} onChange={(e) => change(setDocumentNo, e.target.value)} />
          </Field>
          <Field label="DC / Invoice Date">
            <DateInput value={documentDate} aria-label="DC / Invoice date" onChange={(iso) => change(setDocumentDate, iso)} />
          </Field>
          <span className="hidden lg:block" />
          <Field label="Gate Entry No.">
            <Input value={gateNo} maxLength={80} onChange={(e) => change(setGateNo, e.target.value)} />
          </Field>
          <Field label="Gate Entry Date">
            <DateInput value={gateDate} aria-label="Gate entry date" onChange={(iso) => change(setGateDate, iso)} />
          </Field>
        </div>
      </Card>

      <Card className="space-y-3 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">Item Details</h2>
          {!saved ? (
            <Button
              variant="outline"
              size="sm"
              onClick={addRow}
              disabled={!canAddRow || Boolean(firstRowProblem)}
            >
              <PlusIcon className="size-4" aria-hidden="true" />
              Add Item
            </Button>
          ) : null}
        </div>
        {!saved && rows.length && firstRowProblem ? (
          <p className="text-muted-foreground text-xs">
            Complete the item above to add another. {firstRowProblem}
          </p>
        ) : null}
        <MiniTable
          head={[
            { label: "Item *" },
            { label: "Delivery Date *" },
            { label: "PO Qty", align: "right" },
            { label: "Pending", align: "right" },
            { label: "UOM" },
            { label: "Received Qty *" },
            { label: "Short / Excess" },
            { label: "Batch Details" },
          ]}
        >
          {rows.length === 0 ? (
            <tr>
              <td colSpan={8} className="text-muted-foreground">
                {order
                  ? "No items added. Click + Add Item to choose an item and its delivery date."
                  : "Choose a vendor and a purchase order first."}
              </td>
            </tr>
          ) : (
            rows.map((r, i) => {
              const l = lineOf(r);
              const diff = shortExcess(l?.pending ?? 0, l && r.received ? Number(r.received) : null);
              const decimals = l ? (WHOLE_UOMS.has(l.uom.toUpperCase()) ? 0 : l.decimals) : 3;
              return (
                <tr key={r.key} className="align-top">
                  <td className="min-w-64">
                    {saved ? (
                      <>
                        <b className="font-semibold">{l?.name ?? detail.lines[i]?.name}</b>
                        <span className="text-muted-foreground block text-xs">{r.item}</span>
                      </>
                    ) : (
                      <SearchSelect
                        value={r.item}
                        onChange={(item) => pickItem(r.key, item)}
                        ariaLabel={`Item ${i + 1}`}
                        options={itemChoices(r.key).map((x) => ({
                          value: x.item,
                          label: `${x.name} (${x.item})`,
                        }))}
                      />
                    )}
                  </td>
                  <td className="min-w-40">
                    {saved ? (
                      poDate(l?.delivery ?? detail.lines[i]?.delivery ?? "")
                    ) : (
                      <SelectBox
                        aria-label={`Delivery date ${i + 1}`}
                        disabled={!r.item}
                        value={r.poLine === null ? "" : String(r.poLine)}
                        onChange={(e) =>
                          setRow(r.key, { poLine: e.target.value === "" ? null : Number(e.target.value), received: "" })
                        }
                      >
                        <option value="">Select delivery date</option>
                        {schedulesFor(r.key, r.item).map((s) => (
                          <option key={s.poLine} value={s.poLine}>
                            {poDate(s.delivery)}
                          </option>
                        ))}
                      </SelectBox>
                    )}
                  </td>
                  <td className="text-right tabular-nums">{l ? grnQty(l.ordered) : "—"}</td>
                  <td className="text-right tabular-nums">{l ? grnQty(l.pending) : "—"}</td>
                  <td>{l?.uom ?? "—"}</td>
                  <td>
                    <Input
                      className="h-8 w-24 px-2 text-right text-xs tabular-nums"
                      inputMode={decimals === 0 ? "numeric" : "decimal"}
                      maxLength={12}
                      placeholder="0"
                      aria-label={`Received quantity ${i + 1}`}
                      disabled={!l}
                      value={r.received}
                      onChange={(e) => setRow(r.key, { received: cleanNumber(e.target.value, decimals) })}
                    />
                    {r.received && l && Number(r.received) > l.pending ? (
                      <p role="alert" className="text-destructive mt-1 text-right text-xs font-medium">
                        Exceeds the pending {grnQty(l.pending)} {l.uom}.
                      </p>
                    ) : null}
                  </td>
                  <td
                    className={
                      diff.kind === "short"
                        ? "text-destructive font-medium"
                        : diff.kind === "excess"
                          ? "text-warning font-medium"
                          : undefined
                    }
                  >
                    {diff.text}
                  </td>
                  <td>
                    <div className="flex items-start gap-2">
                      <Input
                        className="h-8 w-28 px-2 text-xs"
                        aria-label={`Batch No. ${i + 1}`}
                        placeholder="Batch No."
                        maxLength={80}
                        disabled={!l}
                        value={r.batch}
                        onChange={(e) => setRow(r.key, { batch: e.target.value })}
                      />
                      <div className="w-36 shrink-0">
                        <DateInput
                          className="h-8 px-2 text-xs"
                          placeholder="Mfg. DD-MM-YYYY"
                          value={r.mfg}
                          disabled={!l}
                          aria-label={`Mfg. date ${i + 1}`}
                          onChange={(iso) => setRow(r.key, { mfg: iso })}
                        />
                      </div>
                      <div className="w-36 shrink-0">
                        <DateInput
                          className="h-8 px-2 text-xs"
                          placeholder="Exp. DD-MM-YYYY"
                          value={r.expiry}
                          disabled={!l}
                          aria-label={`Expiry date ${i + 1}`}
                          onChange={(iso) => setRow(r.key, { expiry: iso })}
                        />
                      </div>
                    </div>
                  </td>
                  {!saved ? (
                    <td>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="text-destructive hover:bg-destructive/10 hover:text-destructive size-8"
                        aria-label={`Remove item ${i + 1}`}
                        title="Remove"
                        onClick={() => change(setRows, rows.filter((x) => x.key !== r.key))}
                      >
                        <Trash2Icon className="size-4" />
                      </Button>
                    </td>
                  ) : null}
                </tr>
              );
            })
          )}
        </MiniTable>
        <p className="text-muted-foreground text-xs">
          {saved
            ? "The items and delivery dates of a saved receipt are fixed. Quantities, batch details and charges can be corrected."
            : "Choose the item and its delivery date, then enter the quantity actually received. Each delivery date can be received on a receipt once."}
        </p>
      </Card>

      <Card className="space-y-4 p-4 sm:p-5">
        <h2 className="text-sm font-semibold">COI / COA Certificate</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="COA / COI Enclosed">
            <SelectBox aria-label="COA / COI Enclosed" value={coaEnclosed} onChange={(e) => change(setCoaEnclosed, e.target.value)}>
              <option value="">Select</option>
              {COA_OPTIONS.map((o) => (
                <option key={o}>{o}</option>
              ))}
            </SelectBox>
          </Field>
          <Field label="Test Certificate">
            <SelectBox aria-label="Test Certificate" value={certificate} onChange={(e) => change(setCertificate, e.target.value)}>
              <option value="">Select</option>
              {CERTIFICATE_OPTIONS.map((o) => (
                <option key={o}>{o}</option>
              ))}
            </SelectBox>
          </Field>
        </div>
      </Card>

      <Card className="space-y-4 p-4 sm:p-5">
        <h2 className="text-sm font-semibold">Freight &amp; Delivery Details</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="Transporter">
            <Input
              list="grn-transporters"
              value={transporter}
              maxLength={120}
              onChange={(e) => change(setTransporter, e.target.value)}
            />
            <datalist id="grn-transporters">
              {context.transporters.map((t) => (
                <option key={t} value={t} />
              ))}
            </datalist>
          </Field>
          <Field label="Freight">
            <SelectBox aria-label="Freight" value={freight} onChange={(e) => changeFreight(e.target.value)}>
              <option value="">Select</option>
              {FREIGHT_OPTIONS.map((o) => (
                <option key={o} value={o}>
                  {o === "To pay" ? "To Pay" : o}
                </option>
              ))}
            </SelectBox>
          </Field>
          <Field label="Paid Freight Treatment">
            <SelectBox
              aria-label="Paid Freight Treatment"
              value={freightBilled}
              disabled={freight !== "Paid"}
              onChange={(e) => changeBilled(e.target.value)}
            >
              <option value="">Select</option>
              {FREIGHT_BILLING_OPTIONS.map((o) => (
                <option key={o}>{o}</option>
              ))}
            </SelectBox>
          </Field>
          <Field label="Freight Amount (INR)">
            {amountInput(freightAmount, setFreightAmount, "Freight amount", !freight || absorbed)}
          </Field>
          <Field label="Delivery Type">
            <SelectBox aria-label="Delivery Type" value={delivery} onChange={(e) => changeDelivery(e.target.value)}>
              <option value="">Select</option>
              {DELIVERY_OPTIONS.map((o) => (
                <option key={o}>{o}</option>
              ))}
            </SelectBox>
          </Field>
          <Field label="Collection Charge (INR)">
            {amountInput(collection, setCollection, "Collection charge", delivery !== "Godown")}
          </Field>
          <Field label="Handling Charge (INR)">
            {amountInput(handling, setHandling, "Handling charge")}
          </Field>
          <Field label="LR No.">
            <Input value={lrNo} maxLength={80} onChange={(e) => change(setLrNo, e.target.value)} />
          </Field>
          <Field label="LR Date">
            <DateInput value={lrDate} aria-label="LR date" onChange={(iso) => change(setLrDate, iso)} />
          </Field>
          <Field label="LR Details" className="sm:col-span-2 lg:col-span-3">
            <Textarea
              className="min-h-14"
              value={lrDetails}
              maxLength={400}
              onChange={(e) => change(setLrDetails, e.target.value)}
            />
          </Field>
        </div>
        <p className="text-muted-foreground text-xs">
          {freight === "Paid"
            ? "Supplier-paid freight is added to the landed cost only if the supplier's invoice charges it to you."
            : freight === "To pay"
              ? "Buyer-paid freight is added to the landed cost."
              : "Select the freight payment type, if there is freight."}{" "}
          Collection applies to Godown pickup; handling applies at the receiving location.
        </p>
      </Card>

      <Card className="space-y-3 p-4 sm:p-5">
        <h2 className="text-sm font-semibold">Material Landed Cost Breakdown (INR)</h2>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Purchase Type" required>
            <SelectBox aria-label="Purchase Type" value={purchaseType} onChange={(e) => change(setPurchaseType, e.target.value)}>
              <option value="">Select</option>
              {PURCHASE_TYPES.map((o) => (
                <option key={o}>{o}</option>
              ))}
            </SelectBox>
          </Field>
        </div>
        <p className="text-muted-foreground text-xs">
          {imported
            ? "Duty and Cess are mandatory for imported material; enter 0 if not applicable."
            : purchaseType === "Domestic"
              ? "Duty and Cess are optional for domestic material."
              : "Select the purchase type to know whether Duty and Cess are mandatory."}{" "}
          GST is recorded separately and is not part of the landed cost.
        </p>
        <MiniTable
          head={[
            { label: "Item / Schedule" },
            { label: "PO Unit Rate", align: "right" },
            { label: "Base Cost", align: "right" },
            { label: imported ? "Duty *" : "Duty" },
            { label: imported ? "Cess *" : "Cess" },
            { label: "GST" },
            { label: "Freight", align: "right" },
            { label: "Collection", align: "right" },
            { label: "Handling", align: "right" },
            { label: "Total (Excl. GST)", align: "right" },
            { label: "Unit Cost", align: "right" },
          ]}
        >
          {rows.some((r) => lineOf(r)) ? (
            rows.map((r, i) => {
              const l = lineOf(r);
              if (!l) return null;
              const c = cost.lines[i]!;
              return (
                <tr key={r.key}>
                  <td className="min-w-48">
                    <b className="font-semibold">{l.name}</b>
                    <span className="text-muted-foreground block text-xs">
                      {l.item} · {poDate(l.delivery)}
                    </span>
                  </td>
                  <td className="text-right tabular-nums">{grnMoney(l.rate)}</td>
                  <td className="text-right tabular-nums">{grnMoney(c.base)}</td>
                  {(["duty", "cess", "gst"] as const).map((k) => (
                    <td key={k}>
                      <Input
                        className="h-8 w-20 px-2 text-right text-xs tabular-nums"
                        inputMode="decimal"
                        maxLength={14}
                        placeholder="0.00"
                        aria-label={`${k === "gst" ? "GST" : k === "duty" ? "Duty" : "Cess"} ${i + 1}`}
                        value={r[k]}
                        onChange={(e) => setRow(r.key, { [k]: cleanNumber(e.target.value, 2) })}
                      />
                    </td>
                  ))}
                  <td className="text-right tabular-nums">{grnMoney(c.freight)}</td>
                  <td className="text-right tabular-nums">{grnMoney(c.collection)}</td>
                  <td className="text-right tabular-nums">{grnMoney(c.handling)}</td>
                  <td className="text-right font-semibold tabular-nums">{grnMoney(c.total)}</td>
                  <td className="text-right tabular-nums">{grnMoney(c.unit)}</td>
                </tr>
              );
            })
          ) : (
            <tr>
              <td colSpan={11} className="text-muted-foreground">
                Choose an item and enter the received quantity to calculate the cost.
              </td>
            </tr>
          )}
        </MiniTable>
        <p className="text-muted-foreground text-right text-xs">
          Total GST (not in landed cost): <b className="tabular-nums">{grnMoney(cost.totals.gst)}</b>
        </p>
        <div className="grid gap-3 sm:grid-cols-3">
          <ReadValue label="Material base cost" value={grnMoney(cost.totals.base)} />
          <ReadValue
            label="Duty, Cess & transport charges"
            value={grnMoney(
              cost.totals.duty + cost.totals.cess + cost.totals.freight + cost.totals.collection + cost.totals.handling,
            )}
          />
          <ReadValue label="Total GRN landed cost (excl. GST)" value={grnMoney(cost.totals.total)} strong />
        </div>
        <p className="text-muted-foreground text-xs">
          Freight, collection and handling are shared over the received items by their base value.
        </p>
      </Card>

      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="outline" onClick={cancel} disabled={pending}>
          Cancel
        </Button>
        <Button variant="outline" onClick={showPreview} disabled={pending}>
          Print Preview
        </Button>
        {problem ? (
          <p role="status" className="text-destructive mr-auto self-center text-xs">
            {problem}
          </p>
        ) : null}
        <Button onClick={save} disabled={pending || Boolean(problem)}>
          {pending ? "Saving…" : saved ? "Save Changes" : "Save GRN"}
        </Button>
      </div>

      {preview && typed ? (
        <Modal
          open
          onOpenChange={setPreview}
          size="xl"
          title="Goods Receipt Note Preview"
          footer={
            <Button variant="outline" onClick={() => setPreview(false)}>
              Back to Edit
            </Button>
          }
        >
          <div className="overflow-x-auto">
            <GoodsReceiptDocument grn={typed} />
          </div>
          <p className="text-muted-foreground mt-2 text-xs">Freight treatment: {freightNote(typed)}</p>
        </Modal>
      ) : null}
    </div>
  );
}
