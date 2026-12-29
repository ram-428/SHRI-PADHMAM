import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { ContractorForm, type ContractorInitial } from "@/features/delivery-challan/components/contractor-form";
import type { ContractorContext } from "@/features/delivery-challan/definitions";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));
vi.mock("@/features/delivery-challan/actions", () => ({ saveContractorDcAction: vi.fn() }));

beforeAll(() => {
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(cleanup);

const context: ContractorContext = {
  contractors: [],
  transports: [],
  outputs: [],
  indents: ["HO-CI-26-00001", "HO-CI-26-00002", "HO-CI-26-00003"],
  indentMaterials: {
    "HO-CI-26-00001": [
      { item: "ITM0028", name: "Base Resin", uom: "KG", available: 120, decimals: 3 },
      { item: "ITM0029", name: "Pigment Red", uom: "KG", available: 5.5, decimals: 3 },
    ],
    "HO-CI-26-00002": [{ item: "ITM0030", name: "Solvent", uom: "L", available: 40, decimals: 0 }],
    "HO-CI-26-00003": [],
  },
};

const indent = () => screen.getByRole("combobox", { name: "Customer Indent" }) as HTMLSelectElement;
const card = () => screen.getByText("Raw material dispatch").closest("div")!.parentElement!;

describe("contractor returnable DC raw materials", () => {
  it("loads one read-only row per raw material of the indent's BOM, with stock and an issue quantity", () => {
    render(<ContractorForm context={context} initial={null} today="2026-12-29" />);
    expect(within(card()).getByText(/Select the Customer Indent to load the raw materials/)).toBeTruthy();

    fireEvent.change(indent(), { target: { value: "HO-CI-26-00001" } });
    expect(within(card()).getByText("Base Resin")).toBeTruthy();
    expect(within(card()).getByText("Pigment Red")).toBeTruthy();
    expect(within(card()).getByText("120 KG")).toBeTruthy();
    expect(within(card()).getByText("5.5 KG")).toBeTruthy();
    // Plain text, not a dropdown, and no way to add or remove rows.
    expect(within(card()).queryAllByRole("combobox")).toHaveLength(0);
    expect(screen.queryByRole("button", { name: /Add Raw Material/ })).toBeNull();
    expect(within(card()).queryAllByRole("button")).toHaveLength(0);
    expect(screen.getByRole("textbox", { name: "Issue quantity Base Resin" })).toBeTruthy();
  });

  it("refreshes the rows when the indent changes and warns when a BOM has no raw materials", () => {
    render(<ContractorForm context={context} initial={null} today="2026-12-29" />);
    fireEvent.change(indent(), { target: { value: "HO-CI-26-00001" } });
    fireEvent.change(screen.getByRole("textbox", { name: "Issue quantity Pigment Red" }), { target: { value: "2" } });
    fireEvent.change(indent(), { target: { value: "HO-CI-26-00002" } });
    expect(within(card()).queryByText("Base Resin")).toBeNull();
    expect(within(card()).getByText("Solvent")).toBeTruthy();
    fireEvent.change(indent(), { target: { value: "HO-CI-26-00003" } });
    expect(within(card()).getByText(/BOM of this Customer Indent has no raw materials/)).toBeTruthy();
  });

  it("stops an issue quantity above the stock", () => {
    render(<ContractorForm context={context} initial={null} today="2026-12-29" />);
    fireEvent.change(indent(), { target: { value: "HO-CI-26-00001" } });
    fireEvent.change(screen.getByRole("textbox", { name: "Issue quantity Pigment Red" }), { target: { value: "6" } });
    expect(within(card()).getByText("Pigment Red: only 5.5 KG is in stock.")).toBeTruthy();
  });

  it("opens a saved draft with its quantities against the BOM's materials", () => {
    const initial: ContractorInitial = {
      publicId: "rdc_1", version: "v", no: "HO-RDC-26-00001", date: "2026-12-28", dueDate: "2026-12-30", contractorId: "",
      indentNo: "HO-CI-26-00001", workOrder: "", purpose: "Job work", operation: "Moulding", wastage: 0, transporterId: "",
      transporter: "", truck: "", remarks: "", instructions: "", lines: [{ item: "ITM0029", qty: 2.5 }], outputItem: "", expected: 0,
    };
    render(<ContractorForm context={context} initial={initial} today="2026-12-29" />);
    expect((screen.getByRole("textbox", { name: "Issue quantity Pigment Red" }) as HTMLInputElement).value).toBe("2.5");
    expect((screen.getByRole("textbox", { name: "Issue quantity Base Resin" }) as HTMLInputElement).value).toBe("");
  });
});
