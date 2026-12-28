"use client";

import {
  BoxesIcon,
  BuildingIcon,
  CalendarIcon,
  ClipboardCheckIcon,
  FileTextIcon,
  HashIcon,
  PencilIcon,
  PrinterIcon,
  TruckIcon,
  WalletIcon,
} from "lucide-react";
import Link from "next/link";

import { MiniTable, PageTitle } from "@/components/mfg/kit";
import { ViewFields } from "@/components/forms/view-fields";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ROUTES } from "@/constants/routes";
import { poDate, poDateTime } from "@/features/purchase-orders/definitions";

import {
  freightNote,
  grnAmount,
  grnMoney,
  grnQty,
  shortExcess,
  type GrnDetail,
  type GrnRights,
} from "../definitions";

const receiptHref = (id: string, mode?: "edit" | "print") =>
  `${ROUTES.GOODS_RECEIPT}?id=${id}${mode ? `&mode=${mode}` : ""}`;

/** A saved goods receipt, read-only. */
export function GoodsReceiptView({
  grn,
  rights,
  qcView = false,
  qcEnter = false,
}: {
  grn: GrnDetail;
  rights: GrnRights;
  /** The user may open the incoming inspection of this receipt. */
  qcView?: boolean;
  /** The user may enter the inspection results. */
  qcEnter?: boolean;
}) {
  const inspected = grn.qcStatus !== "Pending";
  return (
    <div className="space-y-5">
      <PageTitle
        title={grn.no}
        description={`${grn.supplierName} · ${poDate(grn.date)} · against ${grn.poNo}`}
        back={{ href: ROUTES.GOODS_RECEIPTS, label: "Goods Receipt Notes" }}
        actions={
          <>
            <Button variant="outline" asChild>
              <Link href={receiptHref(grn.publicId, "print")}>
                <PrinterIcon className="size-4" aria-hidden="true" />
                Print / PDF
              </Link>
            </Button>
            {qcView ? (
              <Button variant="outline" asChild>
                <Link href={`${ROUTES.GRN_QC_INSPECTION}?id=${grn.publicId}`}>
                  <ClipboardCheckIcon className="size-4" aria-hidden="true" />
                  {inspected ? "View GRN QC" : qcEnter ? "Enter GRN QC" : "GRN QC"}
                </Link>
              </Button>
            ) : null}
            {rights.edit && !inspected ? (
              <Button asChild>
                <Link href={receiptHref(grn.publicId, "edit")}>
                  <PencilIcon className="size-4" aria-hidden="true" />
                  Edit GRN
                </Link>
              </Button>
            ) : null}
          </>
        }
      />

      <Card className="space-y-4 p-4 sm:p-5">
        <h2 className="text-sm font-semibold">Goods Receipt &amp; Purchase Order Details</h2>
        <ViewFields
          columns={3}
          items={[
            { label: "Vendor", value: grn.supplierName, icon: BuildingIcon },
            { label: "PO No.", value: grn.poNo, icon: HashIcon },
            { label: "PO Date", value: poDate(grn.poDate), icon: CalendarIcon },
            { label: "GRN No.", value: grn.no, icon: HashIcon },
            { label: "GRN Date", value: poDate(grn.date), icon: CalendarIcon },
            { label: "QC Status", value: grn.qcStatus === "Pending" ? "Inspection pending" : grn.qcStatus, icon: ClipboardCheckIcon },
            { label: "No. of Boxes", value: grn.boxCount, icon: BoxesIcon },
            { label: "DC / Invoice No.", value: grn.documentNo, icon: FileTextIcon },
            { label: "DC / Invoice Date", value: poDate(grn.documentDate), icon: CalendarIcon },
            { label: "Gate Entry No.", value: grn.gateNo, icon: HashIcon },
            { label: "Gate Entry Date", value: poDate(grn.gateDate), icon: CalendarIcon },
          ]}
        />
      </Card>

      <Card className="space-y-3 p-4 sm:p-5">
        <h2 className="text-sm font-semibold">Item Details</h2>
        <MiniTable
          head={[
            { label: "Item" },
            { label: "Delivery Date" },
            { label: "PO Qty", align: "right" },
            { label: "Pending", align: "right" },
            { label: "UOM" },
            { label: "Received Qty", align: "right" },
            { label: "Short / Excess" },
            { label: "Batch No." },
            { label: "Expiry Date" },
            { label: "Mfg. Date" },
            { label: "Unit Cost", align: "right" },
            { label: "Total Cost", align: "right" },
          ]}
        >
          {grn.lines.map((l) => {
            const diff = shortExcess(l.pending, l.received);
            return (
              <tr key={l.poLine}>
                <td className="min-w-48">
                  <b className="font-semibold">{l.name}</b>
                  <span className="text-muted-foreground block text-xs">{l.item}</span>
                </td>
                <td>{poDate(l.delivery)}</td>
                <td className="text-right tabular-nums">{grnQty(l.ordered)}</td>
                <td className="text-right tabular-nums">{grnQty(l.pending)}</td>
                <td>{l.uom}</td>
                <td className="text-right font-semibold tabular-nums">{grnQty(l.received)}</td>
                <td className={diff.kind === "short" ? "text-destructive font-medium" : undefined}>{diff.text}</td>
                <td>{l.batch || "—"}</td>
                <td>{poDate(l.expiry) || "—"}</td>
                <td>{poDate(l.mfg) || "—"}</td>
                <td className="text-right tabular-nums">{grnMoney(l.landed.unit)}</td>
                <td className="text-right font-semibold tabular-nums">{grnMoney(l.landed.total)}</td>
              </tr>
            );
          })}
        </MiniTable>
      </Card>

      <Card className="space-y-4 p-4 sm:p-5">
        <h2 className="text-sm font-semibold">COI / COA Certificate</h2>
        <ViewFields
          items={[
            { label: "COA / COI Enclosed", value: grn.coaEnclosed, icon: FileTextIcon },
            { label: "Test Certificate", value: grn.certificate, icon: FileTextIcon },
          ]}
        />
      </Card>

      <Card className="space-y-4 p-4 sm:p-5">
        <h2 className="text-sm font-semibold">Freight &amp; Delivery Details</h2>
        <ViewFields
          columns={3}
          items={[
            { label: "Transporter", value: grn.transporter, icon: TruckIcon },
            { label: "Freight", value: grn.freight === "To pay" ? "To Pay" : grn.freight, icon: WalletIcon },
            { label: "Freight Treatment", value: grn.freight ? freightNote(grn) : "", icon: WalletIcon },
            { label: "Freight Amount (INR)", value: grn.freightAmount ? grnAmount(grn.freightAmount) : "", icon: WalletIcon },
            { label: "Delivery Type", value: grn.delivery, icon: TruckIcon },
            { label: "Collection Charge (INR)", value: grn.collection ? grnAmount(grn.collection) : "", icon: WalletIcon },
            { label: "Handling Charge (INR)", value: grn.handling ? grnAmount(grn.handling) : "", icon: WalletIcon },
            { label: "LR No.", value: grn.lrNo, icon: HashIcon },
            { label: "LR Date", value: poDate(grn.lrDate), icon: CalendarIcon },
            { label: "LR Details", value: grn.lrDetails, icon: FileTextIcon, fullWidth: true },
          ]}
        />
      </Card>

      <Card className="space-y-3 p-4 sm:p-5">
        <h2 className="text-sm font-semibold">Material Landed Cost Breakdown (INR)</h2>
        <p className="text-muted-foreground text-xs">
          Purchase type: <b>{grn.purchaseType}</b>. GST is recorded separately and is not part of the landed cost.
        </p>
        <MiniTable
          head={[
            { label: "Item / Schedule" },
            { label: "PO Unit Rate", align: "right" },
            { label: "Base Cost", align: "right" },
            { label: "Duty", align: "right" },
            { label: "Cess", align: "right" },
            { label: "GST", align: "right" },
            { label: "Freight", align: "right" },
            { label: "Collection", align: "right" },
            { label: "Handling", align: "right" },
            { label: "Total (Excl. GST)", align: "right" },
          ]}
          footer={
            <tr>
              <td>Total</td>
              <td />
              <td className="text-right tabular-nums">{grnMoney(grn.totals.base)}</td>
              <td className="text-right tabular-nums">{grnMoney(grn.totals.duty)}</td>
              <td className="text-right tabular-nums">{grnMoney(grn.totals.cess)}</td>
              <td className="text-right tabular-nums">{grnMoney(grn.totals.gst)}</td>
              <td className="text-right tabular-nums">{grnMoney(grn.totals.freight)}</td>
              <td className="text-right tabular-nums">{grnMoney(grn.totals.collection)}</td>
              <td className="text-right tabular-nums">{grnMoney(grn.totals.handling)}</td>
              <td className="text-right tabular-nums">{grnMoney(grn.totals.total)}</td>
            </tr>
          }
        >
          {grn.lines.map((l) => (
            <tr key={l.poLine}>
              <td className="min-w-48">
                <b className="font-semibold">{l.name}</b>
                <span className="text-muted-foreground block text-xs">
                  {l.item} · {poDate(l.delivery)}
                </span>
              </td>
              <td className="text-right tabular-nums">{grnMoney(l.rate)}</td>
              <td className="text-right tabular-nums">{grnMoney(l.landed.base)}</td>
              <td className="text-right tabular-nums">{grnMoney(l.landed.duty)}</td>
              <td className="text-right tabular-nums">{grnMoney(l.landed.cess)}</td>
              <td className="text-right tabular-nums">{grnMoney(l.landed.gst)}</td>
              <td className="text-right tabular-nums">{grnMoney(l.landed.freight)}</td>
              <td className="text-right tabular-nums">{grnMoney(l.landed.collection)}</td>
              <td className="text-right tabular-nums">{grnMoney(l.landed.handling)}</td>
              <td className="text-right font-semibold tabular-nums">{grnMoney(l.landed.total)}</td>
            </tr>
          ))}
        </MiniTable>
      </Card>

      <Card className="space-y-2 p-4 sm:p-5">
        <h2 className="text-sm font-semibold">History</h2>
        <ul className="text-sm">
          {grn.history
            .slice()
            .reverse()
            .map((h) => (
              <li key={h.at} className="flex flex-wrap gap-x-3">
                <b className="font-semibold">{h.action}</b>
                <span className="text-muted-foreground">
                  {h.by} · {poDateTime(h.at)}
                </span>
              </li>
            ))}
        </ul>
      </Card>
    </div>
  );
}
