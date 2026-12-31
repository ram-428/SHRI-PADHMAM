// @vitest-environment node
import { MongoMemoryServer } from "mongodb-memory-server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { applicableRate, consolidate } from "@/features/delivery-challan/definitions";
import { addDays } from "@/features/purchase-orders/definitions";

/** Delivery Challan end to end: real actions against an in-memory MongoDB. */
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
  process.env.MONGODB_DB = "erp_dc_test";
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

describe("delivery challan rules", () => {
  const revision = (no: string, seq: number, effectiveFrom: string, rate: number) => ({
    no,
    seq,
    effectiveFrom,
    customerId: "C1",
    reference: "",
    items: [{ item: "I1", rate }],
  });

  it("keeps a rate in force until a newer one starts", () => {
    const all = [revision("A", 1, "2026-01-01", 10), revision("B", 2, "2026-06-01", 12), revision("C", 3, "2026-06-01", 13)];
    expect(applicableRate(all, "C1", "I1", "2025-12-31")).toBeNull();
    expect(applicableRate(all, "C1", "I1", "2026-05-31")?.rate).toBe(10);
    expect(applicableRate(all, "C1", "I1", "2030-01-01")?.rate).toBe(13);
    expect(applicableRate(all, "C2", "I1", "2030-01-01")).toBeNull();
  });

  it("adds up the batches of a product", () => {
    const row = { item: "I1", name: "A", uom: "PCS", unitsPerBox: 24 };
    expect(consolidate([{ ...row, batch: "1", boxes: 2 }, { ...row, batch: "2", boxes: 3 }])).toEqual([
      { item: "I1", name: "A", uom: "PCS", cases: 5, qty: 120 },
    ]);
  });
});

describe("delivery challan flow", () => {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
  let poId = "";
  let grnId = "";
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
  const test = (result: "Pass" | "Fail" | "" = "Pass") => ({
    name: "Visual appearance",
    specification: "As per specification",
    method: "TM-01",
    observation: "Clear",
    source: "Internal test",
    result,
  });
  const inspection = (over: Record<string, unknown> = {}) => ({
    poLine: 0,
    testingDate: today,
    samplesChecked: "5",
    tests: [test()],
    remarks: "Meets specification",
    testedBy: "QC One",
    approvedBy: "QA One",
    accepted: 4,
    reason: "",
    coaEnclosed: "",
    certificate: "",
    certificateId: "",
    certificateName: "",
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
  }, 120_000);


  async function actorNow() {
    const { getActor } = await import("@/server/session");
    return (await getActor())!;
  }

  let listId = "";
  let dcId = "";
  let customerId = "";
  let product = "";

  const cpo = (rate: number) => ({
    customerId,
    address: "Chennai",
    reference: "",
    effectiveFrom: today,
    revisionOf: "",
    items: [{ item: product, rate }],
  });

  it("blocks conversion and printing until the customer has a rate, then follows new rates", async () => {
    const actor = await actorNow();
    const actions = await import("@/features/delivery-challan/actions");
    const sales = await import("@/server/services/delivery/sales");
    const context = await sales.getPackingContext(actor);
    const customer = context.customers[0]!;
    customerId = customer.id;
    product = context.products[0]!.id;

    const { saveMasterAction } = await import("@/features/masters/actions");
    expect(
      errorOf(
        await saveMasterAction({
          slug: "transporters",
          id: null,
          active: true,
          values: { name: "Sri Balaji Transport", truckNo: "TN 31 AB 2045", driverName: "Driver", driverMobile: "9000000001" },
        }),
      ),
    ).toBeNull();
    const transporterId = (await sales.getPackingContext(actor)).transports.find((t) => t.transporter === "Sri Balaji Transport")!.id;

    const saved = await actions.savePackingListAction({
      publicId: null,
      version: null,
      date: today,
      customerId,
      warehouse: customer.warehouses[0]?.name ?? "",
      indentNo: "",
      gst: "",
      invoiceNo: "INV-9",
      invoiceDate: today,
      transporterId,
      transporter: "",
      truck: "TN 31 AB 2045",
      driver: "Driver",
      mobile: "9000000001",
      rows: [
        { item: product, batch: "B1", boxes: 2, unitsPerBox: 24 },
        { item: product, batch: "B2", boxes: 1, unitsPerBox: 24 },
      ],
    });
    expect(errorOf(saved)).toBeNull();
    if (!saved.success) return;
    listId = saved.data.publicId;

    expect(errorOf(await actions.convertPackingListAction({ packingId: listId }))).toContain("Cannot proceed");
    expect((await sales.packingListView(actor, listId)).printBlock).toContain("Cannot proceed");

    expect(errorOf(await actions.saveCustomerPoAction(cpo(10)))).toBeNull();
    expect((await sales.packingListView(actor, listId)).printBlock).toBeNull();
    const made = await actions.convertPackingListAction({ packingId: listId });
    expect(errorOf(made)).toBeNull();
    if (!made.success) return;
    dcId = made.data.publicId;
    expect(errorOf(await actions.convertPackingListAction({ packingId: listId }))).toContain("already converted");

    expect(errorOf(await actions.saveCustomerPoAction(cpo(12)))).toBeNull();
    const view = await sales.salesDcView(actor, dcId);
    expect(view.tables[0]!.foot?.at(-1)).toContain("864");
    expect(view.notes[0]).toContain("rate revised");
    expect(view.printBlock).toBeNull();
    expect((await sales.listSalesDcs(actor)).rows).toHaveLength(1);
  });

  it("returns rejected and accepted material to the supplier and updates stock", async () => {
    const actor = await actorNow();
    const { saveGrnQcAction } = await import("@/features/grn-qc/actions");
    expect(errorOf(await saveGrnQcAction(qc([inspection({ accepted: 3, reason: "Others" })])))).toBeNull();

    const actions = await import("@/features/delivery-challan/actions");
    const { loadLots } = await import("@/server/services/stock-register");
    const { getSelectedBranch } = await import("@/server/branch-context");
    const branch = await getSelectedBranch(actor);
    const stock = async () => (await loadLots(branch.code)).lots[0]!.available;
    const input = {
      publicId: null,
      version: null,
      date: today,
      grnPublicId: grnId,
      transporter: "",
      truck: "",
      purpose: "Damaged",
      remarks: "",
      release: true,
    };
    expect(errorOf(await actions.savePurchaseReturnAction({ ...input, lines: [{ poLine: 0, qty: 5 }] }))).toContain("only 4");
    // 1 was rejected at QC, so only 1 of these 2 leaves stock.
    expect(errorOf(await actions.savePurchaseReturnAction({ ...input, lines: [{ poLine: 0, qty: 2 }] }))).toBeNull();
    expect(await stock()).toBe(2);
  });

  it("tracks contractor material from issue through inward, QC and closure", async () => {
    const actor = await actorNow();
    const actions = await import("@/features/delivery-challan/actions");
    const contractor = await import("@/server/services/delivery/contractor");
    const { loadLots, getStockRegister } = await import("@/server/services/stock-register");
    const { getSelectedBranch } = await import("@/server/branch-context");
    const { db } = await import("@/server/db");
    const branch = await getSelectedBranch(actor);
    await (await db()).master("items").insertOne({
      id: "ITM9999",
      name: "Cut Plate",
      type: "Semi-Finished Goods",
      uom: "PCS",
      branch: branch.code,
      active: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    // A submitted indent for the semi-finished product, whose BOM has the received material and a packing item.
    const lot = (await loadLots(branch.code)).lots[0]!;
    const database = await db();
    await database.master("items").insertOne({
      id: "ITM9998",
      name: "Carton",
      type: "Packing Material",
      uom: "PCS",
      branch: branch.code,
      active: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    await database.master("boms").insertOne({
      id: "BOM9999",
      type: "Semi-Finished Goods",
      parent: "ITM9999",
      qty: "1",
      lines: [{ item: lot.item, qty: "1" }, { item: "ITM9998", qty: "2" }],
      branch: branch.code,
      active: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    } as never);
    await database.customerIndents.insertOne({
      publicId: "ci_rdc_test",
      no: "HO-CI-26-99999",
      branchCode: branch.code,
      year: "26",
      seq: 99999,
      date: today,
      customer: "",
      month: today.slice(0, 7),
      status: "Submitted",
      remarks: "",
      rows: [{ sku: "ITM9999", past: 0, firm: 0, f1: 0, f2: 0, w: [] }],
      createdBy: "",
      createdAt: new Date(),
      updatedAt: new Date(),
      submittedAt: new Date(),
    } as never);
    const { saveMasterAction: saveContractorMaster } = await import("@/features/masters/actions");
    expect(errorOf(await saveContractorMaster({
      slug: "contractors",
      id: null,
      active: true,
      values: {
        name: "ABC Engineering Works", gst: "", jobWork: "Moulding", contactPerson: "", phone: "", email: "", address1: "12 Industrial Estate",
        address2: "", city: "Puducherry", district: "", state: "Puducherry", pincode: "605001", country: "India", remarks: "",
      },
    }))).toBeNull();
    const context = await contractor.getContractorContext(actor);
    // Contractors come from the Contractor Master.
    expect(context.contractors.map((c) => c.name)).toEqual(["ABC Engineering Works"]);
    expect(context.contractors[0]!.address).toContain("12 Industrial Estate");
    const master = context.transports[0]!;
    // Choosing the indent brings every component of its BOM (whatever its category), with its stock.
    expect(context.indentMaterials["HO-CI-26-99999"]).toEqual([
      { item: lot.item, name: lot.name, uom: lot.uom, available: lot.available, decimals: lot.decimals },
      { item: "ITM9998", name: "Carton", uom: "PCS", available: 0, decimals: 3 },
    ]);
    const rdcInput = {
      publicId: null,
      version: null,
      date: today,
      dueDate: today,
      contractorId: context.contractors[0]!.id,
      indentNo: "HO-CI-26-99999",
      workOrder: "",
      purpose: "Job work",
      operation: "Moulding",
      wastage: 0,
      transporterId: master.id,
      transporter: "Typed By Hand",
      truck: "Typed Truck",
      remarks: "",
      instructions: "",
      lines: [{ item: lot.item, qty: 2 }],
      outputItem: "ITM9999",
      expected: 10,
      dispatch: true,
    };
    // The transporter is optional but must come from the Transporter Master.
    expect(errorOf(await actions.saveContractorDcAction({ ...rdcInput, transporterId: "TRN9999" }))).toMatch(/Transporter Master/);
    expect(errorOf(await actions.saveContractorDcAction({ ...rdcInput, indentNo: "" }))).toMatch(/Customer Indent/);
    expect(errorOf(await actions.saveContractorDcAction({ ...rdcInput, lines: [{ item: "ITM0001", qty: 1 }] }))).toMatch(/BOM/);
    expect(errorOf(await actions.saveContractorDcAction({ ...rdcInput, lines: [{ item: lot.item, qty: 0 }] }))).toMatch(/at least one material/);
    expect(errorOf(await actions.saveContractorDcAction({ ...rdcInput, lines: [{ item: lot.item, qty: lot.available + 1 }] }))).toMatch(/in stock/);
    const rdc = await actions.saveContractorDcAction(rdcInput);
    expect(errorOf(rdc)).toBeNull();
    if (!rdc.success) return;
    // Name and truck come from the master, not from what was typed.
    const saved = await contractor.findContractorDc(actor, rdc.data.publicId);
    expect(saved).toMatchObject({ transporterId: master.id, transporter: master.transporter, truck: master.truck });
    expect((await loadLots(branch.code)).lots[0]!.available).toBe(0);

    const inward = {
      publicId: null,
      version: null,
      date: today,
      dcPublicId: rdc.data.publicId,
      contractorDocNo: "C-1",
      contractorDocDate: today,
      receivedQty: 10,
      remarks: "",
      lines: [{ lotId: lot.id, consumed: 1.5, returned: 0.5, rejected: 0, scrap: 0 }],
      submit: true,
    };
    const posted = await actions.saveInwardAction(inward);
    expect(errorOf(posted)).toBeNull();
    if (!posted.success) return;
    expect(errorOf(await actions.saveInwardAction(inward))).toContain("outstanding");
    const version = (await contractor.inwardView(actor, posted.data.publicId)).version;
    expect(
      errorOf(await actions.postInwardQcAction({ publicId: posted.data.publicId, version, accepted: 10, scrap: 0, note: "" })),
    ).toBeNull();
    expect((await loadLots(branch.code)).lots[0]!.available).toBe(0.5);

    const dc = await contractor.contractorDcView(actor, rdc.data.publicId);
    expect(dc.status).toBe("Fully Received");
    // The view lists what was issued, without a reconciliation table.
    expect(dc.tables.map((t) => t.title)).not.toContain("Raw material reconciliation");
    expect(dc.tables.find((t) => t.title === "Raw material dispatch")?.columns.map((c) => c.label)).toEqual(["Material", "Issued qty"]);
    expect(dc.tables.find((t) => t.title === "Expected output")?.columns.map((c) => c.label)).toEqual(["Product", "Expected", "Received"]);
    expect(dc.tables.find((t) => t.title === "Linked inward history")?.columns.map((c) => c.label)).toEqual(["Inward No.", "Date", "Received"]);
    expect(errorOf(await actions.closeContractorDcAction({ publicId: dc.publicId, version: dc.version, note: "" }))).toBeNull();
    const register = await getStockRegister(actor);
    expect(register.transactions.map((t) => t.type)).toEqual(
      expect.arrayContaining(["Purchase Return", "Contractor Issue", "Contractor Return"]),
    );
  });
  it("takes the transporter from the Transporter Master and writes changed transport details back to it", async () => {
    const actor = await actorNow();
    const actions = await import("@/features/delivery-challan/actions");
    const sales = await import("@/server/services/delivery/sales");
    const { listMaster } = await import("@/server/services/masters");
    const customer = (await sales.getPackingContext(actor)).customers[0]!;
    const master = (await sales.getPackingContext(actor)).transports.find((t) => t.transporter === "Sri Balaji Transport")!;
    const base = {
      publicId: null,
      version: null,
      date: today,
      customerId: customer.id,
      warehouse: customer.warehouses[0]?.name ?? "",
      indentNo: "",
      gst: "",
      invoiceNo: "",
      invoiceDate: "",
      transporterId: master.id,
      transporter: "Typed By Hand",
      truck: master.truck,
      driver: master.driver,
      mobile: master.mobile,
      rows: [{ item: product, batch: "B9", boxes: 1, unitsPerBox: 10 }],
    };
    // With a Customer Indent chosen, only the products on that indent can be packed.
    const products = (await sales.getPackingContext(actor)).products;
    expect(products.length).toBeGreaterThan(1);
    const { getSelectedBranch } = await import("@/server/branch-context");
    const { db } = await import("@/server/db");
    await (await db()).customerIndents.insertOne({
      publicId: "ci_pl_test", no: "HO-CI-26-88888", branchCode: (await getSelectedBranch(actor)).code, year: "26", seq: 88888,
      date: today, customer: customer.id, month: today.slice(0, 7), status: "Submitted", remarks: "",
      rows: [{ sku: products[0]!.id, past: 0, firm: 0, f1: 0, f2: 0, w: [] }],
      createdBy: "", createdAt: new Date(), updatedAt: new Date(), submittedAt: new Date(),
    } as never);
    const onIndent = { ...base, indentNo: "HO-CI-26-88888", rows: [{ item: products[0]!.id, batch: "B1", boxes: 1, unitsPerBox: 10 }] };
    expect(errorOf(await actions.savePackingListAction({ ...onIndent, rows: [{ ...onIndent.rows[0]!, item: products[1]!.id }] }))).toMatch(/is not on Customer Indent/);
    expect(errorOf(await actions.savePackingListAction(onIndent))).toBeNull();
    expect(errorOf(await actions.savePackingListAction({ ...base, transporterId: "" }))).toMatch(/Transporter Master/);
    expect(errorOf(await actions.savePackingListAction({ ...base, transporterId: "TRN9999" }))).toMatch(/Transporter Master/);
    expect(errorOf(await actions.savePackingListAction({ ...base, mobile: "12345" }))).toMatch(/exactly 10 digits/);

    // Unchanged details leave the master alone, and the name always comes from the master.
    const first = await actions.savePackingListAction(base);
    expect(errorOf(first)).toBeNull();
    const row = async () => (await listMaster("transporters", "HO")).find((t) => t.id === master.id)!;
    expect(await row()).toMatchObject({ name: "Sri Balaji Transport", truckNo: master.truck, driverName: master.driver });
    if (!first.success) return;
    expect((await sales.findPackingList(actor, first.data.publicId)).transporter).toBe("Sri Balaji Transport");

    // Changed details are saved to the master and offered the next time the transporter is chosen.
    const second = await actions.savePackingListAction({ ...base, truck: "TN 99 ZZ 0001", driver: "New Driver", mobile: "9111111111" });
    expect(errorOf(second)).toBeNull();
    expect(await row()).toMatchObject({ truckNo: "TN 99 ZZ 0001", driverName: "New Driver", driverMobile: "9111111111" });
    const again = (await sales.getPackingContext(actor)).transports.find((t) => t.id === master.id)!;
    expect(again).toMatchObject({ truck: "TN 99 ZZ 0001", driver: "New Driver", mobile: "9111111111" });
  });
});
