import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ActionIcons } from "@/components/tables/action-icons";

describe("ActionIcons", () => {
  afterEach(cleanup);

  it("shows eye, pencil and bin buttons that call their handlers", () => {
    const onView = vi.fn();
    const onEdit = vi.fn();
    const onDelete = vi.fn();
    render(<ActionIcons label="Item ITM0001" onView={onView} onEdit={onEdit} onDelete={onDelete} />);
    fireEvent.click(screen.getByRole("button", { name: "View Item ITM0001" }));
    fireEvent.click(screen.getByRole("button", { name: "Edit Item ITM0001" }));
    fireEvent.click(screen.getByRole("button", { name: "Delete Item ITM0001" }));
    expect([onView, onEdit, onDelete].map((f) => f.mock.calls.length)).toEqual([1, 1, 1]);
  });

  it("shows a print icon only when printing is offered", () => {
    const onPrint = vi.fn();
    const { rerender } = render(<ActionIcons label="PO HO-PO-26-00001" onView={() => undefined} onPrint={onPrint} />);
    fireEvent.click(screen.getByRole("button", { name: "Print PO HO-PO-26-00001" }));
    expect(onPrint).toHaveBeenCalledTimes(1);
    rerender(<ActionIcons label="PO HO-PO-26-00001" onView={() => undefined} />);
    expect(screen.queryByRole("button", { name: /^Print/ })).toBeNull();
  });

  it("hides edit and delete when the user may not use them", () => {
    render(<ActionIcons label="Role Viewer" onView={() => undefined} />);
    expect(screen.getAllByRole("button").map((b) => b.getAttribute("title"))).toEqual(["View"]);
  });
});
