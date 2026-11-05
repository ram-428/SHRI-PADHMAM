import { describe, expect, it } from "vitest";

import { childrenOf, idKeyOf, rowsOf, seedRows } from "./erp-data";
import { ALL_SCREENS, getScreen } from "./index";

const num = (v: unknown) => Number(v) || 0;
const text = (v: unknown) => String(v ?? "");

describe("production planning chain (seed data)", () => {
  const monthly = seedRows("monthly-plan", 0);
  const weekly = seedRows("weekly-schedule", 0);
  const daily = seedRows("daily-plan", 0);
  const orders = seedRows("work-orders", 0);

  it("every reference points at an existing parent", () => {
    for (const screen of ALL_SCREENS) {
      screen.tables.forEach((table, ti) => {
        for (const col of table.cols.filter((c) => c.type === "ref" && c.ref)) {
          const spec = col.ref!;
          const parentTable = getScreen(spec.screen)!.tables[spec.table ?? 0]!;
          const ids = new Set(seedRows(spec.screen, spec.table ?? 0).map((r) => text(r[idKeyOf(parentTable)])));
          for (const row of seedRows(screen.slug, ti)) expect(ids.has(text(row[col.key])), `${screen.slug}.${col.key}=${row[col.key]}`).toBe(true);
        }
      });
    }
  });

  it("weeks never exceed their monthly plan", () => {
    for (const plan of monthly) {
      const total = weekly.filter((w) => w.plan === plan.no).reduce((t, w) => t + num(w.qty), 0);
      expect(total).toBeLessThanOrEqual(num(plan.planned));
    }
  });

  it("days never exceed their week", () => {
    for (const week of weekly) {
      const total = daily.filter((d) => d.week === week.no).reduce((t, d) => t + num(d.planned), 0);
      expect(total).toBeLessThanOrEqual(num(week.qty));
    }
  });

  it("inherited values match the parent, and a work order comes from a confirmed daily plan", () => {
    for (const wo of orders) {
      const d = daily.find((x) => x.no === wo.daily)!;
      expect(d.status).toBe("Confirmed");
      expect([wo.sku, wo.batch, wo.date, num(wo.planned), wo.machine]).toEqual([d.sku, d.batch, d.date, num(d.planned), d.filler]);
      expect(wo.branch).toBe(d.branch);
    }
    for (const d of daily) {
      const w = weekly.find((x) => x.no === d.week)!;
      expect([d.sku, d.plan, num(d.weekQty)]).toEqual([w.sku, w.plan, num(w.qty)]);
    }
  });

  it("finds child records and keeps one work order per daily plan", () => {
    const kids = childrenOf({}, "daily-plan", 0, "SPD-DPP-001");
    expect(kids.map((k) => k.id)).toEqual(["SPD-WO-001"]);
    expect(new Set(orders.map((o) => o.daily)).size).toBe(orders.length);
    expect(rowsOf({}, "weekly-schedule", 0)).toHaveLength(weekly.length);
  });
});
