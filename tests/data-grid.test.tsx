import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { DataGrid, type Column } from "@/components/mfg/kit";

type Row = { id: string };
const rows: Row[] = Array.from({ length: 12 }, (_, i) => ({ id: `R${i + 1}` }));
const nameCol: Column<Row> = { key: "id", header: "Code", render: (r) => r.id };

const firstCells = () =>
  screen
    .getAllByRole("row")
    .slice(1)
    .map((tr) => within(tr).getAllByRole("cell")[0]?.textContent);

describe("DataGrid S.No. column", () => {
  afterEach(cleanup);

  it("adds S.No. as the first column and continues numbering on the next page", () => {
    render(<DataGrid rows={rows} columns={[nameCol]} rowKey={(r) => r.id} />);
    expect(screen.getAllByRole("columnheader")[0]?.textContent).toBe("S.No.");
    expect(firstCells().slice(0, 2)).toEqual(["1", "2"]);
    fireEvent.click(screen.getByRole("button", { name: "Next page" }));
    expect(firstCells()).toEqual(["11", "12"]);
  });

  it("does not add a second S.No. when the grid already defines one", () => {
    const own: Column<Row> = { key: "sn", header: "S.No.", render: (_r, i) => i + 1 };
    render(<DataGrid rows={rows.slice(0, 2)} columns={[own, nameCol]} rowKey={(r) => r.id} />);
    expect(screen.getAllByRole("columnheader").filter((h) => h.textContent === "S.No.")).toHaveLength(1);
  });
});
