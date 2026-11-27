import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it } from "vitest";

import { SearchSelect } from "@/features/masters/components/search-select";

const OPTIONS = ["Raw Material", "Packing Material", "Bulk Chemical", "Semi-Finished Goods", "Finished Goods", "Spare Parts"].map((v) => ({ value: v, label: v }));

function InPopup({ initial = "" }: { initial?: string }) {
  const [value, setValue] = useState(initial);
  return (
    <div role="dialog">
      <div data-testid="scroll-body" style={{ overflowY: "auto", maxHeight: 80 }}>
        <SearchSelect value={value} options={OPTIONS} onChange={setValue} ariaLabel="Item Category" />
      </div>
      <output data-testid="value">{value}</output>
    </div>
  );
}

function openList() {
  fireEvent.mouseDown(screen.getByRole("combobox", { name: "Item Category" }));
}

describe("SearchSelect inside a popup", () => {
  afterEach(cleanup);

  it("stays closed when the edit dialog focuses the field", () => {
    render(<InPopup initial="Finished Goods" />);
    fireEvent.focus(screen.getByRole("combobox", { name: "Item Category" }));
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("opens on the item's current category", () => {
    render(<InPopup initial="Finished Goods" />);
    openList();
    expect(screen.getByRole("option", { name: "Finished Goods" }).className).toMatch(/bg-primary/);
    expect(screen.getByRole("option", { name: "Raw Material" }).className).not.toMatch(/bg-primary/);
  });

  it("draws the list outside the scrolling form body, so it is not cut off", () => {
    render(<InPopup />);
    openList();
    const list = screen.getByRole("listbox");
    expect(screen.getByTestId("scroll-body").contains(list)).toBe(false);
    expect(screen.getByRole("dialog").contains(list)).toBe(true);
    expect(screen.getAllByRole("option")).toHaveLength(6);
  });

  it("still selects the clicked option and closes", () => {
    render(<InPopup />);
    openList();
    fireEvent.click(screen.getByRole("option", { name: "Spare Parts" }));
    expect(screen.getByTestId("value").textContent).toBe("Spare Parts");
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("filters as you type", () => {
    render(<InPopup />);
    const input = screen.getByRole("combobox", { name: "Item Category" });
    fireEvent.change(input, { target: { value: "mat" } });
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["Raw Material", "Packing Material"]);
  });
});
