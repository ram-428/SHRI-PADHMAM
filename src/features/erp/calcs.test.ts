import { describe, expect, it } from "vitest";

import {
  bomRequirement,
  cartons,
  completionPct,
  downtimeMinutes,
  exceedsTolerance,
  fillUnits,
  formatDuration,
  netProduction,
  outstandingPo,
  requiredHours,
  requiredShifts,
  shortage,
} from "./calcs";

describe("documented examples", () => {
  it("Module 2: 10,000 + 2,000 - 1,500 = 10,500, and never negative", () => {
    expect(netProduction(10000, 2000, 1500)).toBe(10500);
    expect(netProduction(100, 0, 500)).toBe(0);
  });
  it("Module 3: 10,000 PCS x 25 g = 250 KG", () => {
    expect(bomRequirement(10000, 25, "GM", "KG")).toBe(250);
  });
  it("Module 3: shortage of 500 KG with no stock", () => {
    expect(shortage(500, 0)).toBe(500);
  });
  it("Module 4: 1,000 KG ordered, 750 received -> 250 outstanding", () => {
    expect(outstandingPo(1000, 750)).toBe(250);
  });
  it("Module 5: 5% tolerance on 1,000 KG permits 1,050 KG", () => {
    expect(exceedsTolerance(1000, 1050, 5)).toBe(false);
    expect(exceedsTolerance(1000, 1060, 5)).toBe(true);
  });
  it("Module 7: 15.6 hours -> 2 shifts of 8 hours", () => {
    const hours = requiredHours(10000, 750, 85);
    expect(hours).toBeCloseTo(15.69, 1);
    expect(requiredShifts(hours, 8)).toBe(2);
  });
  it("Module 9: 595 units at 12 per carton -> 49 cartons + 7 loose", () => {
    expect(cartons(595, 12)).toEqual({ complete: 49, loose: 7 });
  });
  it("Module 9: 795 units from 400 KG at 503 g", () => {
    const r = fillUnits(400, 503);
    expect(r.units).toBe(795);
    expect(r.remainingKg).toBeCloseTo(0.115, 3);
  });
  it("Module 13: 10:30 to 12:15 is 1h 45m, and crosses midnight", () => {
    expect(formatDuration(downtimeMinutes("2026-11-04T10:30", "2026-11-04T12:15"))).toBe("1h 45m");
    expect(downtimeMinutes("2026-11-04T23:30", "2026-11-05T00:30")).toBe(60);
  });
  it("Module 14: zero demand does not divide by zero", () => {
    expect(completionPct(0, 0)).toBe(0);
    expect(completionPct(70000, 100000)).toBe(70);
  });
});
