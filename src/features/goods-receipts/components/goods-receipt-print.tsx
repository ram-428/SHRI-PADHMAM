"use client";

import { DownloadIcon, PrinterIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { PageTitle } from "@/components/mfg/kit";
import { Button } from "@/components/ui/button";
import { ROUTES } from "@/constants/routes";
import { poDate } from "@/features/purchase-orders/definitions";
import { saveSheetAsPdf } from "@/lib/sheet-pdf";

import { grnPdfName, type GrnDetail } from "../definitions";
import { GoodsReceiptDocument } from "./goods-receipt-document";

/** The receipt as the A4 landscape sheet that is printed or saved as a PDF (the print icon of the list). */
export function GoodsReceiptPrint({ grn }: { grn: GrnDetail }) {
  const [downloading, setDownloading] = useState(false);
  const fileName = grnPdfName(grn.no, grn.supplierName);

  function print() {
    // The browser offers the page title as the PDF's file name.
    const title = document.title;
    document.title = fileName;
    window.print();
    document.title = title;
  }

  async function download() {
    const sheet = document.querySelector<HTMLElement>(".grn-print article");
    if (!sheet) return;
    setDownloading(true);
    try {
      await saveSheetAsPdf(sheet, fileName, "landscape", ".grn-print article");
    } catch {
      toast.error("The PDF could not be created. Use Export PDF instead.");
    } finally {
      setDownloading(false);
    }
  }

  return (
    <div className="space-y-5">
      <PageTitle
        title={grn.no}
        description={`${grn.supplierName} · ${poDate(grn.date)}`}
        back={{ href: ROUTES.GOODS_RECEIPTS, label: "Goods Receipt Notes" }}
        actions={
          <>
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
      {/* .po-print keeps everything else off the paper; .grn-print makes the page landscape. */}
      <div className="po-print grn-print overflow-x-auto">
        <GoodsReceiptDocument grn={grn} />
      </div>
    </div>
  );
}
