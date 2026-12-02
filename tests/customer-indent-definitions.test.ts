import { describe, expect, it } from "vitest";

import {
  initialRows,
  monthLabel,
  shiftMonth,
  splitWeeks,
  sumOf,
  type IndentHistoryEntry,
} from "@/features/customer-indent/definitions";

const row = (
  sku: string,
  past: number,
  firm: number,
  f1: number,
  f2: number,
  w = splitWeeks(firm),
) => ({ sku, past, firm, f1, f2, w });

describe("customer indent calculations", () => {
  it("shifts months across year ends and labels them", () => {
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
    expect(monthLabel("2026-12")).toBe("Dec 2026");
  });

  it("splits a firm quantity evenly, the last week taking the remainder", () => {
    expect(splitWeeks(18000)).toEqual([4500, 4500, 4500, 4500]);
    expect(splitWeeks(10)).toEqual([2, 2, 2, 4]);
    expect(sumOf(splitWeeks(9001))).toBe(9001);
    expect(splitWeeks(0)).toEqual([0, 0, 0, 0]);
  });

  const history: IndentHistoryEntry[] = [
    { customer: "CUS1", month: "2026-11", rows: [row("A", 10, 12, 15, 18)] },
    { customer: "CUS1", month: "2026-12", rows: [row("A", 12, 16, 20, 22, [4, 4, 5, 3])] },
    { customer: "CUS2", month: "2026-12", rows: [row("Z", 1, 2, 3, 4)] },
  ];

  it("starts from the latest submitted entry of the same customer and month", () => {
    const rows = initialRows(history, "CUS1", "2026-12");
    expect(rows).toEqual([row("A", 12, 16, 20, 22, [4, 4, 5, 3])]);
    rows[0]!.w[0] = 99; // a copy: the history is not altered
    expect(history[1]!.rows[0]!.w[0]).toBe(4);
  });

  it("otherwise fills each month from the earlier entries that mention it", () => {
    // Jan 2027: previous = Dec (the Dec entry's firm), firm = Jan (its forecast 1), forecast 1 = Feb (its forecast 2).
    expect(initialRows(history, "CUS1", "2027-01")).toEqual([row("A", 16, 20, 22, 0)]);
  });

  it("ignores other customers, and starts empty with no history", () => {
    expect(initialRows(history, "CUS3", "2026-12")).toEqual([]); // a customer with no history
    expect(initialRows(history, "CUS2", "2027-09")).toEqual([]); // months outside every entry's window
    expect(initialRows(history, "CUS1", "2027-01").some((r) => r.sku === "Z")).toBe(false); // never another customer's SKU
    expect(initialRows([], "CUS1", "2026-12")).toEqual([]);
  });
});
