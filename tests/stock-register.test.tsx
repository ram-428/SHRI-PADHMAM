import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { StockRegister } from "@/features/stock-register/components/stock-register";
import type { StockRegisterData } from "@/features/stock-register/definitions";

const issue = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));
vi.mock("@/features/stock-register/actions", () => ({ recordMaterialIssueAction: (i: unknown) => issue(i) }));

beforeAll(() => {
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => {
  cleanup();
  issue.mockReset();
});

const data: StockRegisterData = {
  statement: [
    { item: "ITM0001", name: "Liquitint Red", uom: "KG", grnNos: ["HO-GRN-26-00001"], qty: 3, value: 166.5 },
    { item: "ITM0002", name: "Liquitint Blue", uom: "KG", grnNos: ["HO-GRN-26-00002"], qty: 10, value: 500 },
  ],
  transactions: [
    { id: "out:1", date: "2026-12-24", type: "Material Issue", item: "ITM0001", name: "Liquitint Red", uom: "KG", batch: "B-1", grnNo: "HO-GRN-26-00001", ref: "PROD-1", qtyIn: 0, qtyOut: 1, value: 55.5 },
    { id: "in:a", date: "2026-12-23", type: "GRN QC", item: "ITM0001", name: "Liquitint Red", uom: "KG", batch: "B-1", grnNo: "HO-GRN-26-00001", ref: "HO-GRN-26-00001", qtyIn: 4, qtyOut: 0, value: 222 },
    { id: "in:b", date: "2026-12-22", type: "GRN QC", item: "ITM0002", name: "Liquitint Blue", uom: "KG", batch: "B-2", grnNo: "HO-GRN-26-00002", ref: "HO-GRN-26-00002", qtyIn: 10, qtyOut: 0, value: 500 },
  ],
  lots: [
    { id: "grn_1:0", grnNo: "HO-GRN-26-00001", item: "ITM0001", name: "Liquitint Red", uom: "KG", batch: "B-1", date: "2026-12-23", accepted: 4, value: 222, available: 3, availableValue: 166.5, decimals: 3 },
  ],
  grnNos: ["HO-GRN-26-00001", "HO-GRN-26-00002"],
};

const render_ = (issueRight = true) =>
  render(<StockRegister data={data} rights={{ issue: issueRight, export: false }} branchName="Head Office" today="2026-12-24" />);

describe("stock register", () => {
  it("shows the stock on hand and filters it by GRN", () => {
    render_();
    expect(screen.getByText("Liquitint Red")).toBeTruthy();
    expect(screen.getByText("Liquitint Blue")).toBeTruthy();
    fireEvent.change(screen.getByRole("combobox", { name: "GRN No." }), { target: { value: "HO-GRN-26-00002" } });
    expect(screen.queryByText("Liquitint Red")).toBeNull();
    expect(screen.getByText("Liquitint Blue")).toBeTruthy();
  });

  it("lists stock in and stock out, and filters by type", () => {
    render_();
    fireEvent.click(screen.getByRole("tab", { name: "Stock Transaction" }));
    expect(screen.getAllByText("GRN QC").length).toBeGreaterThan(0);
    expect(screen.getByText("PROD-1")).toBeTruthy();
    fireEvent.change(screen.getByRole("combobox", { name: "Transaction type" }), { target: { value: "Material Issue" } });
    expect(screen.getByText("PROD-1")).toBeTruthy();
    expect(screen.queryByText("HO-GRN-26-00002")).toBeNull();
  });

  it("hides the issue button without the permission", () => {
    render_(false);
    expect(screen.queryByRole("button", { name: /Record Material Issue/ })).toBeNull();
  });

  it("issues from a batch, checking the quantity first", async () => {
    issue.mockResolvedValue({ success: true, data: { no: "HO-ISS-26-00001" } });
    render_();
    fireEvent.click(screen.getByRole("button", { name: /Record Material Issue/ }));
    const dialog = within(screen.getByRole("dialog"));
    fireEvent.click(dialog.getByRole("button", { name: "Save Stock Out" }));
    expect(dialog.getByText(/Select an available QC-accepted batch/)).toBeTruthy();

    fireEvent.change(dialog.getByRole("combobox", { name: "Material / Batch" }), { target: { value: "grn_1:0" } });
    expect(dialog.getByText("Available: 3 KG")).toBeTruthy();
    fireEvent.change(dialog.getByRole("textbox", { name: "Quantity" }), { target: { value: "4" } });
    fireEvent.change(dialog.getByRole("textbox", { name: "Production / Issue Reference" }), { target: { value: "PROD-9" } });
    fireEvent.click(dialog.getByRole("button", { name: "Save Stock Out" }));
    expect(dialog.getByText(/Only 3 KG is available/)).toBeTruthy();
    expect(issue).not.toHaveBeenCalled();

    fireEvent.change(dialog.getByRole("textbox", { name: "Quantity" }), { target: { value: "1" } });
    // 1 of the 3 left, at 166.50 → 55.50.
    expect(dialog.getByText("₹55.50")).toBeTruthy();
    fireEvent.click(dialog.getByRole("button", { name: "Save Stock Out" }));
    await vi.waitFor(() => expect(issue).toHaveBeenCalledWith({ lotId: "grn_1:0", date: "2026-12-24", qty: 1, ref: "PROD-9" }));
  });
});
