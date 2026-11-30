import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { MasterWorkspace } from "@/features/masters/components/master-workspace";
import { SearchSelect } from "@/features/masters/components/search-select";
import type { MasterLookups } from "@/features/masters/definitions";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));
vi.mock("@/features/masters/actions", () => ({ saveMasterAction: vi.fn(), deleteMasterAction: vi.fn() }));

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
  characteristics: [],
  items: [
    { id: "ITM0039", name: "New RM", type: "Raw Material", uom: "kg", active: true },
    { id: "ITM0037", name: "Drive Belt", type: "Spare Parts", uom: "No", active: true },
  ],
  suppliers: [],
};

describe("master form fixes", () => {
  it("1. scrolling the dropdown list does not jump back to the highlighted option", () => {
    const states = ["Andhra Pradesh", "Assam", "Bihar", "Goa", "Kerala", "Tamil Nadu"].map((s) => ({ value: s, label: s }));
    render(
      <div role="dialog">
        <SearchSelect value="Tamil Nadu" options={states} onChange={() => undefined} ariaLabel="State" />
      </div>,
    );
    fireEvent.mouseDown(screen.getByRole("combobox", { name: "State" }));
    const calls = scrollIntoView.mock.calls.length;
    fireEvent.scroll(screen.getByRole("listbox"));
    fireEvent.scroll(screen.getByRole("listbox"));
    expect(scrollIntoView.mock.calls.length).toBe(calls);
  });

  it("2. supplier address headings are full-width rows, not inside a field cell", () => {
    render(<MasterWorkspace slug="suppliers" records={[]} lookups={lookups} canCreate canEdit canDelete />);
    fireEvent.click(screen.getByRole("button", { name: /Add New/ }));
    for (const title of ["Corporate Address", "Factory Address"]) {
      const heading = within(screen.getByRole("dialog")).getByText(title);
      expect(heading.className).toMatch(/col-span-full/);
      expect(heading.parentElement?.className).toMatch(/grid/); // a direct grid row
    }
  });

  it("3. phone fields keep only digits (optional +) and at most 15 digits", () => {
    render(<MasterWorkspace slug="suppliers" records={[]} lookups={lookups} canCreate canEdit canDelete />);
    fireEvent.click(screen.getByRole("button", { name: /Add New/ }));
    const phone = within(screen.getByRole("dialog")).getAllByPlaceholderText(/10–15 digits/)[0] as HTMLInputElement;
    fireEvent.change(phone, { target: { value: "+91 98765-43210 99999" } });
    expect(phone.value).toBe("+919876543210999");
  });

  it("4. Item list follows the category's QC setting and says so", () => {
    render(<MasterWorkspace slug="item-characteristics" records={[]} lookups={lookups} canCreate canEdit canDelete />);
    fireEvent.click(screen.getByRole("button", { name: /Add New/ }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText(/QC Characteristics Applicable = Yes/)).toBeTruthy();
    fireEvent.mouseDown(within(dialog).getByRole("combobox", { name: "Item" }));
    const names = screen.getAllByRole("option").map((o) => o.textContent);
    expect(names).toContain("New RM");
    expect(names).not.toContain("Drive Belt");
  });
});
