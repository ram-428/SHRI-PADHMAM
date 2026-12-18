import { describe, expect, it } from "vitest";

import { monthLabel, shiftMonth, splitWeeks, sumOf } from "@/features/customer-indent/definitions";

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

});
