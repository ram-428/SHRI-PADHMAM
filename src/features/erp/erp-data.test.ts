import { describe, expect, it } from "vitest";

import { childrenOf, rowsOf, seedRows, tableKey } from "./erp-data";
import { ALL_SCREENS } from "./index";

describe("ERP screens ship without static data", () => {
  it("every table starts empty", () => {
    for (const screen of ALL_SCREENS) {
      screen.tables.forEach((table, i) => {
        expect(table.rows, `${screen.slug} › ${table.label}`).toEqual([]);
        expect(seedRows(screen.slug, i)).toEqual([]);
      });
    }
  });

  it("dropdowns for items, customers, suppliers and machines read from the Masters", () => {
    const fixedLists = ALL_SCREENS.flatMap((s) => s.tables.flatMap((t) => t.cols))
      .filter((c) => ["sku", "customer", "supplier", "material", "machine", "mixer", "filler", "sub"].includes(c.key) && c.type === "select")
      .filter((c) => !c.source);
    expect(fixedLists.map((c) => c.label)).toEqual([]);
  });
});

describe("production planning chain (saved records)", () => {
  // Records as they would be saved by users: Monthly Plan → Week → Day → Work Order.
  const saved = {
    [tableKey("monthly-plan", 0)]: [{ no: "SPD-MPP-001", planned: 1000, status: "Confirmed" }],
    [tableKey("weekly-schedule", 0)]: [
      { no: "SPD-WPP-001", plan: "SPD-MPP-001", week: "Week 1", qty: 600, status: "Confirmed" },
      { no: "SPD-WPP-002", plan: "SPD-MPP-001", week: "Week 2", qty: 400, status: "Draft" },
    ],
    [tableKey("daily-plan", 0)]: [{ no: "SPD-DPP-001", week: "SPD-WPP-001", planned: 300, status: "Confirmed" }],
    [tableKey("work-orders", 0)]: [{ no: "SPD-WO-001", daily: "SPD-DPP-001", planned: 300, status: "Planned" }],
  };

  it("finds the child records of a parent, with their quantities", () => {
    const weeks = childrenOf(saved, "monthly-plan", 0, "SPD-MPP-001");
    expect(weeks.map((w) => [w.id, w.qty])).toEqual([
      ["SPD-WPP-001", 600],
      ["SPD-WPP-002", 400],
    ]);
    expect(weeks[0]?.parentKey).toBe("planned");
    expect(childrenOf(saved, "daily-plan", 0, "SPD-DPP-001").map((c) => c.id)).toEqual(["SPD-WO-001"]);
  });

  it("reads saved rows, and an unsaved table is empty", () => {
    expect(rowsOf(saved, "weekly-schedule", 0)).toHaveLength(2);
    expect(rowsOf({}, "weekly-schedule", 0)).toEqual([]);
  });
});
