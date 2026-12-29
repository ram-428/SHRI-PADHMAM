/** Packing Lists and the Sales DC made from them. */
import { PERMISSIONS } from "@/constants/permissions";
import {
  applicableRate,
  consolidate,
  lineValue,
  missingRateMessage,
  money,
  qtyByUom,
  recordHref,
  totalValue,
  type DocAction,
  type DocModel,
  type HistoricalContext,
  type ListModel,
  type PackingContext,
  type PackingInput,
  type RateRevision,
  type SalesLine,
} from "@/features/delivery-challan/definitions";
import { hasPermission } from "@/lib/authorization";
import { NotFoundError } from "@/lib/errors";
import type { ActorContext } from "@/types/session";
import { MOBILE10_PATTERN } from "@/features/masters/definitions";
import { formatDate } from "@/utils/format";

import { audit } from "../../audit";
import { newPublicId } from "../../crypto";
import { db } from "../../db";
import type { PackingListDoc, SalesDcDoc } from "../../models";
import { listMaster } from "../masters";
import { rateRevisions } from "./customer-po";
import {
  STALE,
  actorName,
  companyHeader,
  customerOptions,
  fail,
  finishedProducts,
  insertNumbered,
  scope,
  submittedIndents,
  text,
  todayIso,
  validDate,
} from "./shared";

const PL = PERMISSIONS.PACKING_LIST;
const DC = PERMISSIONS.SALES_DC;

// ---------------------------------------------------------------- rates

/** Products of a packing list with no unit rate in force today. */
const missingRates = (list: PackingListDoc, revisions: readonly RateRevision[]) =>
  consolidate(list.rows)
    .filter((l) => !applicableRate(revisions, list.customerId, l.item, todayIso()))
    .map((l) => l.name);

/**
 * The lines of a Sales DC with the rate in force today, so a newly effective Customer PO rate also
 * shows on challans made earlier. Historical entries keep the rate typed into them.
 */
function pricedLines(dc: SalesDcDoc, revisions: readonly RateRevision[]) {
  const today = todayIso();
  return dc.lines.map((l) => {
    const now = dc.kind === "sales" ? applicableRate(revisions, dc.customerId, l.item, today) : null;
    return {
      ...l,
      rateAtConversion: l.rate,
      rate: now?.rate ?? l.rate,
      ratePoNo: now?.poNo ?? l.ratePoNo,
      effectiveFrom: now?.effectiveFrom ?? "",
    };
  });
}

// ---------------------------------------------------------------- packing lists

export async function getPackingContext(actor: ActorContext): Promise<PackingContext> {
  const branch = await scope(actor, PL.VIEW);
  const [customers, products, indents, transporters] = await Promise.all([
    customerOptions(branch.code),
    finishedProducts(branch.code),
    submittedIndents(branch.code),
    listMaster("transporters", branch.code),
  ]);
  // The Transporter Master is the one source of transporters, trucks and drivers.
  const transports = transporters
    .map((t) => ({
      id: t.id,
      active: t.active !== false,
      transporter: text(t.name),
      truck: text(t.truckNo),
      driver: text(t.driverName),
      mobile: text(t.driverMobile),
    }))
    .sort((a, b) => a.transporter.localeCompare(b.transporter) || a.truck.localeCompare(b.truck));
  return { customers, products, indents, transports };
}

export async function findPackingList(actor: ActorContext, publicId: string) {
  const branch = await scope(actor, PL.VIEW);
  const doc = await (await db()).packingLists.findOne({ publicId, branchCode: branch.code });
  if (!doc) throw new NotFoundError();
  return doc;
}

const dcOfList = async (packingId: string) => (await db()).salesDcs.findOne({ packingId });

export async function listPackingLists(actor: ActorContext): Promise<ListModel> {
  const branch = await scope(actor, PL.VIEW);
  const col = await db();
  const [docs, challans, revisions] = await Promise.all([
    col.packingLists.find({ branchCode: branch.code }).sort({ createdAt: -1 }).toArray(),
    col.salesDcs.find({ branchCode: branch.code }).toArray(),
    rateRevisions(branch.code),
  ]);
  const convertBlock = (d: PackingListDoc) => {
    if (converted.has(d.publicId) || !hasPermission(actor, DC.CREATE)) return undefined;
    const missing = missingRates(d, revisions);
    return missing.length ? missingRateMessage(missing) : "";
  };
  const converted = new Set(challans.map((c) => c.packingId).filter(Boolean));
  return {
    columns: [
      { label: "Packing List No." },
      { label: "Date" },
      { label: "Consignee" },
      { label: "Destination" },
      { label: "Total Boxes", align: "right" },
      { label: "Invoice No." },
    ],
    rows: docs.map((d) => ({
      id: d.publicId,
      cells: [
        d.no,
        formatDate(d.date),
        d.customerName,
        d.warehouse,
        String(d.rows.reduce((s, r) => s + r.boxes, 0)),
        d.invoiceNo || "Not added",
      ],
      status: converted.has(d.publicId) ? "Converted" : "Not Converted",
      party: d.customerName,
      date: d.date,
      canEdit: hasPermission(actor, PL.EDIT) && !converted.has(d.publicId),
      convertBlock: convertBlock(d),
    })),
  };
}

export async function packingListView(actor: ActorContext, publicId: string): Promise<DocModel> {
  const d = await findPackingList(actor, publicId);
  const [dc, revisions, company] = await Promise.all([
    dcOfList(publicId),
    rateRevisions(d.branchCode),
    companyHeader(d.branchCode),
  ]);
  const missing = dc ? [] : missingRates(d, revisions);
  const actions: DocAction[] = [];
  if (!dc && hasPermission(actor, PL.EDIT)) actions.push("edit");
  if (hasPermission(actor, PL.EDIT)) actions.push("invoice");
  if (!dc && !missing.length && hasPermission(actor, DC.CREATE)) actions.push("convert");
  const boxes = d.rows.reduce((s, r) => s + r.boxes, 0);
  return {
    publicId,
    no: d.no,
    heading: "Packing List",
    status: dc ? "Converted" : "Not Converted",
    version: d.updatedAt.toISOString(),
    company,
    fields: [
      ["Date", formatDate(d.date)],
      ["Consignee", d.customerName],
      ["Destination", d.warehouse],
      ["Consignee Address", d.address],
      ["Consignee GST No.", d.gst],
      ["Customer Indent", d.indentNo],
      ["Invoice No.", d.invoiceNo],
      ["Invoice Date", d.invoiceDate ? formatDate(d.invoiceDate) : ""],
      ["Transporter", d.transporter],
      ["Truck No.", d.truck],
      ["Driver", d.driver],
      ["Driver Mobile", d.mobile],
    ],
    tables: [
      {
        title: "Product packing details",
        columns: [{ label: "Product" }, { label: "B. No." }, { label: "Boxes", align: "right" }],
        rows: d.rows.map((r) => [r.name, r.batch, String(r.boxes)]),
        foot: ["Total", "", String(boxes)],
      },
    ],
    notes: missing.length ? [missingRateMessage(missing)] : [],
    actions,
    printBlock: missing.length
      ? missingRateMessage(missing)
      : d.invoiceNo
        ? null
        : "Add the invoice number before printing the Packing List.",
    invoiceNo: d.invoiceNo,
    invoiceDate: d.invoiceDate,
    link: dc ? { href: recordHref("sales", dc.publicId), label: `View ${dc.no}` } : undefined,
  };
}

export async function savePackingList(actor: ActorContext, input: PackingInput) {
  const branch = await scope(actor, input.publicId ? PL.EDIT : PL.CREATE);
  const col = await db();
  const [context, existing] = await Promise.all([
    getPackingContext(actor),
    input.publicId ? findPackingList(actor, input.publicId) : null,
  ]);
  if (existing) {
    if (existing.updatedAt.toISOString() !== input.version) fail(STALE);
    if (await dcOfList(existing.publicId))
      fail("This Packing List is already converted. Only its invoice details can be updated.");
  }
  if (!validDate(input.date)) fail("Enter a valid date.");
  const customer = context.customers.find((c) => c.id === input.customerId);
  if (!customer) return fail("Select an active customer.");
  const warehouse = customer.warehouses.find((w) => w.name === input.warehouse);
  // A customer without warehouses in the master is delivered to its registered address.
  const destination =
    warehouse ??
    (!customer.warehouses.length ? { name: customer.name, address: customer.address, gst: customer.gst } : null);
  if (!destination) return fail("Select the customer warehouse.");
  if (input.indentNo && !context.indents.some((i) => i.no === input.indentNo && i.customerId === customer.id))
    fail("The indent does not belong to this customer.");
  // The transporter is chosen from the Transporter Master; its name cannot be changed here.
  const transporter = context.transports.find((t) => t.id === text(input.transporterId));
  if (!transporter) return fail("Select the transporter from the Transporter Master.");
  if (!transporter.active && existing?.transporterId !== transporter.id)
    fail("This transporter is inactive. Select another transporter.");
  const truck = text(input.truck);
  const driver = text(input.driver);
  const mobile = text(input.mobile);
  if (!truck) fail("Enter the truck number.");
  if (!driver) fail("Enter the driver name.");
  if (!MOBILE10_PATTERN.test(mobile)) fail("Driver Mobile No. must be exactly 10 digits.");
  const transportChanged =
    truck !== transporter.truck || driver !== transporter.driver || mobile !== transporter.mobile;
  if (
    truck.toLowerCase() !== transporter.truck.toLowerCase() &&
    context.transports.some(
      (t) =>
        t.id !== transporter.id &&
        t.transporter.toLowerCase() === transporter.transporter.toLowerCase() &&
        t.truck.toLowerCase() === truck.toLowerCase(),
    )
  )
    fail("This Transporter and Truck No. already exist in the Transporter Master.");
  if (!input.rows.length) fail("Add at least one product.");
  const rows = input.rows.map((r, i) => {
    const product = context.products.find((p) => p.id === r.item);
    const who = `Row ${i + 1}`;
    if (!product) return fail(`${who}: select a product.`);
    if (!text(r.batch)) return fail(`${who}: enter the batch number.`);
    if (!Number.isInteger(r.boxes) || r.boxes <= 0 || r.boxes > 1e6)
      return fail(`${who}: boxes must be a whole number above zero.`);
    if (!(r.unitsPerBox > 0) || r.unitsPerBox > 1e6) return fail(`${who}: enter the units per box.`);
    return {
      item: product.id,
      name: product.name,
      uom: product.uom,
      batch: text(r.batch),
      boxes: r.boxes,
      unitsPerBox: r.unitsPerBox,
    };
  });

  const now = new Date();
  const fields = {
    date: input.date,
    customerId: customer.id,
    customerName: customer.name,
    warehouse: destination.name,
    address: destination.address,
    gst: text(input.gst) || destination.gst,
    indentNo: input.indentNo,
    invoiceNo: text(input.invoiceNo),
    invoiceDate: input.invoiceDate,
    transporterId: transporter.id,
    transporter: transporter.transporter,
    truck,
    driver,
    mobile,
    rows,
    updatedAt: now,
  };
  /** Changes made to the transport details here are kept in the Transporter Master too. */
  const updateMaster = async () => {
    if (!transportChanged) return;
    await col
      .master("transporters")
      .updateOne(
        { id: transporter.id, branch: branch.code, isDeleted: { $ne: true } },
        { $set: { truckNo: truck, driverName: driver, driverMobile: mobile, updatedAt: now } },
      );
    await audit(
      actor,
      "UPDATE",
      "Transporter Master",
      transporter.id,
      `Updated Transporter Master ${transporter.id} · ${transporter.transporter} from a Packing List`,
    );
  };
  if (existing) {
    const result = await col.packingLists.updateOne(
      { publicId: existing.publicId, updatedAt: existing.updatedAt },
      { $set: fields },
    );
    if (!result.matchedCount) fail(STALE);
    await updateMaster();
    await audit(actor, "UPDATE", "Packing List", existing.publicId, `Updated packing list ${existing.no}`);
    return { publicId: existing.publicId, no: existing.no };
  }
  const publicId = newPublicId("pl");
  const { no } = await insertNumbered(actor, col.packingLists, "PL", {
    publicId,
    createdAt: now,
    ...fields,
  });
  await updateMaster();
  await audit(actor, "CREATE", "Packing List", publicId, `Created packing list ${no} (${branch.code})`);
  return { publicId, no };
}

export async function saveInvoice(
  actor: ActorContext,
  input: { publicId: string; invoiceNo: string; invoiceDate: string },
) {
  await scope(actor, PL.EDIT);
  const list = await findPackingList(actor, input.publicId);
  if (!text(input.invoiceNo)) fail("Enter the invoice number.");
  if (input.invoiceDate && !validDate(input.invoiceDate)) fail("Enter a valid invoice date.");
  await (await db()).packingLists.updateOne(
    { publicId: list.publicId },
    { $set: { invoiceNo: text(input.invoiceNo), invoiceDate: input.invoiceDate, updatedAt: new Date() } },
  );
  await audit(actor, "UPDATE", "Packing List", list.publicId, `Invoice ${text(input.invoiceNo)} on ${list.no}`);
  return { publicId: list.publicId, no: list.no };
}

// ---------------------------------------------------------------- sales DC

/** One step: the Packing List becomes a dispatched Sales DC with the rates in force today. */
export async function convertToSalesDc(actor: ActorContext, packingId: string) {
  await scope(actor, DC.CREATE);
  const list = await findPackingList(actor, packingId);
  const col = await db();
  const taken = "This Packing List is already converted to a Sales DC.";
  if (await dcOfList(packingId)) fail(taken);
  const revisions = await rateRevisions(list.branchCode);
  const missing = missingRates(list, revisions);
  if (missing.length) fail(missingRateMessage(missing));
  const today = todayIso();
  const lines: SalesLine[] = consolidate(list.rows).map((l) => {
    const applied = applicableRate(revisions, list.customerId, l.item, today)!;
    return { ...l, rate: applied.rate, ratePoNo: applied.poNo };
  });
  const publicId = newPublicId("dc");
  const now = new Date();
  try {
    const { no } = await insertNumbered(actor, col.salesDcs, "DC", {
      publicId,
      kind: "sales",
      date: today,
      customerId: list.customerId,
      customerName: list.customerName,
      warehouse: list.warehouse,
      address: list.address,
      gst: list.gst,
      indentNo: list.indentNo,
      packingId,
      packingNo: list.no,
      transporter: list.transporter,
      truck: list.truck,
      invoiceNo: "",
      invoiceDate: "",
      purpose: "Customer delivery",
      lines,
      status: "Dispatched",
      deliveredOn: "",
      receiver: "",
      createdByName: actorName(actor),
      createdAt: now,
      updatedAt: now,
    });
    await audit(actor, "CREATE", "Sales DC", publicId, `Sales DC ${no} from ${list.no}`);
    return { publicId, no };
  } catch (error) {
    // Two people converting at once: the unique index on the packing list stops the second.
    if ((error as { code?: number }).code === 11000) return fail(taken);
    throw error;
  }
}

export async function getHistoricalContext(actor: ActorContext): Promise<HistoricalContext> {
  const branch = await scope(actor, DC.CREATE);
  const [customers, products, indents] = await Promise.all([
    customerOptions(branch.code),
    finishedProducts(branch.code),
    submittedIndents(branch.code),
  ]);
  return { customers, products, indents };
}

export interface HistoricalInput {
  date: string;
  customerId: string;
  warehouse: string;
  indentNo: string;
  invoiceNo: string;
  invoiceDate: string;
  transporter: string;
  truck: string;
  purpose: string;
  lines: { item: string; qty: number; rate: number }[];
}

/** An earlier dispatch recorded for indent reconciliation: nothing moves now. */
export async function saveHistoricalDc(actor: ActorContext, input: HistoricalInput) {
  const context = await getHistoricalContext(actor);
  if (!validDate(input.date) || input.date > todayIso()) fail("Enter the past dispatch date.");
  const customer = context.customers.find((c) => c.id === input.customerId);
  if (!customer) return fail("Select an active customer.");
  const warehouse = customer.warehouses.find((w) => w.name === input.warehouse);
  if (customer.warehouses.length && !warehouse) fail("Select the customer warehouse.");
  if (!context.indents.some((i) => i.no === input.indentNo && i.customerId === customer.id))
    fail("Select the customer indent.");
  if (!text(input.purpose)) fail("Enter the purpose.");
  if (!input.lines.length) fail("Add at least one product.");
  const lines: SalesLine[] = input.lines.map((l, i) => {
    const product = context.products.find((p) => p.id === l.item);
    if (!product) return fail(`Line ${i + 1}: select a product.`);
    if (!(l.qty > 0) || !(l.rate >= 0)) return fail(`Line ${i + 1}: enter a quantity and a unit rate.`);
    return { item: product.id, name: product.name, uom: product.uom, cases: 0, qty: l.qty, rate: l.rate, ratePoNo: "" };
  });
  const publicId = newPublicId("dc");
  const now = new Date();
  const { no } = await insertNumbered(actor, (await db()).salesDcs, "DC", {
    publicId,
    kind: "historical",
    date: input.date,
    customerId: customer.id,
    customerName: customer.name,
    warehouse: warehouse?.name ?? customer.name,
    address: warehouse?.address ?? customer.address,
    gst: warehouse?.gst ?? customer.gst,
    indentNo: input.indentNo,
    packingNo: "",
    transporter: text(input.transporter),
    truck: text(input.truck),
    invoiceNo: text(input.invoiceNo),
    invoiceDate: input.invoiceDate,
    purpose: text(input.purpose),
    lines,
    status: "Historical",
    deliveredOn: "",
    receiver: "",
    createdByName: actorName(actor),
    createdAt: now,
    updatedAt: now,
  });
  await audit(actor, "CREATE", "Sales DC", publicId, `Historical despatch ${no}`);
  return { publicId, no };
}

async function findSalesDc(actor: ActorContext, publicId: string) {
  const branch = await scope(actor, DC.VIEW);
  const doc = await (await db()).salesDcs.findOne({ publicId, branchCode: branch.code });
  if (!doc) throw new NotFoundError();
  return doc;
}

export async function listSalesDcs(actor: ActorContext): Promise<ListModel> {
  const branch = await scope(actor, DC.VIEW);
  const col = await db();
  const [docs, revisions] = await Promise.all([
    col.salesDcs.find({ branchCode: branch.code }).sort({ createdAt: -1 }).toArray(),
    rateRevisions(branch.code),
  ]);
  return {
    columns: [
      { label: "DC No." },
      { label: "Date" },
      { label: "Packing List" },
      { label: "Customer Indent" },
      { label: "Customer" },
      { label: "Quantity" },
      { label: "Value", align: "right" },
    ],
    rows: docs.map((d) => ({
      id: d.publicId,
      cells: [
        d.no,
        formatDate(d.date),
        d.packingNo || "—",
        d.indentNo || "—",
        d.customerName,
        d.kind === "sales" ? `${d.lines.reduce((s, l) => s + l.cases, 0)} Cases` : qtyByUom(d.lines),
        money(totalValue(pricedLines(d, revisions))),
      ],
      status: d.status,
      party: d.customerName,
      date: d.date,
      canEdit: false,
    })),
  };
}

export async function salesDcView(actor: ActorContext, publicId: string): Promise<DocModel> {
  const d = await findSalesDc(actor, publicId);
  const col = await db();
  const [revisions, company, list] = await Promise.all([
    rateRevisions(d.branchCode),
    companyHeader(d.branchCode),
    d.packingId ? col.packingLists.findOne({ publicId: d.packingId }) : null,
  ]);
  const lines = pricedLines(d, revisions);
  // Invoice details live on the Packing List, so there is one place to change them.
  const invoiceNo = list?.invoiceNo ?? d.invoiceNo;
  const invoiceDate = list?.invoiceDate ?? d.invoiceDate;
  const sales = d.kind === "sales";
  const revised = lines.filter((l) => l.rate !== l.rateAtConversion);
  const actions: DocAction[] = [];
  if (sales && hasPermission(actor, PL.EDIT)) actions.push("invoice");
  if (d.status === "Dispatched" && hasPermission(actor, DC.EDIT)) actions.push("deliver");
  return {
    publicId,
    no: d.no,
    heading: "Delivery Challan",
    status: d.status,
    version: d.updatedAt.toISOString(),
    company,
    fields: [
      ["Date", formatDate(d.date)],
      ["Customer / Consignee", d.customerName],
      ["Customer Warehouse", d.warehouse],
      ["Consignee Address", d.address],
      ["Consignee GST No.", d.gst],
      ["Packing List", d.packingNo],
      ["Customer Indent", d.indentNo],
      ["Invoice No.", invoiceNo],
      ["Invoice Date", invoiceDate ? formatDate(invoiceDate) : ""],
      ["Transporter", d.transporter],
      ["Truck No.", d.truck],
      ["Purpose", d.purpose],
      ...(d.deliveredOn
        ? ([["Delivered on", formatDate(d.deliveredOn)], ["Received by", d.receiver]] as [string, string][])
        : []),
    ],
    tables: [
      {
        title: "Finished goods",
        columns: [
          { label: "Product" },
          { label: "Cases", align: "right" },
          { label: "Total Unit", align: "right" },
          { label: "Unit Rate", align: "right" },
          { label: "Value", align: "right" },
        ],
        rows: lines.map((l) => [
          l.name,
          sales ? String(l.cases) : "—",
          `${l.qty} ${l.uom}`,
          money(l.rate),
          money(lineValue(l.qty, l.rate)),
        ]),
        foot: [
          "Total",
          sales ? String(lines.reduce((s, l) => s + l.cases, 0)) : "",
          qtyByUom(lines),
          "",
          money(totalValue(lines)),
        ],
      },
    ],
    notes: revised.map(
      (l) =>
        `${l.name}: rate revised to ${money(l.rate)} from ${formatDate(l.effectiveFrom)} (was ${money(l.rateAtConversion)} when the challan was made).`,
    ),
    actions,
    printBlock: invoiceNo ? null : "Add the invoice number before printing the Delivery Challan.",
    invoiceNo,
    invoiceDate,
    link: d.packingId ? { href: recordHref("packing-lists", d.packingId), label: "View Packing List" } : undefined,
  };
}

/** The Packing List a Sales DC came from (its invoice is edited from either screen). */
export async function packingIdOfDc(actor: ActorContext, publicId: string) {
  return (await findSalesDc(actor, publicId)).packingId ?? "";
}

export async function recordDelivery(
  actor: ActorContext,
  input: { publicId: string; version: string; date: string; receiver: string },
) {
  await scope(actor, DC.EDIT);
  const dc = await findSalesDc(actor, input.publicId);
  if (dc.updatedAt.toISOString() !== input.version) fail(STALE);
  if (dc.status !== "Dispatched") fail("Delivery is already recorded.");
  if (!validDate(input.date) || input.date < dc.date || input.date > todayIso())
    fail("The delivery date must be between the DC date and today.");
  if (!text(input.receiver)) fail("Enter the receiver name.");
  await (await db()).salesDcs.updateOne(
    { publicId: dc.publicId },
    { $set: { status: "Delivered", deliveredOn: input.date, receiver: text(input.receiver), updatedAt: new Date() } },
  );
  await audit(actor, "UPDATE", "Sales DC", dc.publicId, `Delivery recorded for ${dc.no}`);
  return { publicId: dc.publicId, no: dc.no };
}
