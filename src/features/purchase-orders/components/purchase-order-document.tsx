import Image from "next/image";
import type { ReactNode } from "react";

import { BRAND_LOGO, BRAND_NAME } from "@/constants/brand";
import { cn } from "@/lib/utils";

import {
  PO_NOTE,
  despatchSchedule,
  lineAmount,
  poDate,
  type PoDocumentData,
  type PoParty,
} from "../definitions";

/** "32,500.00": Indian grouping, no currency sign (the currency has its own column). */
const num = (n: number, min: number, max = min) =>
  n.toLocaleString("en-IN", { minimumFractionDigits: min, maximumFractionDigits: max });

const CURRENCY = "INR";

function Value({ label, children }: { label: string; children: ReactNode }) {
  return (
    <span>
      <b>{label}</b> {children}
    </span>
  );
}

/**
 * One of Vendor / Bill to / Ship to. Its rows share the grid of the three columns, so
 * City, Pin and so on line up across the page.
 */
function Party({ title, party, own }: { title: string; party: PoParty; own?: boolean }) {
  const caps = own ? "uppercase" : undefined;
  return (
    <div className="row-span-6 grid grid-rows-subgrid gap-y-0.5 break-words">
      <b className="pb-3">{title}</b>
      <div className="grid grid-cols-[56px_1fr]">
        <b>Name :</b>
        <span className={caps}>{party.name}</span>
      </div>
      <div className="grid grid-cols-[56px_1fr]">
        <b>Address :</b>
        <span>{party.address}</span>
      </div>
      <div className="flex flex-wrap justify-between gap-x-2">
        <Value label="City :">
          <span className={caps}>{party.city}</span>
        </Value>
        <Value label="State :">
          <span className={caps}>{party.state}</span>
        </Value>
      </div>
      {own ? (
        <b>GSTIN - {party.gst}</b>
      ) : (
        <div className="grid grid-cols-[56px_1fr]">
          <b>Country :</b>
          <span>{party.country}</span>
        </div>
      )}
      <div className="flex flex-wrap justify-between gap-x-2">
        <Value label="Pin :">{party.pin}</Value>
        <Value label="Phone :">{party.phone}</Value>
      </div>
    </div>
  );
}

const cell = "border border-neutral-800 px-1.5 py-0.5 align-top";

function Heading({ children }: { children: ReactNode }) {
  return <h3 className="mt-4 mb-1 font-bold underline">{children}</h3>;
}

/** Numbered "label - value" row of the Terms, Specifications and Comments sections. */
function Row({ n, label, children }: { n: number; label: string; children: ReactNode }) {
  return (
    <div className="grid break-inside-avoid grid-cols-[70px_8px_130px_10px_1fr] gap-x-1">
      <span className="text-right">{n}</span>
      <span />
      <b>{label}</b>
      <span>-</span>
      <div className="min-w-0 whitespace-pre-wrap">{children}</div>
    </div>
  );
}

/** The purchase order as it goes to the supplier. Always black on white, on screen and on paper. */
export function PurchaseOrderDocument({
  order,
  className,
}: {
  order: PoDocumentData;
  className?: string;
}) {
  const { issuer } = order;
  const released = order.status === "Approved" || order.status === "Issued";
  const [specFirst = "", ...specRest] = order.specification.split("\n");
  // Each item's characteristics once, even when it is ordered for more than one date.
  const specItems = order.lines.filter(
    (l, i) => l.specs?.length && order.lines.findIndex((x) => x.item === l.item) === i,
  );

  return (
    <div className={cn("overflow-x-auto print:overflow-visible", className)}>
      {/* On screen an A4 sheet with the printed margins; on paper the page itself supplies both. */}
      <article className="border-border shadow-card mx-auto min-h-[297mm] w-[210mm] border bg-white p-[10mm] font-[Calibri,Carlito,'Segoe_UI',Arial,sans-serif] text-[11px] leading-snug text-black print:m-0 print:min-h-0 print:w-auto print:border-0 print:px-1.5 print:py-0 print:shadow-none">
        <header className="grid grid-cols-[90px_1fr_160px] gap-2 border-b-4 border-double border-neutral-800 pb-3">
          <Image
            src={BRAND_LOGO}
            alt={`${BRAND_NAME} logo`}
            width={72}
            height={72}
            loading="eager"
            unoptimized
            className="h-auto w-16"
          />
          <div className="text-center">
            <h2 className="text-xl leading-tight font-bold uppercase">{issuer.name}</h2>
            <div>
              <b>Address :</b> {issuer.address}
            </div>
            <div className="flex flex-wrap justify-center gap-x-3">
              <Value label="City :">
                <span className="uppercase">{issuer.city}</span>
              </Value>
              <Value label="State :">
                <span className="uppercase">{issuer.state}</span>
              </Value>
              <Value label="Pin Code :">{issuer.pin}</Value>
            </div>
            <div className="flex flex-wrap justify-center gap-x-3">
              <Value label="Phone :">{order.contact.phone || "-NA-"}</Value>
              <Value label="Fax :">-NA-</Value>
              <Value label="E-Mail_ID :">{order.contact.email || "-NA-"}</Value>
            </div>
            <div>
              <b>GSTIN.:</b> {issuer.gst}
            </div>
          </div>
          <dl className="grid grid-cols-[1fr_auto] content-center gap-x-2 self-end">
            <dt className="font-bold">PO Code:</dt>
            <dd className="text-right">{order.no ?? "On save"}</dd>
            <dt className="font-bold">PO Date :</dt>
            <dd className="text-right whitespace-nowrap">{poDate(order.date)}</dd>
          </dl>
        </header>

        {released ? null : (
          <p className="mt-2 border border-dashed border-red-700 px-2 py-0.5 text-center font-semibold text-red-700">
            {order.status} — not for supplier use
          </p>
        )}

        <div className="grid grid-cols-3 gap-x-4 py-3">
          <Party title="Vendor :" party={order.supplier} />
          <Party title="Bill to :" party={order.billTo} own />
          <Party title="Ship to :" party={order.shipTo} own />
        </div>

        <table className="w-full table-fixed border-collapse">
          <colgroup>
            <col className="w-[6%]" />
            <col className="w-[13%]" />
            <col />
            <col className="w-[8%]" />
            <col className="w-[11%]" />
            <col className="w-[11%]" />
            <col className="w-[13%]" />
            <col className="w-[8%]" />
          </colgroup>
          <thead>
            <tr>
              {["S.No.", "SAP Code", "Item Name", "UOM", "Quantity", "Unit Price", "Amount", "Currency"].map(
                (h) => (
                  <th key={h} className={cn(cell, "text-center font-bold")}>
                    {h}
                  </th>
                ),
              )}
            </tr>
          </thead>
          <tbody>
            {order.lines.map((l, i) => (
              <tr key={`${l.item}-${i}`} className="break-inside-avoid">
                <td className={cn(cell, "text-center tabular-nums")}>{i + 1}</td>
                <td className={cn(cell, "text-center")}>{l.sap || "-"}</td>
                <td className={cn(cell, "text-left break-words")}>{l.name}</td>
                <td className={cn(cell, "text-center")}>{l.uom}</td>
                <td className={cn(cell, "text-right tabular-nums")}>{num(l.qty, 2, 3)}</td>
                <td className={cn(cell, "text-right tabular-nums")}>{num(l.rate, 3, 4)}</td>
                <td className={cn(cell, "text-right tabular-nums")}>
                  {num(lineAmount(l.qty, l.rate), 2)}
                </td>
                <td className={cn(cell, "text-center")}>{CURRENCY}</td>
              </tr>
            ))}
            <tr className="break-inside-avoid font-bold">
              <td className={cn(cell, "text-right")} colSpan={6}>
                Total
              </td>
              <td className={cn(cell, "text-right tabular-nums")}>{num(order.total, 2)}</td>
              <td className={cn(cell, "text-center")}>{CURRENCY}</td>
            </tr>
          </tbody>
        </table>

        <Heading>Terms and Conditions:</Heading>
        {order.terms.map((t, i) => (
          <Row key={t.title} n={i + 1} label={t.title}>
            {t.text}
          </Row>
        ))}

        <Heading>Specifications:</Heading>
        <Row n={1} label="Reference No.">
          {specFirst}
          {specRest.length ? <b className="block">{specRest.join("\n")}</b> : null}
        </Row>
        {specItems.length ? (
          <Row n={2} label="Item Specifications">
            <table className="w-full table-fixed border-collapse">
              <colgroup>
                <col className="w-[34%]" />
                <col className="w-[33%]" />
                <col />
              </colgroup>
              <thead>
                <tr>
                  {["Item Name", "Characteristic", "Standard"].map((h) => (
                    <th key={h} className={cn(cell, "text-center font-bold")}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {specItems.map((l) =>
                  (l.specs ?? []).map((spec, i) => (
                    <tr key={`${l.item}-${i}`} className="break-inside-avoid">
                      {i === 0 ? (
                        <td className={cn(cell, "break-words")} rowSpan={l.specs?.length}>
                          {l.name}
                        </td>
                      ) : null}
                      <td className={cn(cell, "break-words")}>{spec.characteristic}</td>
                      <td className={cn(cell, "break-words")}>{spec.standard}</td>
                    </tr>
                  )),
                )}
              </tbody>
            </table>
          </Row>
        ) : null}

        <Heading>Comments</Heading>
        <Row n={1} label="Mode of Despatch">
          {order.despatchMode}
        </Row>
        <Row n={2} label="Despatch Schedule">
          <table className="w-full table-fixed border-collapse">
            <colgroup>
              <col />
              <col className="w-[22%]" />
              <col className="w-[28%]" />
            </colgroup>
            <thead>
              <tr>
                <th className={cn(cell, "font-bold")}>Item Name</th>
                <th className={cn(cell, "font-bold")}>Quantity</th>
                <th className={cn(cell, "font-bold")}>To reach us by on or before</th>
              </tr>
            </thead>
            <tbody>
              {despatchSchedule(order.lines).map((row, i) => (
                <tr key={i} className="break-inside-avoid">
                  <td className={cn(cell, "text-left break-words")}>{row.name}</td>
                  <td className={cn(cell, "text-right tabular-nums")}>
                    {num(row.qty, 2, 3)} {row.uom}
                  </td>
                  <td className={cn(cell, "text-center whitespace-nowrap")}>{row.date}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {order.deliveryNote ? <p className="mt-1">{order.deliveryNote}</p> : null}
        </Row>

        <div className="mt-3 break-inside-avoid border border-neutral-800 p-1 pb-4">
          <b>Note:</b>
          <div className="pt-2 pl-[70px] font-bold whitespace-pre-wrap">{PO_NOTE}</div>
        </div>

        <div className="break-inside-avoid">
          <div className="mt-3 font-bold">
            For <span className="uppercase">{issuer.name}</span>
          </div>
          <div className="mt-10 font-bold">AUTHORISED SIGNATORY</div>
          <p className="mt-3 text-xs font-bold text-red-600">
            Ps.: Please arrange to despatch the consignment along with the Certificate Of Analysis
          </p>
          <p className="mt-2 font-bold text-blue-900">
            (This is a PDF file and hence no signature is required)
          </p>
        </div>
      </article>
    </div>
  );
}
