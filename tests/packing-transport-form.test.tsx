import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { PackingForm } from "@/features/delivery-challan/components/packing-form";
import type { PackingContext } from "@/features/delivery-challan/definitions";

const save = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));
vi.mock("@/features/delivery-challan/actions", () => ({ savePackingListAction: (i: unknown) => save(i) }));

beforeAll(() => {
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => {
  cleanup();
  save.mockReset();
});

const context: PackingContext = {
  customers: [],
  products: [],
  indents: [],
  transports: [
    { id: "TRN0001", active: true, transporter: "Sri Balaji Transport", truck: "TN 22 AB 4567", driver: "Kumar", mobile: "9000000002" },
    { id: "TRN0002", active: true, transporter: "Sri Balaji Transport", truck: "TN 10 CD 1111", driver: "Ravi", mobile: "9000000003" },
    { id: "TRN0003", active: true, transporter: "National Road", truck: "KA 01 XY 9999", driver: "Mohan", mobile: "9000000004" },
    { id: "TRN0004", active: false, transporter: "Closed Carrier", truck: "TN 01 AA 0001", driver: "Old", mobile: "9000000005" },
  ],
};

const input = (name: string) => screen.getByRole("textbox", { name }) as HTMLInputElement;

describe("packing list transportation details", () => {
  it("offers the Transporter Master as a dropdown and fills the details read-only", () => {
    render(<PackingForm context={context} initial={null} today="2026-12-29" />);
    const select = screen.getByRole("combobox", { name: "Transporter Name" }) as HTMLSelectElement;
    const options = [...select.options].map((o) => o.textContent);
    // Same name on two trucks is told apart by the truck; inactive transporters are not offered.
    expect(options).toEqual([
      "Select transporter",
      "Sri Balaji Transport — TN 22 AB 4567",
      "Sri Balaji Transport — TN 10 CD 1111",
      "National Road",
    ]);
    expect(input("Truck No.").value).toBe("");

    fireEvent.change(select, { target: { value: "TRN0003" } });
    expect(input("Truck No.").value).toBe("KA 01 XY 9999");
    expect(input("Driver's Name").value).toBe("Mohan");
    expect(input("Driver's Mobile No.").value).toBe("9000000004");
    for (const n of ["Truck No.", "Driver's Name", "Driver's Mobile No."]) expect(input(n).readOnly).toBe(true);
  });

  it("unlocks the details with the Edit icon, says they go to the master, and resets on another transporter", () => {
    render(<PackingForm context={context} initial={null} today="2026-12-29" />);
    const edit = screen.getByRole("button", { name: "Edit transportation details" }) as HTMLButtonElement;
    expect(edit.disabled).toBe(true);

    fireEvent.change(screen.getByRole("combobox", { name: "Transporter Name" }), { target: { value: "TRN0001" } });
    expect(edit.disabled).toBe(false);
    fireEvent.click(edit);
    expect(input("Truck No.").readOnly).toBe(false);
    fireEvent.change(input("Driver's Name"), { target: { value: "New Driver" } });
    fireEvent.change(input("Driver's Mobile No."), { target: { value: "98a76-54321 0" } });
    expect(input("Driver's Mobile No.").value).toBe("9876543210");
    expect(screen.getByText(/saved to the Transporter Master/)).toBeTruthy();

    fireEvent.change(screen.getByRole("combobox", { name: "Transporter Name" }), { target: { value: "TRN0003" } });
    expect(input("Driver's Name").value).toBe("Mohan");
    expect(input("Truck No.").readOnly).toBe(true);
    expect(screen.queryByText(/saved to the Transporter Master/)).toBeNull();
  });

  it("shows a saved list's own details, matched to the master", () => {
    render(
      <PackingForm
        context={context}
        today="2026-12-29"
        initial={{
          publicId: "pl_1", version: "v", no: "HO-PL-26-00001", date: "2026-12-28", customerId: "", warehouse: "",
          indentNo: "", gst: "", invoiceNo: "", invoiceDate: "", transporterId: "",
          transporter: "National Road", truck: "KA 01 XY 9999", driver: "Mohan", mobile: "9000000004", rows: [],
        }}
      />,
    );
    expect((screen.getByRole("combobox", { name: "Transporter Name" }) as HTMLSelectElement).value).toBe("TRN0003");
    expect(input("Driver's Name").readOnly).toBe(true);
  });
});
