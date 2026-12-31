import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { PackingForm } from "@/features/delivery-challan/components/packing-form";
import type { PackingContext } from "@/features/delivery-challan/definitions";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));
vi.mock("@/features/delivery-challan/actions", () => ({ savePackingListAction: vi.fn() }));

beforeAll(() => {
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(cleanup);

const product = (id: string, name: string) => ({ id, name, uom: "No.", unitsPerBox: 12 });
const context: PackingContext = {
  customers: [{ id: "CUS1", name: "Banu", address: "Chennai", gst: "", warehouses: [] }],
  products: [product("P1", "Jasmine Floor Cleaner 1 L"), product("P2", "Lemon Dish Wash Liquid 500 ML"), product("P3", "Aloe Vera Hand Wash 250 ML")],
  indents: [
    { no: "CI-1", customerId: "CUS1", skus: ["P1", "P2"] },
    { no: "CI-2", customerId: "CUS1", skus: ["P3"] },
  ],
  transports: [],
};

const productBox = () => screen.getByRole("combobox", { name: "Product" }) as HTMLInputElement;
const optionsOf = () => {
  fireEvent.mouseDown(productBox());
  const names = within(screen.getByRole("listbox")).getAllByRole("option").map((o) => o.textContent);
  fireEvent.keyDown(productBox(), { key: "Escape" });
  return names;
};
const chooseCustomer = () => {
  fireEvent.mouseDown(screen.getByRole("combobox", { name: "Customer" }));
  fireEvent.click(within(screen.getByRole("listbox")).getByRole("option", { name: "Banu" }));
};

describe("packing list products follow the Customer Indent", () => {
  it("offers every finished product until an indent is chosen, then only those on it", () => {
    render(<PackingForm context={context} initial={null} today="2026-12-31" />);
    chooseCustomer();
    expect(optionsOf()).toHaveLength(3);

    fireEvent.change(screen.getByRole("combobox", { name: "Customer Indent" }), { target: { value: "CI-1" } });
    expect(optionsOf()).toEqual(["Jasmine Floor Cleaner 1 L", "Lemon Dish Wash Liquid 500 ML"]);

    // Another indent refreshes the list.
    fireEvent.change(screen.getByRole("combobox", { name: "Customer Indent" }), { target: { value: "CI-2" } });
    expect(optionsOf()).toEqual(["Aloe Vera Hand Wash 250 ML"]);
  });

  it("clears a chosen product that is not on the newly chosen indent", () => {
    render(<PackingForm context={context} initial={null} today="2026-12-31" />);
    chooseCustomer();
    fireEvent.change(screen.getByRole("combobox", { name: "Customer Indent" }), { target: { value: "CI-1" } });
    fireEvent.mouseDown(productBox());
    fireEvent.click(within(screen.getByRole("listbox")).getByRole("option", { name: "Lemon Dish Wash Liquid 500 ML" }));
    expect(productBox().value).toBe("Lemon Dish Wash Liquid 500 ML");

    fireEvent.change(screen.getByRole("combobox", { name: "Customer Indent" }), { target: { value: "CI-2" } });
    expect(productBox().value).toBe("");
  });
});
