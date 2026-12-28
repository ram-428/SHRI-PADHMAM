import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { GoodsReceiptDocument } from "@/features/goods-receipts/components/goods-receipt-document";
import { GoodsReceiptView } from "@/features/goods-receipts/components/goods-receipt-view";
import type { GrnDetail } from "@/features/goods-receipts/definitions";

vi.mock("next/image", () => ({
  // eslint-disable-next-line @next/next/no-img-element
  default: (props: { alt: string; src: string }) => <img alt={props.alt} src={props.src} />,
}));
afterEach(cleanup);

const grn: GrnDetail = {
  publicId: "grn_1",
  qcStatus: "Pending",
  company: "Shri Padhmam Industries",
  unit: "Head Office",
  no: "HO-GRN-26-00007",
  date: "2026-12-15",
  supplierId: "SUP0001",
  supplierName: "Demo Supplier",
  poPublicId: "po_1",
  poNo: "HO-PO-26-00003",
  poDate: "2026-12-01",
  documentNo: "INV-77",
  documentDate: "2026-12-14",
  gateNo: "G-9",
  gateDate: "2026-12-15",
  boxCount: "3",
  coaEnclosed: "Yes",
  certificate: "Received through mail",
  transporter: "United Staff Transport",
  freight: "To pay",
  freightBilled: "",
  freightAmount: 100,
  delivery: "Godown",
  collection: 30,
  handling: 20,
  lrNo: "LR-5",
  lrDate: "2026-12-14",
  lrDetails: "Door pickup",
  purchaseType: "Domestic",
  lines: [
    {
      poLine: 0, item: "ITM0001", name: "Liquitint Red", sap: "", uom: "KG", delivery: "2026-12-10", ordered: 10, pending: 10,
      received: 4, batch: "B-1", mfg: "2026-11-01", expiry: "2027-11-01", rate: 25.5, duty: 10, cess: 5, gst: 18,
      landed: { base: 102, duty: 10, cess: 5, gst: 18, freight: 100, collection: 30, handling: 20, total: 267, unit: 66.75 },
    },
  ],
  totals: { base: 102, duty: 10, cess: 5, gst: 18, freight: 100, collection: 30, handling: 20, total: 267 },
  history: [{ action: "Goods receipt recorded", by: "Ravi", at: "2026-12-15T10:00:00.000Z" }],
  version: "v1",
};

describe("goods receipt view", () => {
  it("shows the receipt as plain labelled text with its items and landed cost", () => {
    render(<GoodsReceiptView grn={grn} rights={{ create: true, edit: true, export: true }} />);
    expect(screen.getByText("INV-77")).toBeTruthy();
    expect(screen.getByText("United Staff Transport")).toBeTruthy();
    expect(screen.getByText("To Pay")).toBeTruthy();
    expect(screen.getByText("Short 6")).toBeTruthy();
    expect(screen.getAllByText("₹267.00").length).toBeGreaterThan(0);
    expect(screen.queryAllByRole("textbox")).toHaveLength(0);
    expect(screen.getByRole("link", { name: /Edit GRN/ }).getAttribute("href")).toContain("mode=edit");
    expect(screen.getByRole("link", { name: /Print \/ PDF/ }).getAttribute("href")).toContain("mode=print");
  });

  it("offers no Edit to someone who may not edit", () => {
    render(<GoodsReceiptView grn={grn} rights={{ create: true, edit: false, export: true }} />);
    expect(screen.queryByRole("link", { name: /Edit GRN/ })).toBeNull();
  });
});

describe("goods receipt print sheet", () => {
  it("prints the header, items, charges and cost breakdown", () => {
    render(<GoodsReceiptDocument grn={grn} />);
    expect(screen.getByText("Shri Padhmam Industries")).toBeTruthy();
    expect(screen.getByText("GOODS RECEIPT NOTE")).toBeTruthy();
    expect(screen.getByText("HO-GRN-26-00007")).toBeTruthy();
    expect(screen.getAllByText("15-Dec-2026", { selector: "b" })).toHaveLength(2); // GRN date and gate entry date
    const items = screen.getAllByRole("table")[2]!;
    const row = within(items).getByText("Liquitint Red").closest("tr")!;
    expect(within(row).getByText("10-Dec-2026")).toBeTruthy();
    expect(within(row).getByText("66.75")).toBeTruthy();
    expect(within(row).getByText("267.00")).toBeTruthy();
    // The option that was chosen is the one underlined.
    expect(screen.getByText("To Pay").className).toContain("underline");
    expect(screen.getByText("Door").className).not.toContain("underline");
    expect(screen.getByText(/Buyer-paid \(To Pay\)/)).toBeTruthy();
  });
});
