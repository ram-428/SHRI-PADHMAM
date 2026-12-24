"use client";

import { DownloadIcon, PrinterIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { PageTitle, StatusPill } from "@/components/mfg/kit";
import { Button } from "@/components/ui/button";
import { ROUTES } from "@/constants/routes";
import { saveSheetAsPdf } from "@/lib/sheet-pdf";

import { pdfFileName, poDate, type PoDetail } from "../definitions";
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
      await saveSheetAsPdf(
        sheet,
        pdfFileName(order.no, order.lines[0]?.name ?? ""),
        "portrait",
        ".po-print article",
      );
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
        description={`${order.supplier.name} · ${poDate(order.date)}`}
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
