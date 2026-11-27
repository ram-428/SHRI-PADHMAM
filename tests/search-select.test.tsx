import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it } from "vitest";

import { SearchSelect } from "@/features/masters/components/search-select";

const OPTIONS = ["Raw Material", "Packing Material", "Bulk Chemical", "Semi-Finished Goods", "Finished Goods", "Spare Parts"].map((v) => ({ value: v, label: v }));

function InPopup() {
  const [value, setValue] = useState("");
  return (
    <div role="dialog">
      <div data-testid="scroll-body" style={{ overflowY: "auto", maxHeight: 80 }}>
        <SearchSelect value={value} options={OPTIONS} onChange={setValue} ariaLabel="Item Category" />
      </div>
      <output data-testid="value">{value}</output>
    </div>
  );
}

describe("SearchSelect inside a popup", () => {
  afterEach(cleanup);

  it("draws the list outside the scrolling form body, so it is not cut off", () => {
    render(<InPopup />);
    fireEvent.focus(screen.getByRole("combobox", { name: "Item Category" }));
    const list = screen.getByRole("listbox");
    expect(screen.getByTestId("scroll-body").contains(list)).toBe(false);
    expect(screen.getByRole("dialog").contains(list)).toBe(true);
    expect(screen.getAllByRole("option")).toHaveLength(6);
  });

  it("still selects the clicked option and closes", () => {
    render(<InPopup />);
    fireEvent.focus(screen.getByRole("combobox", { name: "Item Category" }));
    fireEvent.click(screen.getByRole("option", { name: "Spare Parts" }));
    expect(screen.getByTestId("value").textContent).toBe("Spare Parts");
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("filters as you type", () => {
    render(<InPopup />);
    const input = screen.getByRole("combobox", { name: "Item Category" });
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: "mat" } });
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["Raw Material", "Packing Material"]);
  });
});
