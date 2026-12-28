// @vitest-environment node
import { MongoMemoryServer } from "mongodb-memory-server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { costCalc, freightNote, shortExcess } from "@/features/goods-receipts/definitions";
import { addDays } from "@/features/purchase-orders/definitions";

/** Goods receipt notes end to end: real actions against an in-memory MongoDB. */
const jar = new Map<string, string>();
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name)! } : undefined),
    set: (name: string, value: string, options?: { maxAge?: number }) => {
      if (options?.maxAge === 0 || value === "") jar.delete(name);
      else jar.set(name, value);
    },
  }),
  headers: async () => new Headers({ "x-forwarded-for": "10.0.0.1" }),
}));
vi.mock("nodemailer", () => ({
  default: { createTransport: () => ({ sendMail: async () => ({ messageId: "test" }) }) },
}));

let mongo: MongoMemoryServer;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  process.env.MONGODB_URI = mongo.getUri();
  process.env.MONGODB_DB = "erp_grn_test";
  process.env.ADMIN_EMAIL = "admin@test.local";
  process.env.ADMIN_PASSWORD = "Admin#Pass2026";
}, 120_000);

afterAll(async () => {
  const { resetDbForTests } = await import("@/server/db");
  await resetDbForTests();
  await mongo?.stop();
});

const errorOf = (r: {
  success: boolean;
  errors?: readonly { message: string }[];
  message?: string;
}) => (r.success ? null : (r.errors?.[0]?.message ?? r.message));

describe("goods receipt rules", () => {
  const header = { freight: "", freightBilled: "", freightAmount: 0, delivery: "", collection: 0, handling: 0 };
  const line = (received: number, rate: number, duty = 0, cess = 0, gst = 0) => ({ received, rate, duty, cess, gst });

  it("shows what was received against what was expected", () => {
    expect(shortExcess(10, 10)).toEqual({ text: "—", kind: "" });
    expect(shortExcess(10, 4)).toEqual({ text: "Short 6", kind: "short" });
    expect(shortExcess(10, 12.5)).toEqual({ text: "Excess 2.5", kind: "excess" });
    expect(shortExcess(10, null)).toEqual({ text: "—", kind: "" });
  });

  it("adds duty, cess and the charges to the landed cost, and leaves GST out", () => {
    const r = costCalc({ ...header, freight: "To pay", freightAmount: 100, delivery: "Door", handling: 20 }, [
      line(4, 25.5, 10, 5, 99),
    ]);
    expect(r.lines[0]).toMatchObject({ base: 102, duty: 10, cess: 5, gst: 99, freight: 100, handling: 20, total: 237, unit: 59.25 });
    expect(r.totals).toMatchObject({ base: 102, gst: 99, total: 237 });
  });

  it("charges supplier-paid freight only when the supplier's invoice includes it", () => {
    const billed = { ...header, freight: "Paid", freightBilled: "Supplier invoice includes freight", freightAmount: 50 };
    expect(costCalc(billed, [line(1, 100)]).totals.freight).toBe(50);
    expect(costCalc({ ...billed, freightBilled: "Supplier absorbs freight" }, [line(1, 100)]).totals.freight).toBe(0);
    expect(freightNote(billed)).toBe("Supplier-paid, charged in supplier invoice");
    expect(freightNote({ freight: "To pay", freightBilled: "" })).toBe("Buyer-paid (To Pay)");
  });

  it("charges collection for Godown pickup only", () => {
    expect(costCalc({ ...header, delivery: "Godown", collection: 30 }, [line(1, 100)]).totals.collection).toBe(30);
    expect(costCalc({ ...header, delivery: "Door", collection: 30 }, [line(1, 100)]).totals.collection).toBe(0);
  });

  it("spreads shared charges over the received lines by base value, to the paisa", () => {
    const r = costCalc({ ...header, freight: "To pay", freightAmount: 100, delivery: "Door" }, [
      line(1, 100),
      line(3, 100),
      line(0, 100), // nothing received on this one: no share
    ]);
    expect(r.lines.map((l) => l.freight)).toEqual([25, 75, 0]);
    const odd = costCalc({ ...header, freight: "To pay", freightAmount: 100, delivery: "Door" }, [line(1, 1), line(1, 1), line(1, 1)]);
    expect(odd.totals.freight).toBe(100);
  });
});

describe("goods receipt workflow", () => {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
  let poId = "";
  let item = "";
  let itemName = "";

  const receipt = (over: Record<string, unknown> = {}) => ({
    publicId: null,
    version: null,
    poPublicId: poId,
    date: today,
    documentNo: "INV-1",
    documentDate: today,
    gateNo: "G-1",
    gateDate: today,
    boxCount: "3",
    coaEnclosed: "Yes",
    certificate: "Received along with the consignment",
    transporter: "United Staff Transport",
    freight: "To pay",
    freightBilled: "",
    freightAmount: 100,
    delivery: "Door",
    collection: 0,
    handling: 20,
    lrNo: "LR-1",
    lrDate: today,
    lrDetails: "",
    purchaseType: "Domestic",
    lines: [{ poLine: 0, received: 4, batch: "B-1", mfg: "", expiry: "", duty: null, cess: null, gst: null }],
    ...over,
  });

  it("issues a purchase order with two delivery dates to receive against", async () => {
    const { signInAction } = await import("@/features/auth/actions");
    expect((await signInAction({ email: "admin@test.local", password: "Admin#Pass2026" })).success).toBe(true);
    const { getActor } = await import("@/server/session");
    const actor = (await getActor())!;
    const { getPoContext, getPurchaseOrder } = await import("@/server/services/purchase-orders");
    const { savePurchaseOrderAction, movePurchaseOrderAction } = await import("@/features/purchase-orders/actions");
    const context = await getPoContext(actor);
    const supplier = context.suppliers.find((s) => s.items.length > 0)!;
    const mapped = supplier.items[0]!;
    item = mapped.item;
    itemName = mapped.name;
    const { db } = await import("@/server/db");
    await (await db()).master("supplier-maps").updateOne(
      { supplier: supplier.id, "lines.item": item },
      { $set: { "lines.$.moq": "1" } },
    );
    const saved = await savePurchaseOrderAction({
      publicId: null,
      version: null,
      date: today,
      requisition: "",
      supplier: supplier.id,
      billTo: context.defaultParty,
      shipCategory: "Company",
      shipTo: context.defaultParty,
      lines: [
        { item, qty: 10, rate: 25.5, delivery: today },
        { item, qty: 6, rate: 25.5, delivery: addDays(today, 7) },
      ],
      terms: [{ title: "GST", text: "18%" }],
      specification: "Spec",
      despatchMode: "",
      deliveryNote: "",
      submit: false,
    });
    expect(saved.success).toBe(true);
    if (!saved.success) return;
    poId = saved.data.publicId;
    for (const action of ["submit", "approve", "issue"] as const) {
      const result = await movePurchaseOrderAction({
        publicId: poId,
        version: (await getPurchaseOrder(actor, poId)).version,
        action,
        reason: "",
      });
      expect(result.success).toBe(true);
    }
  }, 120_000);

  it("offers the issued order with the quantity still to receive on each delivery date", async () => {
    const { getActor } = await import("@/server/session");
    const { getGrnContext } = await import("@/server/services/goods-receipts");
    const context = await getGrnContext((await getActor())!);
    const order = context.orders.find((o) => o.publicId === poId)!;
    expect(order.lines.map((l) => [l.poLine, l.ordered, l.pending])).toEqual([
      [0, 10, 10],
      [1, 6, 6],
    ]);
    expect(context.suppliers.some((s) => s.id === order.supplierId)).toBe(true);
  });

  it("refuses a receipt that breaks a rule, saying why", async () => {
    const { saveGoodsReceiptAction } = await import("@/features/goods-receipts/actions");
    const line = receipt().lines[0]!;
    expect(errorOf(await saveGoodsReceiptAction(receipt({ lines: [] })))).toMatch(/at least one item/);
    expect(errorOf(await saveGoodsReceiptAction(receipt({ lines: [{ ...line, received: 11 }] })))).toMatch(
      /exceeds the outstanding quantity .* \(10 /,
    );
    expect(errorOf(await saveGoodsReceiptAction(receipt({ lines: [{ ...line, received: 0 }] })))).toMatch(
      /enter the received quantity/,
    );
    expect(errorOf(await saveGoodsReceiptAction(receipt({ lines: [{ ...line, poLine: 9 }] })))).toMatch(
      /choose an item and its delivery date/,
    );
    expect(errorOf(await saveGoodsReceiptAction(receipt({ lines: [line, line] })))).toMatch(/already on the receipt/);
    expect(errorOf(await saveGoodsReceiptAction(receipt({ date: addDays(today, -1) })))).toMatch(
      /not be before the PO date/,
    );
    expect(errorOf(await saveGoodsReceiptAction(receipt({ date: addDays(today, 1) })))).toMatch(/in the future/);
    expect(errorOf(await saveGoodsReceiptAction(receipt({ purchaseType: "" })))).toMatch(/Domestic or Imported/);
    expect(errorOf(await saveGoodsReceiptAction(receipt({ purchaseType: "Imported" })))).toMatch(
      /enter both Duty and Cess/,
    );
    expect(errorOf(await saveGoodsReceiptAction(receipt({ collection: 5 })))).toMatch(/Godown delivery only/);
    expect(errorOf(await saveGoodsReceiptAction(receipt({ freight: "", freightAmount: 10 })))).toMatch(
      /Paid or To Pay/,
    );
    expect(
      errorOf(await saveGoodsReceiptAction(receipt({ lines: [{ ...line, mfg: "2026-05-01", expiry: "2026-04-01" }] }))),
    ).toMatch(/expiry date must be on or after/);
  });

  let firstId = "";
  it("saves a receipt, numbers it and prices the landed cost", async () => {
    const { saveGoodsReceiptAction } = await import("@/features/goods-receipts/actions");
    const { getActor } = await import("@/server/session");
    const { getGoodsReceipt, listGoodsReceipts } = await import("@/server/services/goods-receipts");
    const saved = await saveGoodsReceiptAction(receipt());
    expect(saved.success).toBe(true);
    if (!saved.success) return;
    expect(saved.data.no).toMatch(/^HO-GRN-\d{2}-00001$/);
    firstId = saved.data.publicId;

    const actor = (await getActor())!;
    const grn = await getGoodsReceipt(actor, firstId);
    expect(grn).toMatchObject({ poNo: expect.stringMatching(/^HO-PO-/), transporter: "United Staff Transport", purchaseType: "Domestic" });
    expect(grn.lines[0]).toMatchObject({ poLine: 0, item, name: itemName, ordered: 10, pending: 10, received: 4 });
    // 4 × 25.50 = 102, plus 100 freight (To Pay) and 20 handling.
    expect(grn.lines[0]!.landed).toMatchObject({ base: 102, freight: 100, handling: 20, total: 222, unit: 55.5 });
    expect(grn.totals.total).toBe(222);
    expect(grn.company).toBeTruthy();
    expect((await listGoodsReceipts(actor))[0]).toMatchObject({ publicId: firstId, items: 1, total: 222 });
  });

  it("counts what was received, so the next receipt can only take the rest", async () => {
    const { saveGoodsReceiptAction } = await import("@/features/goods-receipts/actions");
    const { getActor } = await import("@/server/session");
    const { getGrnContext } = await import("@/server/services/goods-receipts");
    const actor = (await getActor())!;
    const pendingOf = async (editing?: string) =>
      (await getGrnContext(actor, editing)).orders.find((o) => o.publicId === poId)?.lines.map((l) => l.pending);
    expect(await pendingOf()).toEqual([6, 6]);
    // The receipt being changed does not count against itself.
    expect(await pendingOf(firstId)).toEqual([10, 6]);

    const line = (poLine: number, received: number) => ({ poLine, received, batch: "", mfg: "", expiry: "", duty: null, cess: null, gst: null });
    expect(errorOf(await saveGoodsReceiptAction(receipt({ lines: [line(0, 7)] })))).toMatch(/\(6 /);
    const second = await saveGoodsReceiptAction(receipt({ lines: [line(0, 6), line(1, 6)], freight: "", freightAmount: 0, handling: 0 }));
    expect(second.success).toBe(true);
    if (second.success) expect(second.data.no).toMatch(/00002$/);
    // Everything is received: the order is no longer offered for a new receipt…
    expect(await pendingOf()).toBeUndefined();
    // …but its saved receipt can still be opened for correction.
    expect(await pendingOf(firstId)).toEqual([4]);
  });

  it("corrects a saved receipt, keeping its items fixed and guarding against stale saves", async () => {
    const { saveGoodsReceiptAction } = await import("@/features/goods-receipts/actions");
    const { getActor } = await import("@/server/session");
    const { getGoodsReceipt } = await import("@/server/services/goods-receipts");
    const actor = (await getActor())!;
    const grn = await getGoodsReceipt(actor, firstId);
    const base = receipt({ publicId: firstId, version: grn.version });
    const line = base.lines[0]!;

    // 5 is more than the 4 still outstanding on the order once the second receipt is counted.
    expect(errorOf(await saveGoodsReceiptAction({ ...base, lines: [{ ...line, received: 5 }] }))).toMatch(/exceeds the outstanding/);
    expect(errorOf(await saveGoodsReceiptAction({ ...base, lines: [{ ...line, poLine: 1 }] }))).toMatch(
      /cannot be added or removed/,
    );
    const edited = await saveGoodsReceiptAction({ ...base, lines: [{ ...line, received: 3, batch: "B-2" }] });
    expect(edited.success).toBe(true);
    const after = await getGoodsReceipt(actor, firstId);
    expect(after.lines[0]).toMatchObject({ received: 3, batch: "B-2" });
    expect(after.history.map((h) => h.action)).toEqual(["Goods receipt recorded", "Receipt details updated"]);
    // The earlier copy is out of date now.
    expect(errorOf(await saveGoodsReceiptAction({ ...base, lines: [{ ...line, received: 2 }] }))).toMatch(
      /changed by someone else/,
    );
  });

  it("refuses a receipt on an order that is not approved or issued", async () => {
    const { saveGoodsReceiptAction } = await import("@/features/goods-receipts/actions");
    const { db } = await import("@/server/db");
    // An approved order (not yet issued to the supplier) can still be received against.
    await (await db()).purchaseOrders.updateOne({ publicId: poId }, { $set: { status: "Approved" } });
    const { getActor } = await import("@/server/session");
    const { getGrnContext } = await import("@/server/services/goods-receipts");
    expect((await getGrnContext((await getActor())!)).orders.some((o) => o.publicId === poId)).toBe(true);
    await (await db()).purchaseOrders.updateOne({ publicId: poId }, { $set: { status: "Cancelled" } });
    expect(errorOf(await saveGoodsReceiptAction(receipt({ lines: [{ poLine: 1, received: 1, batch: "", mfg: "", expiry: "", duty: null, cess: null, gst: null }] })))).toMatch(
      /cancelled cannot receive material/,
    );
  });

  it("is permission-gated: a Super Admin passes, a role without the permission does not", async () => {
    const { PERMISSIONS } = await import("@/constants/permissions");
    const { hasPermission } = await import("@/lib/authorization");
    const { getActor } = await import("@/server/session");
    const { grnRights } = await import("@/server/services/goods-receipts");
    const actor = (await getActor())!;
    expect(grnRights(actor)).toEqual({ create: true, edit: true, export: true });
    const none = { ...actor, permissions: new Set<never>(), user: { ...actor.user, role: { ...actor.user.role, isSuperAdmin: false } } };
    expect(hasPermission(none as typeof actor, PERMISSIONS.GOODS_RECEIPT.VIEW)).toBe(false);
    expect(grnRights(none as typeof actor)).toEqual({ create: false, edit: false, export: false });
  });
});
