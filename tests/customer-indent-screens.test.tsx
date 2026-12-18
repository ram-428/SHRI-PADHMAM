import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { NAVIGATION, navigationLeaves } from "@/constants/navigation";
import { IndentEntry } from "@/features/customer-indent/components/indent-entry";
import { ManageIndents } from "@/features/customer-indent/components/manage-indents";
import type {
  IndentDetail,
  IndentEntryContext,
  IndentListItem,
} from "@/features/customer-indent/definitions";

const push = vi.fn();
const replace = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, replace, refresh: vi.fn() }) }));
const saveIndentAction = vi.fn();
vi.mock("@/features/customer-indent/actions", () => ({
  saveIndentAction: (...a: unknown[]) => saveIndentAction(...a),
  deleteIndentAction: vi.fn(),
}));

beforeAll(() => {
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const context: IndentEntryContext = {
  customers: [{ id: "CUS0001", name: "Sample Customer A" }],
  skus: [
    { id: "ITM0001", name: "MM FC Lmn 1000ml", uom: "Case" },
    { id: "ITM0002", name: "MM FC Flrl 1000ml", uom: "Case" },
  ],
};
const start = { customer: "CUS0001", month: "2026-12" };
const entry = (props: Partial<React.ComponentProps<typeof IndentEntry>> = {}) =>
  render(
    <IndentEntry
      context={context}
      detail={null}
      mode="edit"
      start={start}
      today="2026-12-05"
      canCreate
      canEdit
      {...props}
    />,
  );

async function addSku(name: string) {
  fireEvent.mouseDown(screen.getByRole("combobox", { name: "SKU to add" }));
  fireEvent.click(screen.getByRole("option", { name }));
  fireEvent.click(screen.getByRole("button", { name: /Add SKU/ }));
}

describe("Indent Entry", () => {
  it("starts with no SKU lines after a customer is chosen", () => {
    entry();
    expect(screen.getAllByText(/No SKUs yet/).length).toBeGreaterThan(0);
    expect(screen.queryByText("ITM0001")).toBeNull();
  });

  it("splits the firm quantity over the weeks and checks the balance", async () => {
    entry();
    await addSku("MM FC Lmn 1000ml");
    expect(screen.getAllByText("MM FC Lmn 1000ml / Case").length).toBeGreaterThan(0);
    fireEvent.change(screen.getByLabelText("MM FC Lmn 1000ml firm"), { target: { value: "400" } });
    for (const w of [1, 2, 3, 4])
      expect((screen.getByLabelText(`MM FC Lmn 1000ml week ${w}`) as HTMLInputElement).value).toBe(
        "100",
      );
    expect(screen.getByText("Weekly quantities match the firm month requirements.")).toBeTruthy();

    fireEvent.change(screen.getByLabelText("MM FC Lmn 1000ml week 4"), { target: { value: "50" } });
    expect(
      screen.getByText("Weekly totals must match the firm month quantity for every SKU."),
    ).toBeTruthy();
  });

  it("will not submit while the weeks do not match, but submits once they do", async () => {
    saveIndentAction.mockResolvedValue({
      success: true,
      data: { publicId: "ind_1", no: "HO-CI-26-00001", status: "Submitted" },
    });
    entry();
    await addSku("MM FC Lmn 1000ml");
    fireEvent.change(screen.getByLabelText("MM FC Lmn 1000ml firm"), { target: { value: "400" } });
    fireEvent.change(screen.getByLabelText("MM FC Lmn 1000ml week 1"), { target: { value: "10" } });

    fireEvent.click(screen.getByRole("button", { name: "Submit Indent" }));
    expect(saveIndentAction).not.toHaveBeenCalled();
    expect(screen.getByText(/must add up to the firm month quantity/)).toBeTruthy();

    fireEvent.change(screen.getByLabelText("MM FC Lmn 1000ml week 1"), {
      target: { value: "100" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Submit Indent" }));
    await waitFor(() => expect(saveIndentAction).toHaveBeenCalledTimes(1));
    expect(saveIndentAction.mock.calls[0]![0]).toMatchObject({
      publicId: null,
      customer: "CUS0001",
      month: "2026-12",
      status: "Submitted",
      rows: [{ sku: "ITM0001", firm: 400, w: [100, 100, 100, 100] }],
    });
    await waitFor(() => expect(push).toHaveBeenCalledWith("/customer-indent"));
  });

  it("a draft can be saved with unbalanced weeks", async () => {
    saveIndentAction.mockResolvedValue({
      success: true,
      data: { publicId: "ind_2", no: "HO-CI-26-00002", status: "Draft" },
    });
    entry();
    await addSku("MM FC Flrl 1000ml");
    fireEvent.change(screen.getByLabelText("MM FC Flrl 1000ml firm"), { target: { value: "90" } });
    fireEvent.change(screen.getByLabelText("MM FC Flrl 1000ml week 1"), { target: { value: "1" } });
    fireEvent.click(screen.getByRole("button", { name: "Save Draft" }));
    await waitFor(() => expect(saveIndentAction).toHaveBeenCalledTimes(1));
    expect(saveIndentAction.mock.calls[0]![0]).toMatchObject({ status: "Draft" });
    await waitFor(() =>
      expect(replace).toHaveBeenCalledWith("/customer-indent/entry?id=ind_2&mode=edit"),
    );
  });

  const submitted: IndentDetail = {
    publicId: "ind_9",
    no: "HO-CI-26-00009",
    date: "2026-12-01",
    customer: "CUS0001",
    customerName: "Sample Customer A",
    month: "2026-12",
    status: "Submitted",
    skuCount: 1,
    createdAt: "2026-12-01T00:00:00.000Z",
    remarks: "Locked one",
    rows: [{ sku: "ITM0001", past: 100, firm: 400, f1: 50, f2: 60, w: [100, 100, 100, 100] }],
  };

  it("a submitted indent can be edited by a user with edit rights", () => {
    entry({ detail: submitted, mode: "view" });
    expect(screen.queryAllByRole("textbox")).toHaveLength(0);
    expect(screen.getByRole("button", { name: "Edit" })).toBeTruthy();
    expect(screen.queryByText(/submitted and locked/)).toBeNull();
  });

  it("a submitted indent is locked read-only text with a New entry action without edit rights", () => {
    entry({ detail: submitted, mode: "view", canEdit: false });
    expect(screen.getByText("HO-CI-26-00009")).toBeTruthy();
    expect(screen.queryAllByRole("textbox")).toHaveLength(0);
    expect(screen.queryAllByRole("combobox")).toHaveLength(0);
    expect(screen.queryByRole("button", { name: "Submit Indent" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Edit" })).toBeNull(); // locked
    expect(screen.getByText("Locked one")).toBeTruthy();
    expect(
      screen.getByRole("link", { name: "New entry for this month" }).getAttribute("href"),
    ).toBe("/customer-indent/entry?customer=CUS0001&month=2026-12");
  });

  it("a draft opens read-only in View and becomes editable with Edit", () => {
    entry({ detail: { ...submitted, status: "Draft" }, mode: "view" });
    expect(screen.queryAllByRole("textbox")).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    expect(screen.getByRole("button", { name: "Save Draft" })).toBeTruthy();
    expect(within(document.body).getAllByRole("textbox").length).toBeGreaterThan(0);
  });
});

describe("Manage Indents", () => {
  const item = (over: Partial<IndentListItem>): IndentListItem => ({
    publicId: "ind_x",
    no: "HO-CI-26-00001",
    date: "2026-12-01",
    customer: "CUS0001",
    customerName: "Sample Customer A",
    month: "2026-12",
    status: "Draft",
    skuCount: 2,
    createdAt: "2026-12-01T00:00:00.000Z",
    ...over,
  });
  const list = [
    item({ publicId: "ind_d", no: "HO-CI-26-00002", status: "Draft" }),
    item({ publicId: "ind_s", no: "HO-CI-26-00001", status: "Submitted" }),
  ];

  it("lists indents with row actions that follow the status", () => {
    render(<ManageIndents indents={list} branchName="Head Office" canCreate canEdit canDelete />);
    expect(screen.getByText("HO-CI-26-00002")).toBeTruthy();
    // Draft: view, edit and delete. Submitted: view, edit and "New entry" (delete is Draft-only).
    expect(screen.getByRole("button", { name: "Edit Indent HO-CI-26-00002" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Delete Indent HO-CI-26-00002" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Edit Indent HO-CI-26-00001" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Delete Indent HO-CI-26-00001" })).toBeNull();
    expect(screen.getAllByRole("link", { name: "New entry" })).toHaveLength(1);
  });

  it("hides edit, delete and new when the user may only view", () => {
    render(
      <ManageIndents
        indents={list}
        branchName="Head Office"
        canCreate={false}
        canEdit={false}
        canDelete={false}
      />,
    );
    expect(screen.getAllByRole("button", { name: /^View Indent/ })).toHaveLength(2);
    expect(screen.queryByRole("button", { name: /^Edit Indent/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Delete Indent/ })).toBeNull();
    expect(screen.queryByRole("link", { name: "New Indent" })).toBeNull();
    expect(screen.queryByRole("link", { name: "New entry" })).toBeNull();
  });
});

describe("Customer Indent menu", () => {
  it("is a dropdown with Manage Indents inside; Indent Entry is not a menu item", () => {
    const group = NAVIGATION.find((n) => n.kind === "group" && n.label === "Customer Indent");
    expect(group?.kind === "group" && group.children.map((c) => c.label)).toEqual([
      "Manage Indents",
    ]);
    expect(group?.kind === "group" && group.children[0]?.href).toBe("/customer-indent");
    expect(navigationLeaves(NAVIGATION).map((l) => l.label)).not.toContain("Indent Entry");
  });
});
