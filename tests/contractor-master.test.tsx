import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { MasterWorkspace } from "@/features/masters/components/master-workspace";
import { MASTER_DEFS, MASTER_GROUPS, type MasterLookups, type MasterRecord } from "@/features/masters/definitions";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));
vi.mock("@/features/masters/actions", () => ({ saveMasterAction: vi.fn(), deleteMasterAction: vi.fn() }));

beforeAll(() => {
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(cleanup);

const lookups: MasterLookups = {
  company: null,
  branches: [],
  uoms: [],
  itemCategories: [],
  productCategories: [],
  equipmentCategories: [],
  characteristics: [],
  items: [],
  suppliers: [],
};

const records: MasterRecord[] = [
  { id: "CON0001", active: true, name: "ABC Engineering Works", gst: "33AAAAA0000A1Z5", jobWork: "Cutting and Machining", contactPerson: "Mr. Ravi Kumar", phone: "9876543210", city: "Puducherry" },
  { id: "CON0002", active: true, name: "Sri Balaji Job Works", jobWork: "Filling and Packaging", contactPerson: "Mr. Rajesh", phone: "9840011122", city: "Chennai" },
  { id: "CON0003", active: false, name: "Apex Processing Industries", jobWork: "Mixing and Blending", contactPerson: "Ms. Nithya", phone: "9382714455", city: "Cuddalore" },
];

const render_ = () =>
  render(<MasterWorkspace slug="contractors" records={records} lookups={lookups} canCreate canEdit canDelete />);

describe("contractor master", () => {
  it("is a Business Partner master called Contractor Master", () => {
    expect(MASTER_DEFS.contractors.title).toBe("Contractor Master");
    expect(MASTER_GROUPS.find(([g]) => g === "Business Partner")![1]).toContain("contractors");
  });

  it("lists the contractors with the requested columns, search and status filter", () => {
    render_();
    expect(screen.getByRole("button", { name: /Create New Contractor/ })).toBeTruthy();
    expect(screen.getAllByRole("columnheader").map((h) => h.textContent?.replace("↕", "").trim())).toEqual([
      "S.No.", "Contractor Code", "Contractor Name", "Nature of Job Work", "Contact Person", "Contact Number", "City / Town", "Status", "Actions",
    ]);
    expect(screen.getByText("Showing 1–3 of 3", { exact: false })).toBeTruthy();

    fireEvent.change(screen.getByPlaceholderText("Search by contractor name, code or GST…"), { target: { value: "33AAAAA" } });
    expect(screen.queryByText("Sri Balaji Job Works")).toBeNull();
    expect(screen.getByText("ABC Engineering Works")).toBeTruthy();
    fireEvent.change(screen.getByPlaceholderText("Search by contractor name, code or GST…"), { target: { value: "" } });

    fireEvent.change(screen.getByRole("combobox", { name: "Status filter" }), { target: { value: "inactive" } });
    expect(screen.getByText("Apex Processing Industries")).toBeTruthy();
    expect(screen.queryByText("ABC Engineering Works")).toBeNull();
    fireEvent.change(screen.getByRole("combobox", { name: "Status filter" }), { target: { value: "active" } });
    expect(screen.queryByText("Apex Processing Industries")).toBeNull();
    expect(screen.getByText("Sri Balaji Job Works")).toBeTruthy();
  });

  it("has the Basic Information and Address Details sections with the reference fields", () => {
    render_();
    fireEvent.click(screen.getByRole("button", { name: /Create New Contractor/ }));
    const dialog = within(screen.getByRole("dialog"));
    const order = [
      "Basic Information", "Master Code", "Contractor Name", "GST Number", "Nature of Job Work", "Contact Person Name", "Contact Number", "Email Address", "Status",
      "Address Details", "Address – Line 1", "Address – Line 2", "City / Town", "District", "State / Union Territory", "PIN Code", "Country", "Remarks",
    ];
    const nodes = order.map((t) => dialog.getByText(t, { selector: "h3, label, label *" }));
    nodes.slice(1).forEach((el, n) =>
      expect(nodes[n]!.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING, `${order[n]} before ${order[n + 1]}`).toBeTruthy(),
    );
    // Mandatory fields carry the asterisk; the optional ones do not.
    const star = (t: string) => dialog.getByText(t, { selector: "label" }).textContent?.includes("*");
    for (const t of ["Contractor Name", "Address – Line 1", "City / Town", "State / Union Territory", "PIN Code"]) expect(star(t)).toBe(true);
    for (const t of ["GST Number", "Nature of Job Work", "Contact Person Name", "Contact Number", "Email Address", "Remarks"]) expect(star(t)).toBe(false);
    expect((dialog.getByDisplayValue("Auto-generated upon save") as HTMLInputElement).disabled).toBe(true);
    // A new contractor starts Active, and can be made Inactive.
    const status = dialog.getByDisplayValue("Active") as HTMLSelectElement;
    expect([...status.options].map((o) => o.textContent)).toEqual(expect.arrayContaining(["Active", "Inactive"]));
    expect(dialog.getByRole("button", { name: "Cancel" })).toBeTruthy();
    expect(dialog.getByRole("button", { name: "Save Master" })).toBeTruthy();
  });
});
