"use client";

import { PencilIcon, PrinterIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { flushSync } from "react-dom";
import { toast } from "sonner";

import { Field, Modal, PageTitle, StatusPill, Tabs } from "@/components/mfg/kit";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { ROUTES } from "@/constants/routes";
import { formatDate, formatDateTime } from "@/utils/format";

import { movePurchaseOrderAction } from "../actions";
import {
  PO_ACTIONS,
  allowedActions,
  isEditable,
  needsReason,
  pdfFileName,
  type PoAction,
  type PoDetail,
  type PoRights,
} from "../definitions";
import { PurchaseOrderDocument } from "./purchase-order-document";

const TABS = ["Overview", "Activity"] as const;

export function PurchaseOrderView({ order, rights }: { order: PoDetail; rights: PoRights }) {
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

  function print() {
    // The order must be on screen before the print dialog reads the page.
    flushSync(() => setTab("Overview"));
    // The browser offers the page title as the PDF's file name.
    const title = document.title;
    document.title = pdfFileName(order.no, order.lines[0]?.name ?? "");
    window.print();
    document.title = title;
  }

  return (
    <div className="space-y-5">
      <PageTitle
        title={order.no}
        description={`${order.supplier.name} · ${formatDate(order.date)}${order.requisition ? ` · Requisition ${order.requisition}` : ""}`}
        back={{ href: ROUTES.PURCHASE_ORDERS, label: "Purchase Orders" }}
        actions={
          <>
            <StatusPill status={order.status} />
            <Button variant="outline" onClick={print}>
              <PrinterIcon className="size-4" aria-hidden="true" />
              Export PDF
            </Button>
            {rights.edit && isEditable(order.status) ? (
              <Button asChild variant="outline">
                <Link href={`${ROUTES.PURCHASE_ORDER}?id=${order.publicId}&mode=edit`}>
                  <PencilIcon className="size-4" aria-hidden="true" />
                  Edit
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
        <div className="po-print">
          <PurchaseOrderDocument order={order} />
        </div>
      ) : (
        <Card className="space-y-4 p-4 sm:p-5">
          <h2 className="text-sm font-semibold">Activity history</h2>
          <ol className="border-border ml-1 space-y-4 border-l-2 pl-4">
            {[...order.history].reverse().map((h, i) => (
              <li key={`${h.at}-${i}`} className="text-sm">
                <p className="font-semibold">{h.action}</p>
                <p className="text-muted-foreground text-xs">
                  {h.by} · {formatDateTime(h.at)}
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
