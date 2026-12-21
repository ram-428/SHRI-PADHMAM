import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { PurchaseOrderForm } from "@/features/purchase-orders/components/purchase-order-form";
import type { PoContext, PoParty } from "@/features/purchase-orders/definitions";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));
vi.mock("@/features/purchase-orders/actions", () => ({
  savePurchaseOrderAction: vi.fn(),
}));

beforeAll(() => {
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(cleanup);

const party = (key: string, name: string): PoParty => ({
  key,
  name,
  address: "SIPCOT",
  city: "Hosur",
  state: "Tamil Nadu",
  pin: "635126",
  country: "India",
  gst: "",
  phone: "",
  email: "",
});
const item = (code: string, name: string, moq: number) => ({
  item: code,
  name,
  sap: "",
  specs: [],
  uom: "KG",
  decimals: 3,
  lead: 5,
  moq,
  price: "25",
  effectiveFrom: "",
  priceHistory: [],
});
const context: PoContext = {
  issuer: party("company", "Shri Padhmam Mfg"),
  suppliers: [
    {
      id: "SUP0001",
      party: party("SUP0001", "Demo Supplier"),
      paymentTerm: { title: "Credit Days", text: "30 Days" },
      terms: [],
      items: [item("ITM0001", "Liquitint Red", 50), item("ITM0002", "Liquitint Blue", 0)],
    },
  ],
  billTo: [party("company", "Shri Padhmam Mfg")],
  shipTo: { Company: [party("company", "Shri Padhmam Mfg")], Subcontractor: [] },
  defaultParty: "company",
  author: { name: "Ravi", email: "ravi@x.com", phone: "" },
};

const pick = (name: string, option: string) => {
  fireEvent.mouseDown(screen.getByRole("combobox", { name }));
  fireEvent.click(screen.getByRole("option", { name: option }));
};
const optionNames = (name: string) => {
  fireEvent.mouseDown(screen.getByRole("combobox", { name }));
  const names = within(screen.getByRole("listbox"))
    .getAllByRole("option")
    .map((o) => o.textContent);
  fireEvent.keyDown(screen.getByRole("combobox", { name }), { key: "Escape" });
  return names;
};
const button = (name: RegExp | string) => screen.getByRole("button", { name }) as HTMLButtonElement;

describe("purchase order product rows", () => {
  it("checks the quantity, blocks saving until it is valid, and lists each product once", () => {
    render(<PurchaseOrderForm context={context} detail={null} today="2026-12-21" />);
    pick("Supplier", "Demo Supplier");

    fireEvent.click(button("Add Product"));
    // The new row is empty, so another product cannot be added yet and nothing can be saved.
    expect(button("Add Product").disabled).toBe(true);
    expect(button("Save Draft").disabled).toBe(true);
    expect(button("Submit for Approval").disabled).toBe(true);

    pick("Item 1", "Liquitint Red");
    // MOQ 50: a smaller quantity is flagged as soon as it is typed.
    const qty = screen.getByRole("textbox", { name: "Quantity 1" });
    expect(screen.queryByRole("alert")).toBeNull();
    fireEvent.change(qty, { target: { value: "15" } });
    expect(within(screen.getByRole("alert")).getByText(/below the Minimum Order Quantity \(MOQ\) of 50 KG/)).toBeTruthy();
    expect(button("Add Product").disabled).toBe(true);
    expect(button("Submit for Approval").disabled).toBe(true);

    fireEvent.change(qty, { target: { value: "60" } });
    expect(screen.queryByRole("alert")).toBeNull();
    expect(button("Add Product").disabled).toBe(false);
    expect(button("Save Draft").disabled).toBe(false);
    expect(button("Submit for Approval").disabled).toBe(false);

    // The product already on the order is not offered on the next row.
    fireEvent.click(button("Add Product"));
    expect(optionNames("Item 2")).toEqual(["Liquitint Blue"]);
    // Its own row still shows it (so it can be changed), along with products not yet on the order.
    expect(optionNames("Item 1")).toEqual(["Liquitint Red", "Liquitint Blue"]);
    pick("Item 2", "Liquitint Blue");
    fireEvent.change(screen.getByRole("textbox", { name: "Quantity 2" }), { target: { value: "1" } });
    // Every product is on the order now.
    expect(button("Add Product").disabled).toBe(true);
    expect(screen.getByText(/Every product of this supplier is already on the order/)).toBeTruthy();
  });
});
