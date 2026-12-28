import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { GoodsReceiptForm } from "@/features/goods-receipts/components/goods-receipt-form";
import type { GrnContext, GrnDetail } from "@/features/goods-receipts/definitions";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push }) }));
vi.mock("@/features/goods-receipts/actions", () => ({ saveGoodsReceiptAction: vi.fn() }));
vi.mock("next/image", () => ({
  // eslint-disable-next-line @next/next/no-img-element
  default: (props: { alt: string; src: string }) => <img alt={props.alt} src={props.src} />,
}));

beforeAll(() => {
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => {
  cleanup();
  push.mockClear();
});

const line = (poLine: number, item: string, name: string, delivery: string, pending: number) => ({
  poLine,
  item,
  name,
  sap: "",
  uom: "KG",
  decimals: 3,
  delivery,
  ordered: pending,
  pending,
  rate: 100,
});
const context: GrnContext = {
  suppliers: [
    { id: "SUP0001", name: "Demo Supplier" },
    { id: "SUP0002", name: "Other Supplier" },
  ],
  orders: [
    {
      publicId: "po_1",
      no: "HO-PO-26-00001",
      date: "2026-12-01",
      supplierId: "SUP0001",
      lines: [
        line(0, "ITM0001", "Liquitint Red", "2026-12-10", 10),
        line(1, "ITM0001", "Liquitint Red", "2026-12-20", 6),
        line(2, "ITM0002", "Liquitint Blue", "2026-12-10", 5),
      ],
    },
    { publicId: "po_2", no: "HO-PO-26-00002", date: "2026-12-02", supplierId: "SUP0002", lines: [line(0, "ITM0009", "Other Item", "2026-12-12", 3)] },
  ],
  transporters: ["United Staff Transport"],
};

const render_ = (over: Partial<Parameters<typeof GoodsReceiptForm>[0]> = {}) =>
  render(<GoodsReceiptForm context={context} detail={null} initialPo="" today="2026-12-23" company="Shri Padhmam" unit="Head Office" {...over} />);

const pick = (name: string, option: string) => {
  fireEvent.mouseDown(screen.getByRole("combobox", { name }));
  fireEvent.click(screen.getByRole("option", { name: option }));
};
const optionNames = (name: string) => {
  fireEvent.mouseDown(screen.getByRole("combobox", { name }));
  const names = within(screen.getByRole("listbox")).getAllByRole("option").map((o) => o.textContent);
  fireEvent.keyDown(screen.getByRole("combobox", { name }), { key: "Escape" });
  return names;
};
const button = (name: RegExp | string) => screen.getByRole("button", { name }) as HTMLButtonElement;
const select = (name: string, value: string) =>
  fireEvent.change(screen.getByRole("combobox", { name }) as HTMLSelectElement, { target: { value } });

describe("goods receipt form flow", () => {
  it("takes the vendor first, then only that vendor's orders, then the items by delivery date", () => {
    render_();
    expect(button("Save GRN").disabled).toBe(true);
    expect(button("Add Item").disabled).toBe(true);

    // Vendors come from the open orders; the PO No. is not a dropdown.
    expect(screen.queryByRole("combobox", { name: "PO No." })).toBeNull();
    expect(optionNames("Vendor")).toEqual(["Demo Supplier", "Other Supplier"]);
    pick("Vendor", "Demo Supplier");
    // The PO No. is filled in and read-only.
    const poNo = screen.getByPlaceholderText("Filled from the vendor") as HTMLInputElement;
    expect(poNo.value).toBe("HO-PO-26-00001");
    expect(poNo.disabled).toBe(true);
    expect(button("Add Item").disabled).toBe(false);

    fireEvent.click(button("Add Item"));
    // An empty row blocks another row and saving.
    expect(button("Add Item").disabled).toBe(true);
    expect(button("Save GRN").disabled).toBe(true);

    expect(optionNames("Item 1")).toEqual(["Liquitint Red (ITM0001)", "Liquitint Blue (ITM0002)"]);
    pick("Item 1", "Liquitint Red (ITM0001)");
    // Two delivery dates for this item; the one with a single date is picked automatically.
    const dates = Array.from((screen.getByRole("combobox", { name: "Delivery date 1" }) as HTMLSelectElement).options).map((o) => o.textContent);
    expect(dates).toEqual(["Select delivery date", "10-Dec-2026", "20-Dec-2026"]);
  });

  it("checks the received quantity against what is pending and shows short / excess", () => {
    render_({ initialPo: "po_1" });
    fireEvent.click(button("Add Item"));
    pick("Item 1", "Liquitint Blue (ITM0002)"); // one date only: chosen for the user
    expect((screen.getByRole("combobox", { name: "Delivery date 1" }) as HTMLSelectElement).value).toBe("2");

    const qty = screen.getByRole("textbox", { name: "Received quantity 1" });
    fireEvent.change(qty, { target: { value: "9" } });
    expect(within(screen.getByRole("alert")).getByText(/Exceeds the pending 5 KG/)).toBeTruthy();
    fireEvent.change(qty, { target: { value: "3" } });
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByText("Short 2")).toBeTruthy();
    // Purchase type is still to be chosen.
    expect(button("Save GRN").disabled).toBe(true);
    expect(screen.getByText(/Select Domestic or Imported/)).toBeTruthy();
    select("Purchase Type", "Domestic");
    expect(button("Save GRN").disabled).toBe(false);
  });

  it("lists each delivery date once across the rows", () => {
    render_({ initialPo: "po_1" });
    fireEvent.click(button("Add Item"));
    pick("Item 1", "Liquitint Red (ITM0001)");
    select("Delivery date 1", "0");
    fireEvent.change(screen.getByRole("textbox", { name: "Received quantity 1" }), { target: { value: "2" } });
    select("Purchase Type", "Domestic");

    fireEvent.click(button("Add Item"));
    // The 10-Dec schedule is taken: the second row can only choose the other date.
    pick("Item 2", "Liquitint Red (ITM0001)");
    expect((screen.getByRole("combobox", { name: "Delivery date 2" }) as HTMLSelectElement).value).toBe("1");
  });

  it("applies the freight, delivery and imported-material rules", () => {
    render_({ initialPo: "po_1" });
    fireEvent.click(button("Add Item"));
    pick("Item 1", "Liquitint Blue (ITM0002)");
    fireEvent.change(screen.getByRole("textbox", { name: "Received quantity 1" }), { target: { value: "1" } });

    // Supplier-paid freight needs its treatment; collection is for Godown only.
    expect((screen.getByRole("textbox", { name: "Collection charge" }) as HTMLInputElement).disabled).toBe(true);
    select("Delivery Type", "Godown");
    expect((screen.getByRole("textbox", { name: "Collection charge" }) as HTMLInputElement).disabled).toBe(false);
    select("Freight", "Paid");
    fireEvent.change(screen.getByRole("textbox", { name: "Freight amount" }), { target: { value: "50" } });
    select("Purchase Type", "Domestic");
    expect(screen.getByText(/supplier-paid freight is in the supplier invoice or absorbed/)).toBeTruthy();
    expect(button("Save GRN").disabled).toBe(true);
    select("Paid Freight Treatment", "Supplier absorbs freight");
    expect((screen.getByRole("textbox", { name: "Freight amount" }) as HTMLInputElement).value).toBe("");
    expect(button("Save GRN").disabled).toBe(false);

    // Imported material needs Duty and Cess.
    select("Purchase Type", "Imported");
    expect(button("Save GRN").disabled).toBe(true);
    fireEvent.change(screen.getByRole("textbox", { name: "Duty 1" }), { target: { value: "0" } });
    fireEvent.change(screen.getByRole("textbox", { name: "Cess 1" }), { target: { value: "0" } });
    expect(button("Save GRN").disabled).toBe(false);
  });

  it("shows the live landed cost with GST kept out", () => {
    render_({ initialPo: "po_1" });
    fireEvent.click(button("Add Item"));
    pick("Item 1", "Liquitint Blue (ITM0002)");
    fireEvent.change(screen.getByRole("textbox", { name: "Received quantity 1" }), { target: { value: "2" } });
    select("Freight", "To pay");
    fireEvent.change(screen.getByRole("textbox", { name: "Freight amount" }), { target: { value: "40" } });
    fireEvent.change(screen.getByRole("textbox", { name: "GST 1" }), { target: { value: "36" } });
    // 2 × 100 = 200 base, + 40 freight = 240 landed; the 36 GST is shown apart.
    expect(screen.getAllByText("₹240.00").length).toBeGreaterThan(0);
    expect(screen.getByText("₹36.00")).toBeTruthy();
  });
});

describe("editing a saved goods receipt", () => {
  const detail: GrnDetail = {
    publicId: "grn_1",
    qcStatus: "Pending",
    company: "Shri Padhmam",
    unit: "Head Office",
    no: "HO-GRN-26-00001",
    date: "2026-12-15",
    supplierId: "SUP0001",
    supplierName: "Demo Supplier",
    poPublicId: "po_1",
    poNo: "HO-PO-26-00001",
    poDate: "2026-12-01",
    documentNo: "INV-1",
    documentDate: "",
    gateNo: "",
    gateDate: "",
    boxCount: "",
    coaEnclosed: "",
    certificate: "",
    transporter: "",
    freight: "",
    freightBilled: "",
    freightAmount: 0,
    delivery: "",
    collection: 0,
    handling: 0,
    lrNo: "",
    lrDate: "",
    lrDetails: "",
    purchaseType: "Domestic",
    lines: [
      {
        poLine: 0, item: "ITM0001", name: "Liquitint Red", sap: "", uom: "KG", delivery: "2026-12-10", ordered: 10, pending: 10,
        received: 4, batch: "B-1", mfg: "", expiry: "", rate: 100, duty: 0, cess: 0, gst: 0,
        landed: { base: 400, duty: 0, cess: 0, gst: 0, freight: 0, collection: 0, handling: 0, total: 400, unit: 100 },
      },
    ],
    totals: { base: 400, duty: 0, cess: 0, gst: 0, freight: 0, collection: 0, handling: 0, total: 400 },
    history: [],
    version: "v1",
  };

  it("keeps the vendor, order and items fixed but lets the quantity be corrected", () => {
    render_({ detail });
    expect(screen.queryByRole("combobox", { name: "Vendor" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Add Item" })).toBeNull();
    expect((screen.getByDisplayValue("Demo Supplier") as HTMLInputElement).disabled).toBe(true);
    const qty = screen.getByRole("textbox", { name: "Received quantity 1" }) as HTMLInputElement;
    expect(qty.value).toBe("4");
    // The order has 10 outstanding once this receipt's own 4 are not counted.
    fireEvent.change(qty, { target: { value: "11" } });
    expect(button("Save Changes").disabled).toBe(true);
    fireEvent.change(qty, { target: { value: "10" } });
    expect(button("Save Changes").disabled).toBe(false);
  });
});
