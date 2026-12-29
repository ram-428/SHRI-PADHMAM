// @vitest-environment node
import { MongoMemoryServer } from "mongodb-memory-server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { acceptedValue, lineDecision, receiptDecision } from "@/features/grn-qc/definitions";
import { addDays } from "@/features/purchase-orders/definitions";
import { issueValue } from "@/features/stock-register/definitions";

/** GRN QC and the Stock Register end to end: real actions against an in-memory MongoDB. */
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
  process.env.MONGODB_DB = "erp_qc_test";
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

describe("inspection rules", () => {
  it("decides a line and a receipt from the accepted quantity", () => {
    expect(lineDecision(10, 10)).toBe("Approved");
    expect(lineDecision(10, 4)).toBe("Partially Approved");
    expect(lineDecision(10, 0)).toBe("Rejected");
    expect(receiptDecision([{ accepted: 4, rejected: 6 }, { accepted: 5, rejected: 0 }])).toBe("Partially Approved");
    expect(receiptDecision([{ accepted: 5, rejected: 0 }])).toBe("Approved");
    expect(receiptDecision([{ accepted: 0, rejected: 5 }])).toBe("Rejected");
  });

  it("values the accepted quantity at its share of the line cost", () => {
    expect(acceptedValue(240, 4, 4)).toBe(240);
    expect(acceptedValue(240, 4, 1)).toBe(60);
    expect(acceptedValue(240, 4, 0)).toBe(0);
    // Issuing the last of a lot takes what is left, never a rounded share.
    expect(issueValue({ accepted: 3, value: 100 }, 3, 100, 1)).toBe(33.33);
    expect(issueValue({ accepted: 3, value: 100 }, 2, 66.67, 2)).toBe(66.67);
  });
});

describe("goods receipt inspection and stock", () => {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
  let poId = "";
  let grnId = "";
  let grnNo = "";
  let item = "";

  const receiptInput = (lines: { poLine: number; received: number }[]) => ({
    publicId: null,
    version: null,
    poPublicId: poId,
    date: today,
    documentNo: "INV-1",
    documentDate: today,
    gateNo: "",
    gateDate: "",
    boxCount: "",
    transporter: "",
    freight: "To pay",
    freightBilled: "",
    freightAmount: 100,
    delivery: "Door",
    collection: 0,
    handling: 20,
    lrNo: "",
    lrDate: "",
    lrDetails: "",
    purchaseType: "Domestic",
    lines: lines.map((l) => ({ ...l, batch: "B-1", mfg: "", expiry: "", duty: null, cess: null, gst: null })),
  });
  const test = (method = "TM-01") => ({
    name: "Visual appearance",
    specification: "As per specification",
    method,
    observation: "Clear",
  });
  const inspection = (over: Record<string, unknown> = {}) => ({
    poLine: 0,
    testingDate: today,
    samplesChecked: "5",
    tests: [test()],
    coaEnclosed: "",
    certificate: "",
    certificateId: "",
    certificateName: "",
    remarks: "Meets specification",
    testedBy: "QC One",
    approvedBy: "QA One",
    accepted: 4,
    reason: "",
    ...over,
  });
  const qc = (lines: unknown[], action: "Approve" | "Reject" = "Approve") => ({
    grnPublicId: grnId,
    action,
    lines: lines as never,
  });

  it("sets up an issued order and a receipt of 4 against its first delivery", async () => {
    const { signInAction } = await import("@/features/auth/actions");
    expect((await signInAction({ email: "admin@test.local", password: "Admin#Pass2026" })).success).toBe(true);
    const { getActor } = await import("@/server/session");
    const actor = (await getActor())!;
    const { getPoContext, getPurchaseOrder } = await import("@/server/services/purchase-orders");
    const { savePurchaseOrderAction, movePurchaseOrderAction } = await import("@/features/purchase-orders/actions");
    const context = await getPoContext(actor);
    const supplier = context.suppliers.find((s) => s.items.length > 0)!;
    item = supplier.items[0]!.item;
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
    const { saveGoodsReceiptAction } = await import("@/features/goods-receipts/actions");
    const made = await saveGoodsReceiptAction(receiptInput([{ poLine: 0, received: 4 }]));
    expect(made.success).toBe(true);
    if (!made.success) return;
    grnId = made.data.publicId;
    grnNo = made.data.no;
  }, 120_000);

  it("lists the receipt as pending and offers a blank report with an IR number", async () => {
    const { getActor } = await import("@/server/session");
    const actor = (await getActor())!;
    const { listGrnQc, getQcSheet } = await import("@/server/services/grn-qc");
    expect((await listGrnQc(actor)).find((r) => r.publicId === grnId)?.status).toBe("Pending");
    const sheet = await getQcSheet(actor, grnId);
    expect(sheet.status).toBe("Pending");
    expect(sheet.lines[0]).toMatchObject({ received: 4, accepted: null, irNo: `IR-${grnNo}-01` });
    expect(sheet.lines[0]!.tests.length).toBeGreaterThan(0);
  });

  it("shows no stock before the inspection", async () => {
    const { getActor } = await import("@/server/session");
    const { getStockRegister } = await import("@/server/services/stock-register");
    const data = await getStockRegister((await getActor())!);
    expect(data.statement).toEqual([]);
    expect(data.lots).toEqual([]);
  });

  it("refuses an inspection that breaks a rule, saying why", async () => {
    const { saveGrnQcAction } = await import("@/features/grn-qc/actions");
    expect(errorOf(await saveGrnQcAction(qc([inspection({ testingDate: addDays(today, 1) })])))).toMatch(/testing date/);
    expect(errorOf(await saveGrnQcAction(qc([inspection({ samplesChecked: "" })])))).toMatch(/samples checked/);
    expect(errorOf(await saveGrnQcAction(qc([inspection({ tests: [test("")] })])))).toMatch(/complete the test method and observation/);
    expect(errorOf(await saveGrnQcAction(qc([inspection({ coaEnclosed: "Maybe" })])))).toMatch(/COI\/COA Enclosed/);
    expect(errorOf(await saveGrnQcAction(qc([inspection({ certificate: "Whatever" })])))).toMatch(/Test Certificate/);
    expect(errorOf(await saveGrnQcAction(qc([inspection({ remarks: "" })])))).toMatch(/remarks/);
    expect(errorOf(await saveGrnQcAction(qc([inspection({ testedBy: "" })])))).toMatch(/QC tester/);
    expect(errorOf(await saveGrnQcAction(qc([inspection({ accepted: 5 })])))).toMatch(/between 0 and 4/);
    expect(errorOf(await saveGrnQcAction(qc([inspection({ accepted: 1 })])))).toMatch(/reason for the rejected quantity/);
    expect(errorOf(await saveGrnQcAction(qc([inspection({ accepted: 0, reason: "Others" })])))).toMatch(/No material is accepted/);
    expect(errorOf(await saveGrnQcAction(qc([inspection({ accepted: 2, reason: "Others" })], "Reject")))).toMatch(/Reject needs accepted quantity 0/);
    expect(errorOf(await saveGrnQcAction(qc([])))).toBeTruthy();
  });

  it("tests a mapped item on its mapped characteristics and standards only", async () => {
    const { saveGrnQcAction } = await import("@/features/grn-qc/actions");
    const { getActor } = await import("@/server/session");
    const actor = (await getActor())!;
    const { getSelectedBranch } = await import("@/server/branch-context");
    const branch = await getSelectedBranch(actor);
    const { db } = await import("@/server/db");
    const maps = (await db()).master("item-characteristics");
    const mapping = {
      branch: branch.code,
      item,
      isDeleted: false,
      specifications: [
        { characteristicId: "c1", characteristic: "Assay", standard: "98 - 100 %" },
        { characteristicId: "c2", characteristic: "pH", standard: "6.5 - 7.5" },
      ],
    };
    const { insertedId } = await maps.insertOne(mapping as never);
    try {
      const { getQcSheet } = await import("@/server/services/grn-qc");
      const sheet = await getQcSheet(actor, grnId);
      expect(sheet.lines[0]!.tests).toEqual([
        { name: "Assay", specification: "98 - 100 %", method: "", observation: "" },
        { name: "pH", specification: "6.5 - 7.5", method: "", observation: "" },
      ]);
      const mapped = (name: string, specification: string) => ({ ...test(), name, specification });
      // One of the two mapped characteristics missing.
      expect(errorOf(await saveGrnQcAction(qc([inspection({ tests: [mapped("Assay", "98 - 100 %")] })])))).toMatch(
        /every mapped characteristic/,
      );
      // A characteristic that is not mapped to the item.
      expect(
        errorOf(await saveGrnQcAction(qc([inspection({ tests: [mapped("Assay", ""), mapped("Colour", "")] })]))),
      ).toMatch(/not mapped to this item/);
      // Repeating one characteristic does not satisfy the other.
      expect(
        errorOf(await saveGrnQcAction(qc([inspection({ tests: [mapped("Assay", ""), mapped("Assay", "")] })]))),
      ).toMatch(/once/);
    } finally {
      await maps.deleteOne({ _id: insertedId } as never);
    }
  });

  it("approves 3 of the 4 received and stocks the accepted quantity at landed cost", async () => {
    const { saveGrnQcAction } = await import("@/features/grn-qc/actions");
    const saved = await saveGrnQcAction(qc([inspection({ accepted: 3, reason: "Supplier Wastage" })]));
    expect(saved.success).toBe(true);

    const { getActor } = await import("@/server/session");
    const actor = (await getActor())!;
    const { getQcSheet, listGrnQc } = await import("@/server/services/grn-qc");
    expect((await listGrnQc(actor)).find((r) => r.publicId === grnId)?.status).toBe("Partially Approved");
    const line = (await getQcSheet(actor, grnId)).lines[0]!;
    // Landed cost of 4: 102 base + 100 freight + 20 handling = 222; 3 of 4 = 166.50.
    expect(line).toMatchObject({ accepted: 3, rejected: 1, reason: "Supplier Wastage", value: 166.5 });

    const { getStockRegister } = await import("@/server/services/stock-register");
    const data = await getStockRegister(actor);
    expect(data.statement).toHaveLength(1);
    expect(data.statement[0]).toMatchObject({ item, qty: 3, value: 166.5 });
    expect(data.transactions[0]).toMatchObject({ type: "GRN QC", qtyIn: 3, qtyOut: 0, grnNo });
    expect(data.lots[0]).toMatchObject({ available: 3, accepted: 3 });
  });

  it("inspects a receipt only once", async () => {
    const { saveGrnQcAction } = await import("@/features/grn-qc/actions");
    expect(errorOf(await saveGrnQcAction(qc([inspection({ accepted: 3, reason: "Others" })])))).toMatch(/already been inspected/);
  });

  it("locks an inspected receipt against changes and reports its QC status", async () => {
    const { getActor } = await import("@/server/session");
    const actor = (await getActor())!;
    const { getGoodsReceipt, listGoodsReceipts } = await import("@/server/services/goods-receipts");
    const detail = await getGoodsReceipt(actor, grnId);
    expect(detail.qcStatus).toBe("Partially Approved");
    expect((await listGoodsReceipts(actor)).find((r) => r.publicId === grnId)?.qcStatus).toBe("Partially Approved");
    const { saveGoodsReceiptAction } = await import("@/features/goods-receipts/actions");
    const edit = await saveGoodsReceiptAction({
      ...receiptInput([{ poLine: 0, received: 4 }]),
      publicId: grnId,
      version: detail.version,
    });
    expect(errorOf(edit)).toMatch(/has been inspected/);
  });

  it("issues material from the lot and refuses more than is there", async () => {
    const { recordMaterialIssueAction } = await import("@/features/stock-register/actions");
    const { getActor } = await import("@/server/session");
    const actor = (await getActor())!;
    const { getStockRegister } = await import("@/server/services/stock-register");
    const lotId = (await getStockRegister(actor)).lots[0]!.id;

    expect(errorOf(await recordMaterialIssueAction({ lotId, date: today, qty: 4, ref: "PROD-1" }))).toMatch(/Only 3/);
    expect(errorOf(await recordMaterialIssueAction({ lotId, date: today, qty: 1, ref: "" }))).toMatch(/reference/);
    expect(errorOf(await recordMaterialIssueAction({ lotId, date: addDays(today, 1), qty: 1, ref: "PROD-1" }))).toMatch(/issue date/);
    expect(errorOf(await recordMaterialIssueAction({ lotId: "nope:0", date: today, qty: 1, ref: "PROD-1" }))).toMatch(/available QC-accepted batch/);

    const issued = await recordMaterialIssueAction({ lotId, date: today, qty: 1, ref: "PROD-1" });
    expect(issued.success).toBe(true);
    let data = await getStockRegister(actor);
    // 1 of 3 at 166.50 → 55.50 out, 111.00 left.
    expect(data.statement[0]).toMatchObject({ qty: 2, value: 111 });
    expect(data.transactions[0]).toMatchObject({ type: "Material Issue", qtyOut: 1, ref: "PROD-1", value: 55.5 });

    // The rest of the lot takes what is left, to the paisa, and the item leaves the statement.
    expect((await recordMaterialIssueAction({ lotId, date: today, qty: 2, ref: "PROD-2" })).success).toBe(true);
    data = await getStockRegister(actor);
    expect(data.statement).toEqual([]);
    expect(data.lots).toEqual([]);
    expect(data.transactions.filter((t) => t.type === "Material Issue").reduce((s, t) => s + t.value, 0)).toBe(166.5);
  });

  it("rejects a whole second receipt: nothing reaches stock", async () => {
    const { saveGoodsReceiptAction } = await import("@/features/goods-receipts/actions");
    const made = await saveGoodsReceiptAction(receiptInput([{ poLine: 1, received: 2 }]));
    expect(made.success).toBe(true);
    if (!made.success) return;
    grnId = made.data.publicId;
    const { saveGrnQcAction } = await import("@/features/grn-qc/actions");
    const saved = await saveGrnQcAction(
      qc([inspection({ poLine: 1, accepted: 0, reason: "Supplier Wastage" })], "Reject"),
    );
    expect(saved.success).toBe(true);
    const { getActor } = await import("@/server/session");
    const actor = (await getActor())!;
    const { listGrnQc } = await import("@/server/services/grn-qc");
    expect((await listGrnQc(actor)).find((r) => r.publicId === grnId)?.status).toBe("Rejected");
    const { getStockRegister } = await import("@/server/services/stock-register");
    expect((await getStockRegister(actor)).statement).toEqual([]);
  });

  it("is permission-gated", async () => {
    const { getActor } = await import("@/server/session");
    const actor = (await getActor())!;
    const none = { ...actor, user: { ...actor.user, role: { ...actor.user.role, isSuperAdmin: false } }, permissions: new Set<string>() };
    const { listGrnQc, saveGrnQc } = await import("@/server/services/grn-qc");
    const { getStockRegister, recordMaterialIssue } = await import("@/server/services/stock-register");
    await expect(listGrnQc(none as never)).rejects.toThrow();
    await expect(saveGrnQc(none as never, { grnPublicId: grnId, action: "Approve", lines: [] })).rejects.toThrow();
    await expect(getStockRegister(none as never)).rejects.toThrow();
    await expect(recordMaterialIssue(none as never, { lotId: "x:0", date: today, qty: 1, ref: "x" })).rejects.toThrow();
  });
});
