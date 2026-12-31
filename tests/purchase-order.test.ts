// @vitest-environment node
import { MongoMemoryServer } from "mongodb-memory-server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import {
  allowedActions,
  cleanNumber,
  despatchSchedule,
  moqShortfall,
  orderTotal,
  paymentTerm,
  pdfFileName,
  poDate,
  poDateTime,
  priceOn,
  standardTerms,
  supplierTerms,
  type PoContext,
} from "@/features/purchase-orders/definitions";

/** Purchase orders end to end: real actions against an in-memory MongoDB. */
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
  process.env.MONGODB_DB = "erp_po_test";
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

describe("purchase order rules", () => {
  const all = { create: true, edit: true, approve: true };

  it("offers only the steps allowed by the status and the user's rights", () => {
    expect(allowedActions("Draft", all)).toEqual(["submit", "cancel"]);
    expect(allowedActions("Pending Approval", all)).toEqual(["approve", "reject", "cancel"]);
    expect(allowedActions("Approved", all)).toEqual(["issue", "cancel"]);
    expect(allowedActions("Cancelled", all)).toEqual([]);
    const buyer = { create: true, edit: true, approve: false };
    expect(allowedActions("Pending Approval", buyer)).toEqual([]);
    expect(allowedActions("Draft", buyer)).toEqual(["submit", "cancel"]);
  });

  it("prints dates as DD-MMM-YYYY and the despatch schedule as entered, and names the PDF", () => {
    expect(poDate("2026-12-21")).toBe("21-Dec-2026");
    expect(poDate("")).toBe("");
    expect(poDateTime(new Date(2026, 11, 21, 15, 5).toISOString())).toBe("21-Dec-2026, 03:05 pm");
    const line = (name: string, qty: number, delivery: string) => ({ name, qty, uom: "KG", delivery });
    // One row per line, in the order entered, even when the dates are the same or an item repeats.
    expect(
      despatchSchedule([
        line("A", 10, "2026-12-20"),
        line("B", 5.5, "2026-12-20"),
        line("A", 4, "2027-01-05"),
      ]),
    ).toEqual([
      { name: "A", qty: 10, uom: "KG", date: "20-Dec-2026" },
      { name: "B", qty: 5.5, uom: "KG", date: "20-Dec-2026" },
      { name: "A", qty: 4, uom: "KG", date: "05-Jan-2027" },
    ]);
    expect(pdfFileName("SPI-2627-160", "Liquitint Red (Make: X/Y)")).toBe(
      "SPI2627160_Liquitint Red (Make  X Y)",
    );
  });

  it("checks the minimum order quantity against the item's total over all lines", () => {
    const items = [{ item: "A", name: "Item A", uom: "KG", moq: 500 }, { item: "B", name: "Item B", uom: "KG", moq: 0 }];
    expect(moqShortfall([{ item: "A", qty: 15 }], items)).toMatch(
      /Item A: the total quantity ordered \(15 KG\) is below the Minimum Order Quantity \(MOQ\) of 500 KG/,
    );
    expect(moqShortfall([{ item: "A", qty: 300 }, { item: "A", qty: 200 }], items)).toBeNull();
    expect(moqShortfall([{ item: "A", qty: 500 }], items)).toBeNull();
    expect(moqShortfall([{ item: "B", qty: 1 }], items)).toBeNull(); // no MOQ set
  });

  it("builds an order's terms from the supplier's, with the payment line after GST", () => {
    expect(standardTerms().map((t) => t.title)).toEqual([
      "Quality", "Packing", "Forwarding", "Delivery", "Insurance", "Freight", "GST", "Credit Days", "Documents", "Validity",
    ]);
    expect(standardTerms()[7]!.text).toBe("30 Days from the date of Invoice");
    const own = supplierTerms(
      { termPacking: "Drums", termInsurance: "  ", termGst: "5%" },
      paymentTerm("Advance Payment", "", "50"),
    );
    expect(own.find((t) => t.title === "Packing")!.text).toBe("Drums");
    expect(own.some((t) => t.title === "Insurance")).toBe(false);
    expect(own[own.findIndex((t) => t.title === "GST") + 1]).toEqual({
      title: "Payment Terms",
      text: "50% advance payment",
    });
  });

  it("lets only a number be typed as a quantity or price", () => {
    expect(cleanNumber("12abc-+e", 3)).toBe("12");
    expect(cleanNumber("1,000", 3)).toBe("1000");
    expect(cleanNumber("10.12345", 3)).toBe("10.123");
    expect(cleanNumber("1.2.3", 3)).toBe("1.23");
    expect(cleanNumber("10.", 3)).toBe("10.");
    expect(cleanNumber("10.5", 0)).toBe("10");
    expect(cleanNumber("₹ 6,500.50", 4)).toBe("6500.50");
  });

  it("totals lines and uses the price in force on the order date", () => {
    expect(orderTotal([{ qty: 3, rate: 0.1 }, { qty: 2, rate: 100 }])).toBe(200.3);
    const mapped = {
      price: "120",
      effectiveFrom: "2026-06-01",
      priceHistory: [{ price: "100", effectiveFrom: "2026-01-01", effectiveTo: "2026-05-31" }],
    };
    expect(priceOn(mapped, "2026-07-01")).toBe("120");
    expect(priceOn(mapped, "2026-03-15")).toBe("100");
    expect(priceOn(mapped, "2025-12-31")).toBe("");
  });
});

describe("purchase order workflow", () => {
  let context: PoContext;

  it("builds the form from the Supplier, Item and Supplier–Item Mapping masters", async () => {
    const { signInAction } = await import("@/features/auth/actions");
    expect(
      (await signInAction({ email: "admin@test.local", password: "Admin#Pass2026" })).success,
    ).toBe(true);
    const { getActor } = await import("@/server/session");
    const { getPoContext } = await import("@/server/services/purchase-orders");
    context = await getPoContext((await getActor())!);
    expect(context.suppliers.some((s) => s.items.length > 0)).toBe(true);
    expect(context.defaultParty).toBe("branch:HO");
  }, 60_000);

  it("saves, submits, approves and issues an order, refusing anything out of turn", async () => {
    const { savePurchaseOrderAction, movePurchaseOrderAction } = await import(
      "@/features/purchase-orders/actions"
    );
    const { getActor } = await import("@/server/session");
    const { getPurchaseOrder, listPurchaseOrders } = await import(
      "@/server/services/purchase-orders"
    );
    const actor = (await getActor())!;
    const supplier = context.suppliers.find((s) => s.items.length > 0)!;
    const item = supplier.items[0]!;
    const order = {
      publicId: null,
      version: null,
      date: "2026-12-14",
      requisition: "",
      supplier: supplier.id,
      billTo: context.defaultParty,
      shipCategory: "Company" as const,
      shipTo: context.defaultParty,
      lines: [{ item: item.item, qty: 10, rate: 25.5, delivery: "2026-12-20" }],
      terms: [{ title: "GST", text: "18%" }],
      specification: "Spec",
      despatchMode: "Thru courier service",
      deliveryNote: "",
      submit: false,
    };

    expect(errorOf(await savePurchaseOrderAction({ ...order, lines: [] }))).toMatch(
      /at least one product/,
    );
    expect(
      errorOf(
        await savePurchaseOrderAction({
          ...order,
          lines: [{ ...order.lines[0]!, item: "ITM9999" }],
        }),
      ),
    ).toMatch(/mapped to/);
    expect(
      errorOf(
        await savePurchaseOrderAction({
          ...order,
          lines: [{ ...order.lines[0]!, delivery: "2026-12-01" }],
        }),
      ),
    ).toMatch(/on or after the PO date/);

    // Minimum Order Quantity from Supplier–Item Mapping: the item's total over all lines must reach it.
    const { db } = await import("@/server/db");
    const maps = (await db()).master("supplier-maps");
    const setMoq = (moq: string) =>
      maps.updateOne(
        { supplier: supplier.id, "lines.item": item.item },
        { $set: { "lines.$.moq": moq } },
      );
    await setMoq("50");
    expect(errorOf(await savePurchaseOrderAction(order))).toMatch(
      /total quantity ordered \(10 .*\) is below the Minimum Order Quantity \(MOQ\) of 50/,
    );
    const split = [
      { ...order.lines[0]!, qty: 30 },
      { ...order.lines[0]!, qty: 30, delivery: "2026-12-27" },
    ];
    expect(errorOf(await savePurchaseOrderAction({ ...order, lines: [split[0]!] }))).toMatch(
      /below the Minimum Order Quantity/,
    );
    const reached = await savePurchaseOrderAction({ ...order, lines: split }); // 60 ≥ 50
    expect(reached.success).toBe(true);
    if (reached.success)
      await (await db()).purchaseOrders.deleteOne({ publicId: reached.data.publicId }); // keep PO number 00001 free
    await setMoq("1");

    const saved = await savePurchaseOrderAction(order);
    expect(saved.success).toBe(true);
    if (!saved.success) return;
    expect(saved.data.no).toMatch(/^HO-PO-\d{2}-00001$/);
    const { publicId } = saved.data;

    const step = async (action: "submit" | "approve" | "reject" | "issue" | "cancel", reason = "") =>
      movePurchaseOrderAction({
        publicId,
        version: (await getPurchaseOrder(actor, publicId)).version,
        action,
        reason,
      });

    const draft = await getPurchaseOrder(actor, publicId);
    expect(draft.total).toBe(255);
    // The header names the company only; the creator's contact and the item's SAP code are stored.
    expect(draft.issuer.name).toBe(context.issuer.name);
    expect(draft.issuer.name).not.toContain("Head Office");
    expect(draft.contact.email).toBe("admin@test.local");
    expect(draft.lines[0]).toMatchObject({ sap: item.sap, specs: item.specs });
    expect(errorOf(await step("issue"))).toMatch(/cannot take this step/);
    expect((await step("submit")).success).toBe(true);
    // The draft's version is now out of date.
    expect(
      errorOf(
        await movePurchaseOrderAction({
          publicId,
          version: draft.version,
          action: "approve",
          reason: "",
        }),
      ),
    ).toMatch(/changed by someone else/);
    expect(errorOf(await step("reject"))).toMatch(/Enter a reason/);
    expect((await step("reject", "Price too high")).success).toBe(true);

    const rejected = await getPurchaseOrder(actor, publicId);
    const resent = await savePurchaseOrderAction({
      ...order,
      publicId,
      version: rejected.version,
      submit: true,
    });
    expect(resent.success).toBe(true);
    expect(
      errorOf(
        await savePurchaseOrderAction({
          ...order,
          publicId,
          version: (await getPurchaseOrder(actor, publicId)).version,
        }),
      ),
    ).toMatch(/cannot be changed/);
    expect((await step("approve")).success).toBe(true);
    expect((await step("issue")).success).toBe(true);

    const issued = await getPurchaseOrder(actor, publicId);
    expect(issued.status).toBe("Issued");
    expect(issued.history.map((h) => h.action)).toEqual([
      "Draft saved",
      "Submitted for approval",
      "Rejected",
      "Submitted for approval",
      "Approved",
      "Issued to supplier",
    ]);
    expect((await listPurchaseOrders(actor))[0]).toMatchObject({ publicId, total: 255 });

    // An order saved before these details were kept gets them when it is read.
    await (await db()).purchaseOrders.updateOne(
      { publicId },
      {
        $unset: { creator: "", "lines.0.sap": "", "lines.0.specs": "" },
        $set: { "issuer.name": `${context.issuer.name} - Head Office` },
      },
    );
    const old = await getPurchaseOrder(actor, publicId);
    expect(old.issuer.name).toBe(context.issuer.name);
    expect(old.contact.email).toBe("admin@test.local");
    expect(old.lines[0]).toMatchObject({ sap: item.sap, specs: item.specs });

    // Material can be sent straight to a subcontractor: a Contractor Master record, to its address.
    const { saveMasterAction } = await import("@/features/masters/actions");
    expect((await saveMasterAction({
      slug: "contractors",
      id: null,
      active: true,
      values: {
        name: "ABC Engineering Works", gst: "", jobWork: "Moulding", contactPerson: "", phone: "", email: "", address1: "12 Industrial Estate",
        address2: "", city: "Puducherry", district: "", state: "Puducherry", pincode: "605001", country: "India", remarks: "",
      },
    })).success).toBe(true);
    const { getPoContext } = await import("@/server/services/purchase-orders");
    const subcontractor = (await getPoContext(actor)).shipTo.Subcontractor[0]!;
    expect(subcontractor).toMatchObject({ name: "ABC Engineering Works", city: "Puducherry", pin: "605001" });
    const sent = await savePurchaseOrderAction({
      ...order,
      shipCategory: "Subcontractor",
      shipTo: subcontractor.key,
    });
    expect(sent.success).toBe(true);
    if (sent.success)
      expect((await getPurchaseOrder(actor, sent.data.publicId)).shipTo.name).toBe(
        subcontractor.name,
      );

    // The next order takes the next number.
    const second = await savePurchaseOrderAction(order);
    expect(second.success && second.data.no).toMatch(/00003$/);

    // An approved order can be changed, but then has to be approved again.
    if (second.success) {
      const id = second.data.publicId;
      const move = async (action: "submit" | "approve") =>
        movePurchaseOrderAction({
          publicId: id,
          version: (await getPurchaseOrder(actor, id)).version,
          action,
          reason: "",
        });
      expect((await move("submit")).success).toBe(true);
      expect((await move("approve")).success).toBe(true);
      const amended = await savePurchaseOrderAction({
        ...order,
        publicId: id,
        version: (await getPurchaseOrder(actor, id)).version,
        requisition: "PR-AMENDED",
      });
      expect(amended.success && amended.data.status).toBe("Draft");
      const after = await getPurchaseOrder(actor, id);
      expect(after.requisition).toBe("PR-AMENDED");
      expect(after.history.at(-1)?.action).toBe("Amended, back to draft");
    }
  }, 60_000);

  it("is refused to a signed-out visitor", async () => {
    jar.clear();
    const { movePurchaseOrderAction } = await import("@/features/purchase-orders/actions");
    const result = await movePurchaseOrderAction({
      publicId: "po_x",
      version: "",
      action: "approve",
      reason: "",
    });
    expect(result.success).toBe(false);
  });
});
