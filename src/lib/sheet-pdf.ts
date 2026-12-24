/**
 * Saves an on-screen sheet as an A4 PDF file, without the print dialog. A sheet longer than one
 * page continues on the next. The libraries are loaded on demand: only the download button needs them.
 */
export async function saveSheetAsPdf(
  sheet: HTMLElement,
  fileName: string,
  orientation: "portrait" | "landscape" = "portrait",
  /** Selector of the sheet inside the cloned document, to remove its border and shadow there. */
  sheetSelector?: string,
): Promise<void> {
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
      const clone = sheetSelector ? copy.querySelector<HTMLElement>(sheetSelector) : null;
      if (clone) {
        clone.style.border = "0";
        clone.style.boxShadow = "none";
      }
    },
  });
  const pdf = new jsPDF({ unit: "mm", format: "a4", orientation });
  const pageWidth = orientation === "landscape" ? 297 : 210;
  const pageHeight = orientation === "landscape" ? 210 : 297;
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
  pdf.save(`${fileName}.pdf`);
}
