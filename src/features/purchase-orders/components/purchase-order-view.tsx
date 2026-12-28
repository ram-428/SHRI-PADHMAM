"use client";

import { PackageCheckIcon, PencilIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { Field, MiniTable, Modal, Notice, PageTitle, StatusPill, Tabs } from "@/components/mfg/kit";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ROUTES } from "@/constants/routes";

import { movePurchaseOrderAction } from "../actions";
import {
  PO_ACTIONS,
  PO_NOTE,
  addressText,
  allowedActions,
  isEditable,
  lineAmount,
  money,
  needsReason,
  poDate,
  poDateTime,
  type PoAction,
  type PoDetail,
  type PoRights,
} from "../definitions";

const TABS = ["Overview", "Activity"] as const;

/** The order laid out like its edit form, with every field read-only. */
export function PurchaseOrderView({
  order,
  rights,
  canReceive = false,
}: {
  order: PoDetail;
  rights: PoRights;
  /** The user may record a goods receipt against this order. */
  canReceive?: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [tab, setTab] = useState<(typeof TABS)[number]>("Overview");
  const [acting, setActing] = useState<PoAction | null>(null);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);

  function start(action: PoAction) {
    setReason("");
    setError(null);
    setActing(action);
  }

  function confirm() {
    if (!acting) return;
    if (needsReason(acting) && !reason.trim()) return setError("Enter a reason.");
    startTransition(async () => {
      const result = await movePurchaseOrderAction({
        publicId: order.publicId,
        version: order.version,
        action: acting,
        reason,
      });
      if (!result.success) {
        setError(
          result.errors.find((e) => e.field === "root")?.message ??
            result.errors[0]?.message ??
            result.message,
        );
        return;
      }
      toast.success(`${result.data.no}: ${result.data.status}`);
      setActing(null);
      router.refresh();
    });
  }

  return (
    <div className="space-y-5">
      <PageTitle
        title={order.no}
        description={`${order.supplier.name} · ${poDate(order.date)}${order.requisition ? ` · Requisition ${order.requisition}` : ""}`}
        back={{ href: ROUTES.PURCHASE_ORDERS, label: "Purchase Orders" }}
        actions={
          <>
            <StatusPill status={order.status} />
            {rights.edit && isEditable(order.status) ? (
              <Button asChild variant="outline">
                <Link href={`${ROUTES.PURCHASE_ORDER}?id=${order.publicId}&mode=edit`}>
                  <PencilIcon className="size-4" aria-hidden="true" />
                  Edit
                </Link>
              </Button>
            ) : null}
            {canReceive && (order.status === "Approved" || order.status === "Issued") ? (
              <Button asChild>
                <Link href={`${ROUTES.GOODS_RECEIPT}?po=${order.publicId}`}>
                  <PackageCheckIcon className="size-4" aria-hidden="true" />
                  Create GRN
                </Link>
              </Button>
            ) : null}
            {allowedActions(order.status, rights).map((a) => (
              <Button
                key={a}
                variant={a === "reject" || a === "cancel" ? "destructive" : "primary"}
                onClick={() => start(a)}
              >
                {PO_ACTIONS[a].label}
              </Button>
            ))}
          </>
        }
      />

      <Tabs tabs={TABS} value={tab} onChange={setTab} />

      {tab === "Overview" ? (
        <>
          <Card className="space-y-4 p-4 sm:p-5">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <Field label="Purchase Order No">
                <Input value={order.no} readOnly disabled />
              </Field>
              <Field label="Purchase Requisition Ref.">
                <Input value={order.requisition || "—"} readOnly disabled />
              </Field>
              <Field label="PO Date">
                <Input value={poDate(order.date)} readOnly disabled />
              </Field>
            </div>

            <div className="border-border grid items-start gap-4 border-t pt-4 lg:grid-cols-3">
              <Field label="Supplier Name" hint={addressText(order.supplier)}>
                <Input value={order.supplier.name} readOnly disabled />
              </Field>
              <Field label="Bill To" hint={addressText(order.billTo)}>
                <Input value={order.billTo.name} readOnly disabled />
              </Field>
              <div className="space-y-3">
                <Field label="Ship To Category">
                  <Input value={order.shipCategory} readOnly disabled />
                </Field>
                <Field label="Ship To" hint={addressText(order.shipTo)}>
                  <Input value={order.shipTo.name} readOnly disabled />
                </Field>
              </div>
            </div>
          </Card>

          <Card className="space-y-3 p-4 sm:p-5">
            <h2 className="text-sm font-semibold">Product Information</h2>
            <MiniTable
              head={[
                { label: "S.No." },
                { label: "Item Name" },
                { label: "UOM" },
                { label: "Quantity" },
                { label: "Expected Delivery Date" },
                { label: "Unit Price (₹)" },
                { label: "Amount", align: "right" },
              ]}
              footer={
                <tr>
                  <td colSpan={6} className="text-right">
                    Total Amount
                  </td>
                  <td className="text-right tabular-nums">{money(order.total)}</td>
                </tr>
              }
            >
              {order.lines.length === 0 ? (
                <tr>
                  <td colSpan={7} className="text-muted-foreground">
                    No products on this order.
                  </td>
                </tr>
              ) : (
                order.lines.map((l, i) => (
                  <tr key={`${l.item}-${i}`}>
                    <td className="tabular-nums">{i + 1}</td>
                    <td className="min-w-72">
                      <Input value={l.name} readOnly disabled aria-label={`Item ${i + 1}`} />
                    </td>
                    <td>{l.uom || "—"}</td>
                    <td>
                      <Input
                        className="min-w-28 text-right tabular-nums"
                        value={String(l.qty)}
                        readOnly
                        disabled
                        aria-label={`Quantity ${i + 1}`}
                      />
                    </td>
                    <td className="min-w-40">
                      <Input
                        value={poDate(l.delivery)}
                        readOnly
                        disabled
                        aria-label={`Expected delivery date ${i + 1}`}
                      />
                    </td>
                    <td>
                      <Input
                        className="min-w-28 text-right tabular-nums"
                        value={String(l.rate)}
                        readOnly
                        disabled
                        aria-label={`Unit price ${i + 1}`}
                      />
                    </td>
                    <td className="text-right tabular-nums">{money(lineAmount(l.qty, l.rate))}</td>
                  </tr>
                ))
              )}
            </MiniTable>
          </Card>

          <Card className="space-y-3 p-4 sm:p-5">
            <h2 className="text-sm font-semibold">Terms and Conditions</h2>
            <dl className="grid gap-x-4 gap-y-2 text-sm sm:grid-cols-[160px_1fr]">
              {order.terms.map((t, i) => (
                <div key={t.title} className="contents">
                  <dt className="font-semibold">
                    {i + 1}. {t.title}
                  </dt>
                  <dd className="whitespace-pre-wrap">{t.text || "—"}</dd>
                </div>
              ))}
            </dl>
          </Card>

          <Card className="space-y-3 p-4 sm:p-5">
            <h2 className="text-sm font-semibold">Comments</h2>
            <Field label="Mode of Despatch" className="max-w-md">
              <Input value={order.despatchMode || "—"} readOnly disabled />
            </Field>
          </Card>

          <Card className="space-y-4 p-4 sm:p-5">
            <Field label="Specifications">
              <Textarea value={order.specification} readOnly disabled />
            </Field>
            <Notice tone="warning">
              <span className="font-semibold whitespace-pre-wrap">{PO_NOTE}</span>
            </Notice>
          </Card>
        </>
      ) : (
        <Card className="space-y-4 p-4 sm:p-5">
          <h2 className="text-sm font-semibold">Activity history</h2>
          <ol className="border-border ml-1 space-y-4 border-l-2 pl-4">
            {[...order.history].reverse().map((h, i) => (
              <li key={`${h.at}-${i}`} className="text-sm">
                <p className="font-semibold">{h.action}</p>
                <p className="text-muted-foreground text-xs">
                  {h.by} · {poDateTime(h.at)}
                </p>
                {h.reason ? <p className="whitespace-pre-wrap">{h.reason}</p> : null}
              </li>
            ))}
          </ol>
        </Card>
      )}

      {acting ? (
        <Modal
          open
          onOpenChange={(open) => {
            if (!open && !pending) setActing(null);
          }}
          size="sm"
          title={`${PO_ACTIONS[acting].label}: ${order.no}`}
          footer={
            <>
              <Button variant="outline" onClick={() => setActing(null)} disabled={pending}>
                Back
              </Button>
              <Button onClick={confirm} disabled={pending}>
                {pending ? "Saving…" : "Confirm"}
              </Button>
            </>
          }
        >
          <Field
            label={needsReason(acting) ? "Reason" : "Remarks (optional)"}
            required={needsReason(acting)}
            error={error}
          >
            <Textarea value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} />
          </Field>
        </Modal>
      ) : null}
    </div>
  );
}
