import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { QcInspection } from "@/features/grn-qc/components/qc-inspection";
import type { QcSheet } from "@/features/grn-qc/definitions";

const push = vi.fn();
const save = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push }) }));
vi.mock("@/features/grn-qc/actions", () => ({ saveGrnQcAction: (input: unknown) => save(input) }));

beforeAll(() => {
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => {
  cleanup();
  push.mockClear();
  save.mockReset();
  vi.restoreAllMocks();
});

const sheet = (over: Partial<QcSheet> = {}): QcSheet => ({
  publicId: "grn_1",
  no: "HO-GRN-26-00001",
  date: "2026-12-20",
  poNo: "HO-PO-26-00001",
  supplierName: "Demo Supplier",
  documentNo: "INV-9",
  documentDate: "2026-12-19",
  status: "Pending",
  completedOn: "",
  completedBy: "",
  history: [],
  lines: [
    {
      poLine: 0,
      item: "ITM0001",
      name: "Liquitint Red",
      uom: "KG",
      delivery: "2026-12-20",
      ordered: 10,
      received: 4,
      batch: "B-1",
      mfg: "2026-11-01",
      expiry: "2027-11-01",
      specs: [],
      coaEnclosed: "",
      certificate: "",
      certificateId: "",
      certificateName: "",
      decimals: 3,
      irNo: "IR-HO-GRN-26-00001-01",
      testingDate: "",
      samplesChecked: "",
      tests: [{ name: "Visual appearance", specification: "As per specification", method: "", observation: "" }],
      remarks: "",
      testedBy: "",
      approvedBy: "",
      accepted: null,
      rejected: null,
      reason: "",
      value: 0,
    },
  ],
  ...over,
});

const render_ = (s = sheet(), enter = true) =>
  render(<QcInspection sheet={s} rights={{ enter, export: false }} today="2026-12-24" />);
const type = (name: string, value: string) =>
  fireEvent.change(screen.getByRole("textbox", { name }), { target: { value } });
const button = (name: RegExp | string) => screen.getByRole("button", { name }) as HTMLButtonElement;

function fillEverything() {
  type("Samples checked 1", "5");
  type("Test method 1.1", "TM-01");
  type("Observation 1.1", "Clear liquid");
  type("Inspection remarks 1", "Meets specification");
  type("Tested by 1", "QC One");
  type("Approved by 1", "QA One");
}

describe("incoming inspection entry", () => {
  it("calculates the rejected quantity and asks for a reason only when something is rejected", () => {
    render_();
    const rejectedCell = () =>
      screen.getByRole("textbox", { name: "Accepted quantity 1" }).closest("tr")!.querySelectorAll("td")[6]!.textContent;
    const reason = () => screen.getByRole("combobox", { name: "Rejection reason 1" }) as HTMLSelectElement;
    type("Accepted quantity 1", "3");
    expect(rejectedCell()).toContain("1");
    expect(reason().disabled).toBe(false);
    type("Accepted quantity 1", "4");
    expect(reason().disabled).toBe(true);
    // More than was received is not a number the rejected quantity can follow.
    type("Accepted quantity 1", "5");
    expect(rejectedCell()).toContain("—");
  });

  it("says what is missing before anything is sent", () => {
    render_();
    fireEvent.click(button("Approve"));
    expect(within(screen.getAllByText(/number of samples checked/)[0]!.parentElement!).getByText(/samples checked/)).toBeTruthy();
    expect(save).not.toHaveBeenCalled();
  });

  it("shows the mapped characteristics and standards as read-only text, without a result or source column", () => {
    const base = sheet();
    const line = {
      ...base.lines[0]!,
      specs: [
        { characteristicId: "c1", characteristic: "Assay", standard: "98 - 100 %" },
        { characteristicId: "c2", characteristic: "pH", standard: "6.5 - 7.5" },
      ],
      tests: [
        { name: "Assay", specification: "98 - 100 %", method: "", observation: "" },
        { name: "pH", specification: "6.5 - 7.5", method: "", observation: "" },
      ],
    };
    render_(sheet({ lines: [line] }));
    expect(screen.getByText("Assay")).toBeTruthy();
    expect(screen.getByText("6.5 - 7.5")).toBeTruthy();
    expect(screen.queryByRole("combobox", { name: /Test name|Test specification|Test result|Test source/ })).toBeNull();
    expect(screen.queryByRole("textbox", { name: /Test name|Test specification/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Add Test/ })).toBeNull();
    expect(screen.queryByText("Result *")).toBeNull();
    expect(screen.getByRole("textbox", { name: "Test method 1.2" })).toBeTruthy();
  });

  it("groups the certificate fields under the tests, in order, and does not require the report", () => {
    render_();
    const labels = ["COI/COA Enclosed", "Test Certificate", "COI/COA Report", "Tested By: QC", "Approved By: QA", "Inspection Remarks"];
    const positions = labels.map((l) => screen.getByText(l, { selector: "label, label *, span, div" }));
    positions.slice(1).forEach((el, n) =>
      expect(positions[n]!.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy(),
    );
    expect(screen.getByRole("combobox", { name: "COI/COA enclosed 1" })).toBeTruthy();
    expect(screen.getByRole("combobox", { name: "Test certificate 1" })).toBeTruthy();
    // Nothing about the report is asked for before anything is sent.
    fillEverything();
    type("Accepted quantity 1", "4");
    fireEvent.click(button("Approve"));
    expect(screen.queryByText(/attach the COI\/COA report/)).toBeNull();
  });

  it("sends the inspection to the server and goes back to the list", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    save.mockResolvedValue({ success: true, data: { publicId: "grn_1" } });
    render_();
    fillEverything();
    type("Accepted quantity 1", "3");
    fireEvent.change(screen.getByRole("combobox", { name: "Rejection reason 1" }), { target: { value: "Supplier Wastage" } });
    fireEvent.click(button("Approve"));
    await vi.waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    expect(save.mock.calls[0]![0]).toMatchObject({
      grnPublicId: "grn_1",
      action: "Approve",
      lines: [
        {
          poLine: 0,
          testingDate: "2026-12-24",
          samplesChecked: "5",
          accepted: 3,
          reason: "Supplier Wastage",
          testedBy: "QC One",
          approvedBy: "QA One",
          tests: [{ name: "Visual appearance", method: "TM-01", observation: "Clear liquid" }],
        },
      ],
    });
    await vi.waitFor(() => expect(push).toHaveBeenCalledWith("/grn-qc"));
  });

  it("rejects the whole receipt only when nothing is accepted", () => {
    render_();
    fillEverything();
    type("Accepted quantity 1", "1");
    fireEvent.change(screen.getByRole("combobox", { name: "Rejection reason 1" }), { target: { value: "Others" } });
    fireEvent.click(button("Reject"));
    expect(screen.getAllByText(/Reject needs accepted quantity 0/).length).toBeGreaterThan(0);
    expect(save).not.toHaveBeenCalled();
  });
});

describe("a finished inspection", () => {
  const done = sheet({
    status: "Partially Approved",
    completedOn: "2026-12-24",
    completedBy: "Admin User",
    lines: [
      {
        ...sheet().lines[0]!,
        testingDate: "2026-12-24",
        samplesChecked: "5",
        tests: [{ name: "Visual appearance", specification: "As per specification", method: "TM-01", observation: "Clear" }],
        remarks: "Meets specification",
        testedBy: "QC One",
        approvedBy: "QA One",
        accepted: 3,
        rejected: 1,
        reason: "Supplier Wastage",
        value: 166.5,
      },
    ],
  });

  it("is read-only and shows what was recorded", () => {
    render_(done);
    expect(screen.queryByRole("button", { name: "Approve" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Reject" })).toBeNull();
    expect(screen.queryByRole("textbox", { name: "Accepted quantity 1" })).toBeNull();
    expect(screen.getByText(/Inspection partially approved on 24-Dec-2026 by Admin User/)).toBeTruthy();
    expect(screen.getByText("Meets specification")).toBeTruthy();
    expect(screen.getByText("Supplier Wastage")).toBeTruthy();
    expect(screen.getAllByText("Partially Approved").length).toBeGreaterThan(0);
  });

  it("cannot be entered by someone without the permission", () => {
    render_(sheet(), false);
    expect(screen.queryByRole("button", { name: "Approve" })).toBeNull();
    expect(screen.getByText(/has not been inspected yet/)).toBeTruthy();
  });
});
