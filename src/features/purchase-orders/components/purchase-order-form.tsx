"use client";

import { CheckIcon, PencilIcon, PlusIcon, Trash2Icon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import {
  Field,
  MiniTable,
  Modal,
  Notice,
  PageTitle,
  SelectBox,
  StatusPill,
} from "@/components/mfg/kit";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DateInput } from "@/components/ui/date-input";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ROUTES } from "@/constants/routes";
import { SearchSelect } from "@/features/masters/components/search-select";
import { masterHref } from "@/features/masters/definitions";
import { cn } from "@/lib/utils";

import { savePurchaseOrderAction } from "../actions";
import {
  DEFAULT_SPECIFICATION,
  PAYMENT_TITLES,
  PO_NOTE,
  SHIP_CATEGORIES,
  addDays,
  addressText,
  cleanNumber,
  lineAmount,
  money,
  orderTotal,
  priceOn,
  standardTerms,
  type PoContext,
  type PoDetail,
  type PoDocumentData,
  type ShipCategory,
} from "../definitions";
import { PurchaseOrderDocument } from "./purchase-order-document";

interface FormLine {
  /** Stable row key, so typed values stay with their row when another is removed. */
  key: number;
  item: string;
  qty: string;
  rate: string;
  delivery: string;
}

interface PurchaseOrderFormProps {
  context: PoContext;
  /** The order being changed; null for a new one. */
  detail: PoDetail | null;
  today: string;
}

export function PurchaseOrderForm({ context, detail, today }: PurchaseOrderFormProps) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [date, setDate] = useState(detail?.date ?? today);
  const [requisition, setRequisition] = useState(detail?.requisition ?? "");
  const [supplierId, setSupplierId] = useState(detail?.supplierId ?? "");
  const [billTo, setBillTo] = useState(detail?.billTo.key ?? context.defaultParty);
  const savedCategory = detail?.shipCategory;
  const categoryAllowed =
    savedCategory != null && (SHIP_CATEGORIES as readonly string[]).includes(savedCategory);
  const [category, setCategory] = useState<ShipCategory>(
    categoryAllowed ? savedCategory : "Company",
  );
  const [shipTo, setShipTo] = useState(
    categoryAllowed ? (detail?.shipTo.key ?? context.defaultParty) : context.defaultParty,
  );
  const [lines, setLines] = useState<FormLine[]>(
    () =>
      detail?.lines.map((l, key) => ({
        key,
        item: l.item,
        qty: String(l.qty),
        rate: String(l.rate),
        delivery: l.delivery,
      })) ?? [],
  );
  const [terms, setTerms] = useState(() => detail?.terms ?? standardTerms());
  const [specification, setSpecification] = useState(
    detail?.specification ?? DEFAULT_SPECIFICATION,
  );
  const [despatchMode, setDespatchMode] = useState(detail?.despatchMode ?? "");
  const deliveryNote = detail?.deliveryNote ?? "";
  const [editingTerms, setEditingTerms] = useState(false);
  // Terms typed on this order are kept when another supplier is chosen.
  const [termsEdited, setTermsEdited] = useState(Boolean(detail));
  const [preview, setPreview] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const supplier = context.suppliers.find((s) => s.id === supplierId);
  const billToParty = context.billTo.find((p) => p.key === billTo);
  const shipToParty = context.shipTo[category].find((p) => p.key === shipTo);
  const mapped = (id: string) => supplier?.items.find((i) => i.item === id);
  const total = orderTotal(lines.map((l) => ({ qty: Number(l.qty), rate: Number(l.rate) })));
  /** Quantity of an item over all its lines (split deliveries count together against the MOQ). */
  const itemQty = (id: string) =>
    lines.filter((l) => l.item === id).reduce((sum, l) => sum + (Number(l.qty) || 0), 0);

  /** Products of this supplier that are not on the order yet: each product is listed once. */
  const chosen = new Set(lines.map((l) => l.item).filter(Boolean));
  const notYetAdded = (supplier?.items ?? []).filter((i) => !chosen.has(i.item));

  /** What is wrong with a product row, or null. Quantity messages show once a quantity is typed. */
  function lineProblem(l: FormLine): string | null {
    const item = mapped(l.item);
    if (!item) return "Choose a product.";
    const qty = Number(l.qty);
    if (!(qty > 0)) return "Enter a quantity greater than zero.";
    if (item.moq > 0 && itemQty(l.item) < item.moq)
      return `Quantity is below the Minimum Order Quantity (MOQ) of ${item.moq} ${item.uom}.`;
    if (!(Number(l.rate) > 0)) return "Enter the unit price.";
    if (!l.delivery || l.delivery < date) return "Enter an expected delivery date on or after the PO date.";
    return null;
  }
  const firstProblem = (() => {
    for (const [i, l] of lines.entries()) {
      const problem = lineProblem(l);
      if (problem) return `Product ${i + 1}: ${problem}`;
    }
    return null;
  })();

  function change<T>(setter: (value: T) => void, value: T) {
    setter(value);
    setDirty(true);
  }

  function changeSupplier(id: string) {
    const next = context.suppliers.find((s) => s.id === id);
    const kept = lines.filter((l) => !l.item || next?.items.some((i) => i.item === l.item));
    if (
      kept.length < lines.length &&
      !window.confirm("Products this supplier does not supply will be removed. Continue?")
    )
      return;
    setSupplierId(id);
    // The new supplier has its own prices.
    setLines(
      kept.map((l) => {
        const item = next?.items.find((i) => i.item === l.item);
        return item ? { ...l, rate: priceOn(item, date) } : l;
      }),
    );
    if (next)
      setTerms((current) =>
        // The supplier's own Terms and Conditions, unless this order's terms were edited.
        termsEdited
          ? current.map((t) => (PAYMENT_TITLES.includes(t.title) ? next.paymentTerm : t))
          : next.terms,
      );
    setDirty(true);
  }

  const setLine = (key: number, next: Partial<FormLine>) =>
    change(
      setLines,
      lines.map((l) => (l.key === key ? { ...l, ...next } : l)),
    );

  function pickItem(key: number, id: string) {
    const item = mapped(id);
    const typed = lines.find((l) => l.key === key)?.qty ?? "";
    setLine(key, {
      item: id,
      // A quantity typed before the item was picked must still suit its UOM.
      qty: cleanNumber(typed, item?.decimals ?? 3),
      rate: item ? priceOn(item, date) : "",
      delivery: item && date ? addDays(date, item.lead) : date,
    });
  }

  const addLine = () =>
    !firstProblem &&
    notYetAdded.length > 0 &&
    change(setLines, [
      ...lines,
      {
        key: Math.max(-1, ...lines.map((l) => l.key)) + 1,
        item: "",
        qty: "",
        rate: "",
        delivery: date,
      },
    ]);

  /** The order as typed, for the preview. Null until the three parties are chosen. */
  const typed: PoDocumentData | null =
    supplier && billToParty && shipToParty
      ? {
          no: detail?.no ?? null,
          date,
          status: detail?.status ?? "Draft",
          issuer: context.issuer,
          supplier: supplier.party,
          billTo: billToParty,
          shipTo: shipToParty,
          lines: lines.map((l) => ({
            item: l.item,
            name: mapped(l.item)?.name ?? "",
            sap: mapped(l.item)?.sap ?? "",
            specs: mapped(l.item)?.specs ?? [],
            uom: mapped(l.item)?.uom ?? "",
            qty: Number(l.qty) || 0,
            rate: Number(l.rate) || 0,
            delivery: l.delivery,
          })),
          total,
          terms,
          specification,
          despatchMode,
          deliveryNote,
          contact: detail?.contact ?? context.author,
        }
      : null;

  function showPreview() {
    if (!typed) return setError("Choose the supplier, Bill To and Ship To to preview the order.");
    setError(null);
    setPreview(true);
  }

  function save(submit: boolean) {
    setError(null);
    if (firstProblem) {
      setError(firstProblem);
      toast.error(firstProblem);
      return;
    }
    if (submit && !window.confirm("Send this purchase order for approval?")) return;
    startTransition(async () => {
      const result = await savePurchaseOrderAction({
        publicId: detail?.publicId ?? null,
        version: detail?.version ?? null,
        date,
        requisition,
        supplier: supplierId,
        billTo,
        shipCategory: category,
        shipTo,
        lines: lines.map((l) => ({
          item: l.item,
          qty: Number(l.qty) || 0,
          rate: Number(l.rate) || 0,
          delivery: l.delivery,
        })),
        terms,
        specification,
        despatchMode,
        deliveryNote,
        submit,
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
      toast.success(submit ? `Submitted ${result.data.no}` : `Draft saved as ${result.data.no}`);
      setDirty(false);
      router.push(`${ROUTES.PURCHASE_ORDER}?id=${result.data.publicId}`);
      router.refresh();
    });
  }

  function cancel() {
    if (dirty && !window.confirm("Discard unsaved changes?")) return;
    router.push(detail ? `${ROUTES.PURCHASE_ORDER}?id=${detail.publicId}` : ROUTES.PURCHASE_ORDERS);
  }

  return (
    <div className="space-y-5">
      <PageTitle
        title={detail ? "Edit Purchase Order" : "Create Purchase Order"}
        description="Products and prices come from the supplier's Supplier–Item Mapping."
        back={{ href: ROUTES.PURCHASE_ORDERS, label: "Purchase Orders" }}
        actions={
          <span className="flex items-center gap-2">
            {detail ? (
              <span className="text-sm font-semibold tabular-nums">{detail.no}</span>
            ) : (
              <span className="text-muted-foreground text-sm">Number assigned on save</span>
            )}
            <StatusPill status={detail?.status ?? "Draft"} />
          </span>
        }
      />
      {detail?.status === "Approved" ? (
        <Notice tone="warning">
          This order is approved. Saving your changes takes it back to Draft (or to Pending Approval
          if you submit it), and it must be approved again before it is issued.
        </Notice>
      ) : null}
      {error ? <Notice tone="destructive">{error}</Notice> : null}

      <Card className="space-y-4 p-4 sm:p-5">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="Purchase Order No">
            <Input value={detail?.no ?? "Generated on save"} readOnly disabled />
          </Field>
          <Field label="Purchase Requisition Ref.">
            <Input
              value={requisition}
              maxLength={60}
              onChange={(e) => change(setRequisition, e.target.value)}
            />
          </Field>
          <Field label="PO Date" required>
            <DateInput value={date} aria-label="PO date" onChange={(iso) => change(setDate, iso)} />
          </Field>
        </div>

        <div className="border-border grid items-start gap-4 border-t pt-4 lg:grid-cols-3">
          <Field label="Supplier Name" required hint={addressText(supplier?.party)}>
            <SearchSelect
              value={supplierId}
              onChange={changeSupplier}
              ariaLabel="Supplier"
              options={context.suppliers.map((s) => ({ value: s.id, label: s.party.name }))}
            />
          </Field>
          <Field label="Bill To" required hint={addressText(billToParty)}>
            <SearchSelect
              value={billTo}
              onChange={(v) => change(setBillTo, v)}
              ariaLabel="Bill To"
              options={context.billTo.map((p) => ({ value: p.key, label: p.name }))}
            />
          </Field>
          <div className="space-y-3">
            <Field label="Ship To Category" required>
              <SelectBox
                value={category}
                onChange={(e) => {
                  change(setCategory, e.target.value as ShipCategory);
                  setShipTo("");
                }}
              >
                {SHIP_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </SelectBox>
            </Field>
            <Field label="Ship To" required hint={addressText(shipToParty)}>
              <SearchSelect
                value={shipTo}
                onChange={(v) => change(setShipTo, v)}
                ariaLabel="Ship To"
                options={context.shipTo[category].map((p) => ({ value: p.key, label: p.name }))}
              />
            </Field>
          </div>
        </div>
      </Card>

      <Card className="space-y-3 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">Product Information</h2>
          <Button
            variant="outline"
            size="sm"
            onClick={addLine}
            disabled={!notYetAdded.length || Boolean(firstProblem)}
          >
            <PlusIcon className="size-4" aria-hidden="true" />
            Add Product
          </Button>
        </div>
        {supplier?.items.length && !notYetAdded.length ? (
          <p className="text-muted-foreground text-xs">
            Every product of this supplier is already on the order.
          </p>
        ) : firstProblem ? (
          <p className="text-muted-foreground text-xs">
            Complete the product above to add another. {firstProblem}
          </p>
        ) : null}
        {supplier && !supplier.items.length ? (
          <Notice tone="warning">
            No items are mapped to {supplier.party.name}.{" "}
            <Link className="underline" href={masterHref("supplier-maps")}>
              Add them in Supplier–Item Mapping
            </Link>{" "}
            to order from this supplier.
          </Notice>
        ) : null}
        <MiniTable
          head={[
            { label: "S.No." },
            { label: "Item Name *" },
            { label: "UOM" },
            { label: "Quantity *" },
            { label: "Expected Delivery Date *" },
            { label: "Unit Price (₹) *" },
            { label: "Amount", align: "right" },
            { label: "" },
          ]}
          footer={
            <tr>
              <td colSpan={6} className="text-right">
                Total Amount
              </td>
              <td className="text-right tabular-nums">{money(total)}</td>
              <td />
            </tr>
          }
        >
          {lines.length === 0 ? (
            <tr>
              <td colSpan={8} className="text-muted-foreground">
                {supplier ? "No products added yet." : "Choose a supplier to add products."}
              </td>
            </tr>
          ) : (
            lines.map((l, i) => (
              <tr key={l.key}>
                <td className="tabular-nums">{i + 1}</td>
                <td className="min-w-72">
                  <SearchSelect
                    value={l.item}
                    onChange={(id) => pickItem(l.key, id)}
                    ariaLabel={`Item ${i + 1}`}
                    // A product already on another row is not offered again.
                    options={(supplier?.items ?? [])
                      .filter((x) => x.item === l.item || !chosen.has(x.item))
                      .map((x) => ({ value: x.item, label: x.name }))}
                  />
                </td>
                <td>{mapped(l.item)?.uom ?? "—"}</td>
                <td>
                  <Input
                    className="min-w-28 text-right tabular-nums"
                    // A text box, because a number box still lets "e", "+" and "-" be typed.
                    inputMode={mapped(l.item)?.decimals === 0 ? "numeric" : "decimal"}
                    maxLength={12}
                    placeholder="0"
                    aria-label={`Quantity ${i + 1}`}
                    value={l.qty}
                    onChange={(e) =>
                      setLine(l.key, {
                        qty: cleanNumber(e.target.value, mapped(l.item)?.decimals ?? 3),
                      })
                    }
                  />
                  {(mapped(l.item)?.moq ?? 0) > 0 && !l.qty ? (
                    <p className="text-muted-foreground mt-1 text-right text-xs">
                      MOQ {mapped(l.item)!.moq} {mapped(l.item)!.uom}
                    </p>
                  ) : null}
                  {/* Checked once a quantity has been typed. */}
                  {l.qty && lineProblem(l)?.startsWith("Quantity") ? (
                    <p role="alert" className="text-destructive mt-1 text-right text-xs font-medium">
                      {lineProblem(l)}
                    </p>
                  ) : null}
                  {l.qty && lineProblem(l)?.startsWith("Enter a quantity") ? (
                    <p role="alert" className="text-destructive mt-1 text-right text-xs font-medium">
                      Quantity must be greater than zero.
                    </p>
                  ) : null}
                </td>
                <td className="min-w-40">
                  <DateInput
                    value={l.delivery}
                    aria-label={`Expected delivery date ${i + 1}`}
                    onChange={(iso) => setLine(l.key, { delivery: iso })}
                  />
                </td>
                <td>
                  <Input
                    className="min-w-28 text-right tabular-nums"
                    inputMode="decimal"
                    maxLength={14}
                    placeholder="0.00"
                    aria-label={`Unit price ${i + 1}`}
                    value={l.rate}
                    onChange={(e) => setLine(l.key, { rate: cleanNumber(e.target.value, 4) })}
                  />
                </td>
                <td className="text-right tabular-nums">
                  {money(lineAmount(Number(l.qty), Number(l.rate)))}
                </td>
                <td>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="text-destructive hover:bg-destructive/10 hover:text-destructive size-8"
                    aria-label={`Remove line ${i + 1}`}
                    title="Remove"
                    onClick={() =>
                      change(
                        setLines,
                        lines.filter((x) => x.key !== l.key),
                      )
                    }
                  >
                    <Trash2Icon className="size-4" />
                  </Button>
                </td>
              </tr>
            ))
          )}
        </MiniTable>
        <p className="text-muted-foreground text-xs">
          Each product can be added once. Quantity, price and delivery date must be valid before the
          order can be saved or submitted.
        </p>
      </Card>

      <Card className="space-y-3 p-4 sm:p-5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">Terms and Conditions</h2>
          <Button
            variant="ghost"
            size="icon"
            // Tinted when it can be clicked to edit; solid green with a tick while editing.
            className={cn(
              "size-8 rounded-md border shadow-xs",
              editingTerms
                ? "border-success bg-success text-success-foreground hover:bg-success/90 hover:text-success-foreground ring-success/25 ring-2"
                : "border-primary/40 bg-primary/10 text-primary hover:bg-primary/20 hover:text-primary",
            )}
            aria-label={editingTerms ? "Finish editing terms" : "Edit terms"}
            title={editingTerms ? "Done" : "Edit"}
            onClick={() => setEditingTerms((v) => !v)}
          >
            {editingTerms ? (
              <CheckIcon className="size-4" strokeWidth={3} />
            ) : (
              <PencilIcon className="size-4" />
            )}
          </Button>
        </div>
        <dl className="grid gap-x-4 gap-y-2 text-sm sm:grid-cols-[160px_1fr]">
          {terms.map((t, i) => (
            <div key={t.title} className="contents">
              <dt className="font-semibold">
                {i + 1}. {t.title}
              </dt>
              <dd className="whitespace-pre-wrap">
                {editingTerms ? (
                  <Textarea
                    aria-label={t.title}
                    className="min-h-14"
                    value={t.text}
                    onChange={(e) => {
                      setTermsEdited(true);
                      change(
                        setTerms,
                        terms.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)),
                      );
                    }}
                  />
                ) : (
                  t.text || "—"
                )}
              </dd>
            </div>
          ))}
        </dl>
      </Card>

      <Card className="space-y-3 p-4 sm:p-5">
        <h2 className="text-sm font-semibold">Comments</h2>
        <Field label="Mode of Despatch" className="max-w-md">
          <Input
            value={despatchMode}
            maxLength={100}
            placeholder="e.g. Thru courier service"
            onChange={(e) => change(setDespatchMode, e.target.value)}
          />
        </Field>
      </Card>

      <Card className="space-y-4 p-4 sm:p-5">
        <Field label="Specifications">
          <Textarea
            value={specification}
            onChange={(e) => change(setSpecification, e.target.value)}
          />
        </Field>
        <Notice tone="warning">
          <span className="font-semibold whitespace-pre-wrap">{PO_NOTE}</span>
        </Notice>
      </Card>

      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="outline" onClick={cancel} disabled={pending}>
          Cancel
        </Button>
        <Button variant="outline" onClick={showPreview} disabled={pending}>
          Preview
        </Button>
        {firstProblem ? (
          <p role="status" className="text-destructive mr-auto self-center text-xs">
            {firstProblem}
          </p>
        ) : null}
        <Button
          variant="outline"
          onClick={() => save(false)}
          disabled={pending || Boolean(firstProblem)}
        >
          Save Draft
        </Button>
        <Button onClick={() => save(true)} disabled={pending || Boolean(firstProblem)}>
          {pending ? "Saving…" : "Submit for Approval"}
        </Button>
      </div>

      {preview && typed ? (
        <Modal
          open
          onOpenChange={setPreview}
          size="xl"
          title="Purchase Order Preview"
          footer={
            <Button variant="outline" onClick={() => setPreview(false)}>
              Back to Edit
            </Button>
          }
        >
          <PurchaseOrderDocument order={typed} />
        </Modal>
      ) : null}
    </div>
  );
}
