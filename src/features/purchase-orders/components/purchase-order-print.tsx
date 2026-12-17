"use client";

import { DownloadIcon, PrinterIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { PageTitle, StatusPill } from "@/components/mfg/kit";
import { Button } from "@/components/ui/button";
import { ROUTES } from "@/constants/routes";
import { formatDate } from "@/utils/format";

import { pdfFileName, type PoDetail } from "../definitions";
import { PurchaseOrderDocument } from "./purchase-order-document";

/** The order as the A4 sheet that is printed or saved as a PDF (the print icon of the list). */
export function PurchaseOrderPrint({ order }: { order: PoDetail }) {
  const [downloading, setDownloading] = useState(false);

  function print() {
    // The browser offers the page title as the PDF's file name.
    const title = document.title;
    document.title = pdfFileName(order.no, order.lines[0]?.name ?? "");
    window.print();
    document.title = title;
  }

  /** Saves the sheet as an A4 PDF file, without the print dialog. */
  async function download() {
    const sheet = document.querySelector<HTMLElement>(".po-print article");
    if (!sheet) return;
    setDownloading(true);
    try {
      // Loaded on demand: only this button needs them.
      const [{ default: html2canvas }, { jsPDF }] = await Promise.all([
        import("html2canvas-pro"),
        import("jspdf"),
      ]);
      const canvas = await html2canvas(sheet, {
        scale: 2,
        backgroundColor: "#ffffff",
        useCORS: true,
        // The on-screen sheet has a border and shadow that the page does not.
        onclone: (copy) => {
          const clone = copy.querySelector<HTMLElement>(".po-print article");
          if (clone) {
            clone.style.border = "0";
            clone.style.boxShadow = "none";
          }
        },
      });
      const pdf = new jsPDF({ unit: "mm", format: "a4", orientation: "portrait" });
      const pageWidth = 210;
      const pageHeight = 297;
      // An order longer than one sheet continues on the next page.
      const slicePx = Math.floor((canvas.width * pageHeight) / pageWidth);
      // A sliver of a few pixels past the sheet's end must not add a blank page.
      const sliverPx = Math.round((canvas.width * 2) / pageWidth);
      for (let top = 0, page = 0; top < canvas.height - sliverPx; top += slicePx, page += 1) {
        const slice = document.createElement("canvas");
        slice.width = canvas.width;
        slice.height = Math.min(slicePx, canvas.height - top);
        const context = slice.getContext("2d");
        if (!context) throw new Error("No canvas");
        context.fillStyle = "#ffffff";
        context.fillRect(0, 0, slice.width, slice.height);
        context.drawImage(canvas, 0, top, slice.width, slice.height, 0, 0, slice.width, slice.height);
        if (page > 0) pdf.addPage();
        pdf.addImage(
          slice.toDataURL("image/jpeg", 0.95),
          "JPEG",
          0,
          0,
          pageWidth,
          (slice.height * pageWidth) / slice.width,
        );
      }
      pdf.save(`${pdfFileName(order.no, order.lines[0]?.name ?? "")}.pdf`);
    } catch {
      toast.error("The PDF could not be created. Use Export PDF instead.");
    } finally {
      setDownloading(false);
    }
  }

  return (
    <div className="space-y-5">
      <PageTitle
        title={order.no}
        description={`${order.supplier.name} · ${formatDate(order.date)}`}
        back={{ href: ROUTES.PURCHASE_ORDERS, label: "Purchase Orders" }}
        actions={
          <>
            <StatusPill status={order.status} />
            <Button variant="outline" onClick={() => void download()} disabled={downloading}>
              <DownloadIcon className="size-4" aria-hidden="true" />
              {downloading ? "Preparing…" : "Download PDF"}
            </Button>
            <Button variant="outline" onClick={print}>
              <PrinterIcon className="size-4" aria-hidden="true" />
              Export PDF
            </Button>
          </>
        }
      />
      <div className="po-print">
        <PurchaseOrderDocument order={order} />
      </div>
    </div>
  );
}
