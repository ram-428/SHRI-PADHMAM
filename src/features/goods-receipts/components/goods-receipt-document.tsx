import Image from "next/image";
import type { ReactNode } from "react";

import { BRAND_LOGO } from "@/constants/brand";
import { poDate } from "@/features/purchase-orders/definitions";
import { cn } from "@/lib/utils";

import {
  CERTIFICATE_OPTIONS,
  DELIVERY_OPTIONS,
  FREIGHT_OPTIONS,
  freightNote,
  grnAmount,
  grnQty,
  shortExcess,
  type GrnDetail,
} from "../definitions";

const cell = "border border-neutral-800 px-1.5 py-1 align-middle";
const MIN_ROWS = 6;

function Value({ children }: { children: ReactNode }) {
  return <b className="font-semibold whitespace-pre-wrap">{children}</b>;
}

/** The chosen one of several printed options is underlined, as on the paper form. */
function Choice({ options, chosen }: { options: readonly string[]; chosen: string }) {
  return (
    <>
      {options.map((o, i) => (
        <span key={o}>
          {i > 0 ? " / " : ""}
          <span className={cn(o === chosen && "font-bold underline")}>{o === "To pay" ? "To Pay" : o}</span>
        </span>
      ))}
    </>
  );
}

/** The goods receipt as the A4 landscape sheet that is printed or saved as a PDF. */
export function GoodsReceiptDocument({ grn }: { grn: GrnDetail }) {
  const blanks = Math.max(0, MIN_ROWS - grn.lines.length);
  return (
    <article className="mx-auto w-full max-w-[1100px] border border-neutral-300 bg-white p-4 text-[11px] leading-snug text-neutral-900 shadow-sm print:max-w-none print:border-0 print:p-0 print:shadow-none">
      <table className="mb-2 w-full table-fixed border-collapse">
        <colgroup>
          <col className="w-[12%]" />
          <col />
        </colgroup>
        <tbody>
          <tr>
            <td rowSpan={2} className={cn(cell, "text-center")}>
              <Image
                src={BRAND_LOGO}
                alt={`${grn.company} logo`}
                width={64}
                height={64}
                className="mx-auto size-16 object-contain"
                unoptimized
              />
            </td>
            <td className={cn(cell, "py-2 text-center text-xl font-bold tracking-wide uppercase")}>
              {grn.company}
            </td>
          </tr>
          <tr>
            <td className={cn(cell, "py-2 text-center text-lg font-bold")}>GOODS RECEIPT NOTE</td>
          </tr>
        </tbody>
      </table>

      <table className="w-full table-fixed border-collapse">
        <tbody>
          <tr>
            <td className={cell}>
              Vendor: <Value>{grn.supplierName}</Value>
            </td>
            <td className={cell}>
              <div className="flex justify-between gap-2">
                <span>
                  GRN No: <Value>{grn.no}</Value>
                </span>
                <span>
                  Date: <Value>{poDate(grn.date)}</Value>
                </span>
              </div>
            </td>
          </tr>
          <tr>
            <td className={cell}>
              <div className="flex justify-between gap-2">
                <span>
                  PO No: <Value>{grn.poNo}</Value>
                </span>
                <span>
                  Date: <Value>{poDate(grn.poDate)}</Value>
                </span>
              </div>
            </td>
            <td className={cell}>
              <div className="flex justify-between gap-2">
                <span>
                  Gate Entry No: <Value>{grn.gateNo}</Value>
                </span>
                <span>
                  Date: <Value>{poDate(grn.gateDate)}</Value>
                </span>
              </div>
            </td>
          </tr>
          <tr>
            <td className={cell}>
              DC / Invoice No.: <Value>{grn.documentNo}</Value>
            </td>
            <td className={cell}>
              Unit: <Value>{grn.unit}</Value>
            </td>
          </tr>
          <tr>
            <td className={cell}>
              DC / Invoice Date: <Value>{poDate(grn.documentDate)}</Value>
            </td>
            <td className={cell}>
              Transporter: <Value>{grn.transporter}</Value>
            </td>
          </tr>
        </tbody>
      </table>

      <table className="w-full table-fixed border-collapse border-t-0 text-center">
        <colgroup>
          {[3.5, 14, 8, 7, 7, 4.5, 7, 7, 8, 8, 8, 9, 9].map((w, i) => (
            <col key={i} style={{ width: `${w}%` }} />
          ))}
        </colgroup>
        <thead>
          <tr className="font-semibold">
            {[
              "S. No.",
              "Item",
              "Delivery Date",
              "PO Qty",
              "Balance Qty",
              "UOM",
              "Received Qty",
              "Short / Excess",
              "Batch No.",
              "Expiry Date",
              "Mfg. Date",
              "Unit Cost (INR)",
              "Total Cost (INR)",
            ].map((h) => (
              <th key={h} className={cell}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {grn.lines.map((l, i) => (
            <tr key={l.poLine}>
              <td className={cell}>{i + 1}</td>
              <td className={cn(cell, "text-left")}>
                <b className="font-semibold">{l.name}</b>
                <span className="block text-[10px] text-neutral-600">{l.item}</span>
              </td>
              <td className={cell}>{poDate(l.delivery)}</td>
              <td className={cell}>{grnQty(l.ordered)}</td>
              <td className={cell}>{grnQty(l.pending)}</td>
              <td className={cell}>{l.uom}</td>
              <td className={cell}>
                <b className="font-semibold">{grnQty(l.received)}</b>
              </td>
              <td className={cell}>{shortExcess(l.pending, l.received).text}</td>
              <td className={cell}>{l.batch}</td>
              <td className={cell}>{poDate(l.expiry)}</td>
              <td className={cell}>{poDate(l.mfg)}</td>
              <td className={cell}>{grnAmount(l.landed.unit)}</td>
              <td className={cell}>{grnAmount(l.landed.total)}</td>
            </tr>
          ))}
          {Array.from({ length: blanks }, (_, i) => (
            <tr key={`blank-${i}`} className="h-8">
              {Array.from({ length: 13 }, (_, c) => (
                <td key={c} className={cell}>
                  &nbsp;
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>

      <table className="w-full table-fixed border-collapse">
        <tbody>
          <tr>
            <td className={cell}>
              Test Certificate: <Choice options={CERTIFICATE_OPTIONS} chosen={grn.certificate} />
              {grn.coaEnclosed ? (
                <span className="ml-4">
                  COA / COI Enclosed: <Value>{grn.coaEnclosed}</Value>
                </span>
              ) : null}
            </td>
          </tr>
          <tr>
            <td className={cell}>
              Freight - <Choice options={FREIGHT_OPTIONS} chosen={grn.freight} /> - Amount in INR{" "}
              <Value>{grnAmount(grn.freightAmount || null)}</Value>
            </td>
          </tr>
          <tr>
            <td className={cell}>
              <div className="flex justify-between gap-2">
                <span>
                  <Choice options={DELIVERY_OPTIONS} chosen={grn.delivery} /> Delivery - Collection
                  Charge Rs.: <Value>{grnAmount(grn.collection || null)}</Value>
                </span>
                <span>
                  Handling Charge Rs.: <Value>{grnAmount(grn.handling || null)}</Value>
                </span>
              </div>
            </td>
          </tr>
          <tr>
            <td className={cell}>
              LR No.: <Value>{grn.lrNo}</Value> · LR Date: <Value>{poDate(grn.lrDate)}</Value> · LR
              Details: <Value>{grn.lrDetails}</Value>
            </td>
          </tr>
          <tr>
            <td className={cell}>
              Purchase Type: <Value>{grn.purchaseType}</Value> · Freight treatment:{" "}
              <Value>{freightNote(grn)}</Value> · Landed Cost (excl. GST):{" "}
              <Value>{grnAmount(grn.totals.total)}</Value>
            </td>
          </tr>
          <tr>
            <td className={cell}>
              Cost breakdown (INR): Base <Value>{grnAmount(grn.totals.base)}</Value> · Duty{" "}
              <Value>{grnAmount(grn.totals.duty)}</Value> · Cess{" "}
              <Value>{grnAmount(grn.totals.cess)}</Value> · GST (separate){" "}
              <Value>{grnAmount(grn.totals.gst)}</Value> · Freight{" "}
              <Value>{grnAmount(grn.totals.freight)}</Value> · Collection{" "}
              <Value>{grnAmount(grn.totals.collection)}</Value> · Handling{" "}
              <Value>{grnAmount(grn.totals.handling)}</Value>
            </td>
          </tr>
        </tbody>
      </table>
    </article>
  );
}
