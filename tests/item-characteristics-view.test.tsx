import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { MasterWorkspace } from "@/features/masters/components/master-workspace";
import type { MasterLookups } from "@/features/masters/definitions";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));
vi.mock("@/features/masters/actions", () => ({ saveMasterAction: vi.fn(), deleteMasterAction: vi.fn() }));

const lookups: MasterLookups = {
  company: { id: "SPM", name: "Shri Padhmam" },
  branches: [],
  uoms: [{ id: "UOM0001", name: "Kilogram", symbol: "kg", decimals: 3, active: true }],
  itemCategories: [{ id: "IC0001", name: "Raw Material", qcCharacteristics: true, active: true }],
  productCategories: [],
  equipmentCategories: [],
  characteristics: [],
  items: [],
  suppliers: [],
};
const records = [
  { id: "ITM0029", name: "Floral Fragrance", type: "Raw Material", uom: "kg", active: true },
  { id: "ITM0028", name: "Caustic Soda", type: "Raw Material", uom: "kg", active: true },
];
const mapped = {
  ITM0029: {
    mappingId: "ICM0001",
    specifications: [
      { characteristicId: "CH0001", characteristic: "APPEARANCE COLOUR", standard: "Colorless to Pale yellow" },
      { characteristicId: "CH0003", characteristic: "SPECIFIC GRAVITY @25°C", standard: "0.9800 – 0.9900" },
    ],
  },
};

describe("Item Master view", () => {
  afterEach(cleanup);

  it("shows the item's mapped characteristics read-only", () => {
    render(<MasterWorkspace slug="items" records={records} lookups={lookups} canCreate canEdit canDelete itemCharacteristics={mapped} />);
    fireEvent.click(screen.getByRole("button", { name: "View Item Master ITM0029" }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText(/From Item Characteristics Mapping ICM0001/)).toBeTruthy();
    expect(within(dialog).getByText("APPEARANCE COLOUR")).toBeTruthy();
    expect(within(dialog).getByText("0.9800 – 0.9900")).toBeTruthy();
    expect(within(dialog).queryByRole("button", { name: /Map Characteristic/ })).toBeNull();
  });

  it("shows no characteristics section when the item has no mapping", () => {
    render(<MasterWorkspace slug="items" records={records} lookups={lookups} canCreate canEdit canDelete itemCharacteristics={mapped} />);
    fireEvent.click(screen.getByRole("button", { name: "View Item Master ITM0028" }));
    expect(within(screen.getByRole("dialog")).queryByText(/Item Characteristics Mapping ICM/)).toBeNull();
  });
});
