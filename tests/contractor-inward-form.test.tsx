import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { InwardForm } from "@/features/delivery-challan/components/inward-form";
import type { InwardDc } from "@/features/delivery-challan/definitions";

const save = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));
vi.mock("@/features/delivery-challan/actions", () => ({ saveInwardAction: (i: unknown) => save(i) }));

beforeAll(() => {
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => {
  cleanup();
  save.mockReset();
});

const dc = (over: Partial<InwardDc>): InwardDc => ({
  publicId: "rdc_1",
  no: "HO-RDC-26-00001",
  date: "2026-12-28",
  contractorId: "SUP0001",
  contractorName: "ABC Engineering Works",
  indentNo: "IND-1",
  workOrder: "WO-77",
  operation: "Cutting and Machining",
  wastage: 0,
  output: { name: "Machined Component", uom: "PCS", expected: 1000, accepted: 400, inInspection: 200 },
  lines: [{ lotId: "g1:0", item: "ITM1", grnNo: "GRN-1", name: "Metal Rod", uom: "PCS", issued: 1000, open: 300 }],
  ...over,
});
const challans: InwardDc[] = [
  dc({}),
  dc({ publicId: "rdc_2", no: "HO-RDC-26-00002", indentNo: "IND-2", workOrder: "", operation: "Moulding", contractorId: "SUP0002", contractorName: "Zed Works" }),
  dc({ publicId: "rdc_3", no: "HO-RDC-26-00003", indentNo: "IND-1", operation: "Polishing", workOrder: "WO-78" }),
];

const select = (name: string) => screen.getByRole("combobox", { name }) as HTMLSelectElement;
const render_ = (dcId = "") => render(<InwardForm challans={challans} initial={null} today="2026-12-30" dcId={dcId} />);

describe("contractor material inward form", () => {
  it("has the reference sections and columns once a Returnable DC is chosen", () => {
    render_("rdc_1");
    for (const t of ["Challan information", "DC Items", "Semi-finished goods receipt", "Raw material reconciliation", "Inward / reconciliation remarks"])
      expect(screen.getByText(t, { selector: "h2" })).toBeTruthy();
    for (const l of ["DC Number", "Customer Indent", "Work Order", "Inward Date", "Contractor Name", "Returnable DC"])
      expect(screen.getAllByText(l).length).toBeGreaterThan(0);
    const headers = screen.getAllByRole("columnheader").map((h) => h.textContent?.trim().toLowerCase());
    expect(headers).toEqual([
      "raw material", "issued qty",
      "semi-finished product", "uom", "expected", "qc accepted", "in inspection", "receipt qty", "pending after receipt",
      "raw material", "uom", "available at contractor", "consumed in job work", "unused returned", "supplier rejection", "scrap returned", "remaining",
    ]);
    expect(screen.getByText("1,000 PCS")).toBeTruthy();
    expect(screen.getByText("1 of 1 issued material lines displayed · All issued items displayed.")).toBeTruthy();
    expect(screen.getByText("Allowed wastage: 0%")).toBeTruthy();
    expect(screen.getByText(/Supplier rejection returns the original raw material/)).toBeTruthy();
    expect(screen.getByText(/Stock posts only after QC/)).toBeTruthy();
  });

  it("fills indent, contractor and work order from the chosen Returnable DC", () => {
    render_("rdc_1");
    expect(select("Customer Indent").value).toBe("IND-1");
    expect(select("Contractor Name").value).toBe("SUP0001");
    expect((screen.getByRole("textbox", { name: "Work Order" }) as HTMLInputElement).value).toBe("WO-77");
  });

  it("narrows the Returnable DCs by indent and contractor", () => {
    render_();
    expect([...select("Customer Indent").options].map((o) => o.textContent)).toEqual(["Select indent", "IND-1", "IND-2"]);
    fireEvent.change(select("Customer Indent"), { target: { value: "IND-2" } });
    // Only one challan is left for that indent, so it is chosen and the contractor follows.
    expect(select("Contractor Name").value).toBe("SUP0002");
    expect((screen.getByRole("combobox", { name: "Returnable DC" }) as HTMLInputElement).value).toContain("Moulding");
    expect(screen.getByText("Zed Works", { selector: "option" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "DC Items" })).toBeTruthy();

    // Changing to an indent with two challans leaves the choice to the user.
    fireEvent.change(select("Customer Indent"), { target: { value: "IND-1" } });
    expect(screen.queryByRole("heading", { name: "DC Items" })).toBeNull();
    expect([...select("Contractor Name").options].map((o) => o.textContent)).toContain("ABC Engineering Works");
  });
});
