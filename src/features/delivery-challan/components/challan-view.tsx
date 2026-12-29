"use client";

import { DownloadIcon, PrinterIcon } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";

import { Field, Modal, Notice, PageTitle, StatusPill } from "@/components/mfg/kit";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DateInput } from "@/components/ui/date-input";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { saveSheetAsPdf } from "@/lib/sheet-pdf";
import { cn } from "@/lib/utils";

import {
  closeContractorDcAction,
  convertPackingListAction,
  postInwardQcAction,
  recordDeliveryAction,
  saveInvoiceAction,
} from "../actions";
import {
  SECTION_TITLES,
  recordHref,
  sectionHref,
  type DocModel,
  type DocTable,
  type Section,
} from "../definitions";
import { COMPACT_CONTROLS, NumberBox, num, useSave } from "./shared";

function Table({ table, sheet }: { table: DocTable; sheet?: boolean }) {
  const cell = cn("px-3 py-2", sheet ? "border border-neutral-500 px-2 py-1" : "border-border border-b");
  const align = (i: number) => (table.columns[i]?.align === "right" ? "text-right" : "text-left");
  return (
    <table className="w-full border-collapse text-sm tabular-nums">
      <thead className={sheet ? "" : "table-head-color text-[11px] tracking-wide uppercase"}>
        <tr>
          {table.columns.map((c, i) => (
            <th key={c.label} className={cn(cell, align(i), "font-semibold")}>
              {c.label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {table.rows.map((row, r) => (
          <tr key={r}>
            {row.map((value, i) => (
              <td key={i} className={cn(cell, align(i))}>
                {value}
              </td>
            ))}
          </tr>
        ))}
        {!table.rows.length ? (
          <tr>
            <td colSpan={table.columns.length} className={cn(cell, "text-center")}>
              None yet.
            </td>
          </tr>
        ) : null}
      </tbody>
      {table.foot ? (
        <tfoot>
          <tr>
            {table.foot.map((value, i) => (
              <td key={i} className={cn(cell, align(i), "font-semibold")}>
                {value}
              </td>
            ))}
          </tr>
        </tfoot>
      ) : null}
    </table>
  );
}

/** The A4 sheet: always black on white, whatever the theme. */
function Sheet({ doc }: { doc: DocModel }) {
  return (
    <article className="mx-auto w-full max-w-[210mm] space-y-3 border border-neutral-300 bg-white p-8 text-sm text-black shadow-sm">
      <header className="border-b border-black pb-3 text-center">
        <p className="text-lg font-bold uppercase">{doc.company.name}</p>
        <p>{doc.company.address}</p>
        {doc.company.gst ? <p>GST No. {doc.company.gst}</p> : null}
      </header>
      <div className="flex justify-between gap-3 font-semibold">
        <span>No. {doc.no}</span>
        <span className="uppercase">{doc.heading}</span>
      </div>
      <dl className="grid grid-cols-2 gap-x-6 gap-y-1">
        {doc.fields
          .filter(([, v]) => v)
          .map(([k, v]) => (
            <div key={k} className="flex gap-2">
              <dt className="shrink-0 font-semibold">{k}:</dt>
              <dd className="break-words">{v}</dd>
            </div>
          ))}
      </dl>
      {/* The sheet carries the items; history tables stay on screen. */}
      {doc.tables
        .filter((t) => t.title !== "Linked inward history")
        .map((t) => (
          <Table key={t.title} table={t} sheet />
        ))}
      <div className="flex justify-between pt-16">
        <p>Received by — Seal &amp; Sign</p>
        <p>For {doc.company.name} — Authorised Signatory</p>
      </div>
    </article>
  );
}

function PrintScreen({ section, doc }: { section: Section; doc: DocModel }) {
  const [downloading, setDownloading] = useState(false);
  const fileName = `${doc.no}`;

  async function download() {
    const sheet = document.querySelector<HTMLElement>(".po-print article");
    if (!sheet) return;
    setDownloading(true);
    try {
      await saveSheetAsPdf(sheet, fileName, "portrait", ".po-print article");
    } catch {
      toast.error("The PDF could not be created. Use Print instead.");
    } finally {
      setDownloading(false);
    }
  }
  function print() {
    const title = document.title;
    document.title = fileName;
    window.print();
    document.title = title;
  }

  return (
    <div className="space-y-5">
      <PageTitle
        title={doc.no}
        description={doc.heading}
        back={{ href: recordHref(section, doc.publicId), label: "Back to record" }}
        actions={
          <>
            <Button variant="outline" onClick={() => void download()} disabled={downloading}>
              <DownloadIcon className="size-4" aria-hidden="true" />
              {downloading ? "Preparing…" : "Download PDF"}
            </Button>
            <Button variant="outline" onClick={print}>
              <PrinterIcon className="size-4" aria-hidden="true" />
              Print
            </Button>
          </>
        }
      />
      {/* "po-print" is the class globals.css prints on its own. */}
      <div className="po-print">
        <Sheet doc={doc} />
      </div>
    </div>
  );
}

type Dialog = "invoice" | "deliver" | "close" | "qc" | null;

export function ChallanView({ section, doc, print, today }: { section: Section; doc: DocModel; print: boolean; today: string }) {
  const { run, pending, error, setError } = useSave(section);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [first, setFirst] = useState("");
  const [second, setSecond] = useState("");
  const [date, setDate] = useState("");
  const [note, setNote] = useState("");

  if (print && doc.printBlock === null) return <PrintScreen section={section} doc={doc} />;

  function open(next: Exclude<Dialog, null>) {
    setError(null);
    setDialog(next);
    if (next === "invoice") {
      setFirst(doc.invoiceNo ?? "");
      setDate(doc.invoiceDate ?? "");
    } else {
      setFirst(next === "qc" ? (doc.tables[0]?.rows[0]?.[1]?.split(" ")[0] ?? "") : "");
      setSecond("0");
      setDate(today);
      setNote("");
    }
  }
  const done = () => setDialog(null);
  const base = { publicId: doc.publicId, version: doc.version };

  function submit() {
    if (dialog === "invoice")
      run(() => saveInvoiceAction({ publicId: doc.publicId, from: section === "sales" ? "sales" : "packing-lists", invoiceNo: first, invoiceDate: date }), done);
    else if (dialog === "deliver") run(() => recordDeliveryAction({ ...base, date, receiver: first }), done);
    else if (dialog === "close") run(() => closeContractorDcAction({ ...base, note }), done);
    else if (dialog === "qc")
      run(() => postInwardQcAction({ ...base, accepted: num(first), scrap: num(second), note }), done);
  }

  const has = (a: DocModel["actions"][number]) => doc.actions.includes(a);
  const titles = { invoice: "Invoice details", deliver: "Record delivery", close: "Close Returnable DC", qc: "Quality check" };

  return (
    <div className="space-y-5">
      <PageTitle
        title={doc.no}
        description={doc.heading}
        back={{ href: sectionHref(section), label: SECTION_TITLES[section] }}
        actions={
          <>
            {doc.status ? <StatusPill status={doc.status} /> : null}
            {doc.link ? (
              <Button asChild variant="outline">
                <Link href={doc.link.href}>{doc.link.label}</Link>
              </Button>
            ) : null}
            {has("edit") || has("revise") ? (
              <Button asChild variant="outline">
                <Link href={recordHref(section, doc.publicId, "edit")}>{has("revise") ? "Edit rates" : "Edit"}</Link>
              </Button>
            ) : null}
            {has("invoice") ? (
              <Button variant="outline" onClick={() => open("invoice")}>
                {doc.invoiceNo ? "Edit Invoice" : "Add Invoice"}
              </Button>
            ) : null}
            {has("deliver") ? (
              <Button variant="outline" onClick={() => open("deliver")}>
                Record Delivery
              </Button>
            ) : null}
            {has("inward") ? (
              <Button asChild variant="outline">
                <Link href={`${recordHref("inward")}?dc=${doc.publicId}`}>Create Inward</Link>
              </Button>
            ) : null}
            {has("close") ? (
              <Button variant="outline" onClick={() => open("close")}>
                Close DC
              </Button>
            ) : null}
            {has("qc") ? <Button onClick={() => open("qc")}>Record QC</Button> : null}
            {has("convert") ? (
              <Button disabled={pending} onClick={() => run(() => convertPackingListAction({ packingId: doc.publicId }), undefined, "sales")}>
                Convert to DC
              </Button>
            ) : null}
            {doc.printBlock === undefined ? null : doc.printBlock === null ? (
              <Button asChild variant="outline">
                <Link href={recordHref(section, doc.publicId, "print")}>
                  <PrinterIcon className="size-4" aria-hidden="true" />
                  Print / PDF
                </Link>
              </Button>
            ) : (
              <Button variant="outline" disabled title={doc.printBlock}>
                <PrinterIcon className="size-4" aria-hidden="true" />
                Print / PDF
              </Button>
            )}
          </>
        }
      />
      {doc.printBlock ? <Notice tone="warning">{doc.printBlock}</Notice> : null}
      {error && !dialog ? <Notice tone="destructive">{error}</Notice> : null}
      <Card className="p-4 sm:p-5">
        <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
          {doc.fields.map(([k, v]) => (
            <div key={k}>
              <dt className="text-muted-foreground text-xs">{k}</dt>
              <dd className="font-medium break-words">{v || "—"}</dd>
            </div>
          ))}
        </dl>
      </Card>
      {doc.tables.map((t) => (
        <Card key={t.title} className="space-y-3 p-4 sm:p-5">
          <h2 className="text-sm font-semibold">{t.title}</h2>
          <div className="overflow-x-auto">
            <Table table={t} />
          </div>
        </Card>
      ))}
      {doc.notes.filter((n) => n !== doc.printBlock).map((n) => (
        <Notice key={n}>{n}</Notice>
      ))}

      <Modal
        open={dialog !== null}
        onOpenChange={(o) => !o && setDialog(null)}
        title={dialog ? titles[dialog] : ""}
        footer={
          <Button disabled={pending} onClick={submit}>
            Save
          </Button>
        }
      >
        <div className={cn("space-y-2.5", COMPACT_CONTROLS)}>
          {dialog === "invoice" ? (
            <>
              <Field inline label="Invoice Number" required>
                <Input value={first} onChange={(e) => setFirst(e.target.value)} />
              </Field>
              <Field inline label="Invoice Date">
                <DateInput aria-label="Invoice date" value={date} onChange={setDate} />
              </Field>
            </>
          ) : null}
          {dialog === "deliver" ? (
            <>
              <Field inline label="Delivery Date" required>
                <DateInput aria-label="Delivery date" value={date} onChange={setDate} />
              </Field>
              <Field inline label="Receiver Name" required>
                <Input value={first} onChange={(e) => setFirst(e.target.value)} />
              </Field>
            </>
          ) : null}
          {dialog === "close" ? (
            <Field inline label="Closure Remarks" hint="Required when the accepted output is below the planned quantity.">
              <Textarea value={note} onChange={(e) => setNote(e.target.value)} />
            </Field>
          ) : null}
          {dialog === "qc" ? (
            <>
              <Field inline label="Accepted Quantity" required>
                <NumberBox label="Accepted quantity" value={first} onChange={setFirst} />
              </Field>
              <Field inline label="Processed Scrap" required>
                <NumberBox label="Processed scrap" value={second} onChange={setSecond} />
              </Field>
              <Field inline label="QC Remarks">
                <Textarea value={note} onChange={(e) => setNote(e.target.value)} />
              </Field>
            </>
          ) : null}
          {error ? <Notice tone="destructive">{error}</Notice> : null}
        </div>
      </Modal>
    </div>
  );
}
