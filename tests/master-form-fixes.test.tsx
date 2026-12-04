import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { MasterWorkspace } from "@/features/masters/components/master-workspace";
import { SearchSelect } from "@/features/masters/components/search-select";
import type { MasterLookups } from "@/features/masters/definitions";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));
vi.mock("@/features/masters/actions", () => ({
  saveMasterAction: vi.fn(),
  deleteMasterAction: vi.fn(),
}));

const scrollIntoView = vi.fn();
beforeAll(() => {
  Element.prototype.scrollIntoView = scrollIntoView;
});
afterEach(cleanup);

const lookups: MasterLookups = {
  company: null,
  branches: [],
  uoms: [{ id: "UOM0001", name: "Kilogram", symbol: "kg", decimals: 3, active: true }],
  itemCategories: [
    { id: "IC0001", name: "Raw Material", qcCharacteristics: true, active: true },
    { id: "IC0006", name: "Spare Parts", qcCharacteristics: false, active: true },
  ],
  productCategories: [],
  equipmentCategories: [],
  characteristics: [],
  items: [
    { id: "ITM0039", name: "New RM", type: "Raw Material", uom: "kg", active: true },
    { id: "ITM0037", name: "Drive Belt", type: "Spare Parts", uom: "No", active: true },
  ],
  suppliers: [],
};

describe("master form fixes", () => {
  it("1. scrolling the dropdown list does not jump back to the highlighted option", () => {
    const states = ["Andhra Pradesh", "Assam", "Bihar", "Goa", "Kerala", "Tamil Nadu"].map((s) => ({
      value: s,
      label: s,
    }));
    render(
      <div role="dialog">
        <SearchSelect
          value="Tamil Nadu"
          options={states}
          onChange={() => undefined}
          ariaLabel="State"
        />
      </div>,
    );
    fireEvent.mouseDown(screen.getByRole("combobox", { name: "State" }));
    const calls = scrollIntoView.mock.calls.length;
    fireEvent.scroll(screen.getByRole("listbox"));
    fireEvent.scroll(screen.getByRole("listbox"));
    expect(scrollIntoView.mock.calls.length).toBe(calls);
  });

  it("2. supplier address headings are full-width rows, not inside a field cell", () => {
    render(
      <MasterWorkspace
        slug="suppliers"
        records={[]}
        lookups={lookups}
        canCreate
        canEdit
        canDelete
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /Add New/ }));
    for (const title of ["Corporate Address", "Factory Address"]) {
      const heading = within(screen.getByRole("dialog")).getByText(title);
      expect(heading.className).toMatch(/col-span-full/);
      expect(heading.parentElement?.className).toMatch(/grid/); // a direct grid row
    }
  });

  it("3. phone fields keep only digits (optional +) and at most 15 digits", () => {
    render(
      <MasterWorkspace
        slug="suppliers"
        records={[]}
        lookups={lookups}
        canCreate
        canEdit
        canDelete
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /Add New/ }));
    const phone = within(screen.getByRole("dialog")).getAllByPlaceholderText(
      /10–15 digits/,
    )[0] as HTMLInputElement;
    fireEvent.change(phone, { target: { value: "+91 98765-43210 99999" } });
    expect(phone.value).toBe("+919876543210999");
  });

  it("4. Item list follows the category's QC setting and says so", () => {
    render(
      <MasterWorkspace
        slug="item-characteristics"
        records={[]}
        lookups={lookups}
        canCreate
        canEdit
        canDelete
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /Add New/ }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText(/QC Characteristics Applicable = Yes/)).toBeTruthy();
    fireEvent.mouseDown(within(dialog).getByRole("combobox", { name: "Item" }));
    const names = screen.getAllByRole("option").map((o) => o.textContent);
    expect(names).toContain("New RM");
    expect(names).not.toContain("Drive Belt");
  });

  it("equipment notes sit in the same row as Equipment Type", () => {
    const { unmount } = render(
      <MasterWorkspace
        slug="machines"
        records={[]}
        lookups={lookups}
        canCreate
        canEdit
        canDelete
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /Add New/ }));
    const notes = within(screen.getByRole("dialog")).getByPlaceholderText(/Equipment Description/);
    // Spans two of the three columns, so it shares the row with Equipment Type (one column).
    expect(notes.closest("div[class*='col-span']")?.className).toMatch(/lg:col-span-2/);
    expect(notes.closest("div[class*='col-span']")?.className).not.toMatch(/lg:col-span-3/);
    unmount();
  });

  it("equipment tabs (schedules, components, dependencies) show in View only, not in Add or Edit", () => {
    const machine = {
      id: "EQ0001",
      name: "Mixer 1",
      category: "Mixer",
      active: true,
      maintenanceSchedules: [],
      components: [],
      sectionDependencies: [],
    };
    render(
      <MasterWorkspace
        slug="machines"
        records={[machine]}
        lookups={lookups}
        canCreate
        canEdit
        canDelete
      />,
    );
    const tabs = () => screen.queryByRole("tab", { name: "Maintenance Schedules" });

    fireEvent.click(screen.getByRole("button", { name: /Add New/ }));
    expect(tabs()).toBeNull(); // Add
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

    fireEvent.click(screen.getByRole("button", { name: "Edit Machine / Equipment Master EQ0001" }));
    expect(tabs()).toBeNull(); // Edit
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

    fireEvent.click(screen.getByRole("button", { name: "View Machine / Equipment Master EQ0001" }));
    expect(tabs()).not.toBeNull(); // View
    expect(screen.getByRole("tab", { name: "Components" })).toBeTruthy();
    // Switching from View to Edit hides them again.
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    expect(tabs()).toBeNull();
  });

  it("View popups show plain text (no input boxes); Edit still shows inputs", () => {
    const lk: MasterLookups = {
      ...lookups,
      uoms: [{ id: "UOM0001", name: "Kilogram", symbol: "kg", decimals: 3, active: true }],
      itemCategories: [
        { id: "IC0001", name: "Raw Material", qcCharacteristics: true, active: true },
      ],
      items: [
        {
          id: "ITM0027",
          name: "Floor Cleaner Bulk",
          type: "Semi-Finished Goods",
          uom: "kg",
          active: true,
        },
        { id: "ITM0029", name: "Floral Fragrance", type: "Raw Material", uom: "kg", active: true },
      ],
    };
    const bom = {
      id: "BOM0002",
      type: "Semi-Finished Goods",
      parent: "ITM0027",
      qty: "500",
      active: true,
      lines: [{ item: "ITM0029", qty: "5" }],
    };
    render(
      <MasterWorkspace slug="boms" records={[bom]} lookups={lk} canCreate canEdit canDelete />,
    );

    fireEvent.click(screen.getByRole("button", { name: "View BOM Master BOM0002" }));
    const view = screen.getByRole("dialog");
    expect(within(view).queryAllByRole("textbox")).toHaveLength(0);
    expect(within(view).queryAllByRole("combobox")).toHaveLength(0);
    expect(within(view).queryAllByRole("spinbutton")).toHaveLength(0);
    expect(within(view).getByText("Floor Cleaner Bulk")).toBeTruthy(); // product, as text
    expect(within(view).getByText("500 kg")).toBeTruthy(); // quantity with its UOM
    expect(within(view).getByText("Floral Fragrance")).toBeTruthy(); // component row, as text
    expect(within(view).getByText("5")).toBeTruthy(); // component quantity, as text
    expect(within(view).queryByText("*")).toBeNull(); // no "required" asterisks while viewing
    // Viewed fields are plain text (no boxes); the field names are shown in the accent colour.
    expect(screen.getByRole("dialog").querySelector("[class*='bg-primary/5']")).toBeNull();
    const accent = Array.from(screen.getByRole("dialog").querySelectorAll("div")).find((d) =>
      d.className.includes("[&_label]:text-primary"),
    );
    expect(accent?.textContent).toContain("Master Code");

    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    expect(within(screen.getByRole("dialog")).queryAllByRole("combobox").length).toBeGreaterThan(0);
    expect(within(screen.getByRole("dialog")).queryAllByRole("spinbutton").length).toBeGreaterThan(
      0,
    );
    expect(screen.getByRole("dialog").querySelector("[class*='bg-primary/5']")).toBeNull(); // no boxes while editing
  });

  const customerRecord = {
    id: "CUS0007",
    name: "Acme Retail",
    contact: "Priya",
    phone: "9876543210",
    email: "",
    gst: "",
    contractStart: "2026-01-01",
    contractEnd: "2026-12-31",
    address1: "12 Main Road",
    city: "Chennai",
    state: "Tamil Nadu",
    pincode: "600001",
    country: "India",
    warehouses: [
      {
        name: "WH North",
        address1: "Plot 5",
        city: "Hosur",
        state: "Tamil Nadu",
        pincode: "635109",
      },
    ],
    active: true,
  };
  const renderCustomers = (records: unknown[] = []) =>
    render(
      <MasterWorkspace
        slug="customers"
        records={records as never}
        lookups={lookups}
        canCreate
        canEdit
        canDelete
      />,
    );

  it("customer form has one Address block (no Billing / Shipping) and Status under the contract dates", () => {
    renderCustomers();
    fireEvent.click(screen.getByRole("button", { name: /Add New/ }));
    const dialog = within(screen.getByRole("dialog"));
    const heading = dialog.getAllByText("Address").find((e) => e.tagName === "H3");
    expect(heading?.className).toMatch(/col-span-full/);
    expect(dialog.queryByText(/Billing/)).toBeNull();
    expect(dialog.queryByText(/Shipping/)).toBeNull();
    // Contact Number allows 10 digits only.
    const phone = dialog.getByPlaceholderText(/10-digit number/) as HTMLInputElement;
    fireEvent.change(phone, { target: { value: "98765-43210 99" } });
    expect(phone.value).toBe("9876543210");
    // Order: GST Number, Contract Valid From, Contract Valid Until, Status, then the address.
    const order = [
      "GST Number",
      "Contract Valid From",
      "Contract Valid Until",
      "Status",
      "Address Line 1",
    ];
    const labels = Array.from(screen.getByRole("dialog").querySelectorAll("label")).map(
      (l) => l.textContent ?? "",
    );
    const at = order.map((o) => labels.findIndex((l) => l.startsWith(o)));
    expect(at.every((i) => i >= 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
  });

  it("warehouse details are shown when viewing a customer, and only the Warehouse Name is mandatory", () => {
    renderCustomers([customerRecord]);
    fireEvent.click(screen.getByRole("button", { name: "View Customer Master CUS0007" }));
    const view = within(screen.getByRole("dialog"));
    expect(view.getByText("Warehouses")).toBeTruthy();
    expect(view.getByText("Warehouses").querySelector("svg")).toBeTruthy(); // section header has an icon
    expect(view.getByText("WH North")).toBeTruthy();
    expect(view.getByText("Hosur")).toBeTruthy();
    expect(view.getByText("635109")).toBeTruthy();
    // The address is one line, and each field name has an icon.
    expect(view.getByText("12 Main Road, Chennai, Tamil Nadu - 600001, India")).toBeTruthy();
    expect(view.queryByText("Address Line 1")).toBeNull();
    for (const name of [
      "Master Code",
      "Company Name",
      "Contact Number",
      "Email Address",
      "Status",
      "Address",
    ]) {
      const label = view.getAllByText(name).find((e) => e.tagName === "LABEL");
      expect(label?.querySelector("svg"), name).toBeTruthy();
    }
    // Dates are shown as DD-MM-YYYY.
    expect(view.getByText("01-01-2026")).toBeTruthy();
    expect(view.getByText("31-12-2026")).toBeTruthy();
    expect(screen.getByRole("dialog").querySelector("[class*='bg-primary/5']")).toBeNull();
    expect(view.getByText("Company Name").closest("div[class*='text-primary']")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    const edit = within(screen.getByRole("dialog"));
    // Only Warehouse Name carries the required asterisk inside the warehouse entry.
    const entry = edit.getByText("Warehouse Name", { selector: "label" }).closest("section")!;
    expect(within(entry as HTMLElement).getAllByText("*")).toHaveLength(1);
    // Adding with only a name works.
    fireEvent.change(within(entry as HTMLElement).getAllByRole("textbox")[0]!, {
      target: { value: "WH South" },
    });
    fireEvent.click(within(entry as HTMLElement).getByRole("button", { name: /Add Warehouse/ }));
    expect(within(entry as HTMLElement).getByText("WH South")).toBeTruthy();
  });
});
