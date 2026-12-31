/**
 * Material sent to a contractor for job work (Returnable DC) and what comes back (Inward).
 * Balances are worked out from the inwards, so there is one record of every movement.
 */
import { PERMISSIONS } from "@/constants/permissions";
import {
  OPERATIONS,
  RECON_KEYS,
  RECON_LABELS,
  qtyByUom,
  reconTotal,
  recordHref,
  type ContractorContext,
  type ContractorInput,
  type DocAction,
  type DocModel,
  type InwardDc,
  type InwardInput,
  type ListModel,
  type Option,
  type RawMaterialOption,
  type Recon,
} from "@/features/delivery-challan/definitions";
import { roundQty } from "@/features/goods-receipts/definitions";
import { hasPermission } from "@/lib/authorization";
import { NotFoundError } from "@/lib/errors";
import type { ActorContext } from "@/types/session";
import { formatDate } from "@/utils/format";

import { audit } from "../../audit";
import { newPublicId } from "../../crypto";
import { db } from "../../db";
import type { ContractorDcDoc, ContractorInwardDoc } from "../../models";
import { listMaster } from "../masters";
import { loadLots, postStockMoves } from "../stock-register";
import {
  STALE,
  actorName,
  addressOf,
  companyHeader,
  fail,
  insertNumbered,
  scope,
  semiFinishedProducts,
  submittedIndents,
  text,
  todayIso,
  transportOptions,
  validDate,
} from "./shared";

const DC = PERMISSIONS.CONTRACTOR_DC;
const IN = PERMISSIONS.CONTRACTOR_INWARD;

// ---------------------------------------------------------------- balances

const noRecon = (): Recon => ({ consumed: 0, returned: 0, rejected: 0, scrap: 0 });

/** What has happened to a challan's material and output, from all its inwards but `except`. */
function progress(dc: ContractorDcDoc, inwards: readonly ContractorInwardDoc[], except?: string) {
  const posted = new Map(dc.lines.map((l) => [l.lotId, noRecon()]));
  const reserved = new Map(dc.lines.map((l) => [l.lotId, 0]));
  let received = 0;
  let accepted = 0;
  let inInspection = 0;
  for (const i of inwards) {
    if (i.dcPublicId !== dc.publicId || i.publicId === except || i.status === "Draft") continue;
    received = roundQty(received + i.receivedQty);
    if (i.status === "QC Pending") {
      inInspection = roundQty(inInspection + i.receivedQty);
      for (const l of i.lines)
        reserved.set(l.lotId, roundQty((reserved.get(l.lotId) ?? 0) + reconTotal(l)));
    } else {
      accepted = roundQty(accepted + (i.qc?.accepted ?? 0));
      for (const l of i.lines) {
        const sum = posted.get(l.lotId);
        if (sum) for (const k of RECON_KEYS) sum[k] = roundQty(sum[k] + l[k]);
      }
    }
  }
  const lines = dc.lines.map((l) => {
    const done = posted.get(l.lotId)!;
    const balance = roundQty(l.qty - reconTotal(done));
    return {
      ...l,
      ...done,
      balance,
      reserved: reserved.get(l.lotId) ?? 0,
      open: roundQty(Math.max(0, balance - (reserved.get(l.lotId) ?? 0))),
    };
  });
  return { lines, received, accepted, inInspection };
}

function statusOf(dc: ContractorDcDoc, inwards: readonly ContractorInwardDoc[]) {
  if (dc.status !== "Dispatched") return dc.status;
  const p = progress(dc, inwards);
  if (p.accepted >= dc.output.expected) return "Fully Received";
  return inwards.some((i) => i.dcPublicId === dc.publicId && i.status !== "Draft")
    ? "Partially Received"
    : "Dispatched";
}

const isOpen = (dc: ContractorDcDoc) => dc.status === "Dispatched";

async function inwardsOf(dcPublicId: string) {
  return (await db()).contractorInwards.find({ dcPublicId }).sort({ createdAt: 1 }).toArray();
}

// ---------------------------------------------------------------- returnable DC

/**
 * Resolves products per submitted Customer Indent and recursively expands active BOMs into raw
 * materials per product SKU (and flattened per indent for backwards compatibility), with stock over
 * all accepted batches.
 */
async function loadIndentBomData(
  branchCode: string,
  indentNos: string[],
  lots: Awaited<ReturnType<typeof loadLots>>["lots"],
): Promise<{
  indentMaterials: Record<string, RawMaterialOption[]>;
  indentProducts: Record<string, Option[]>;
  productMaterials: Record<string, RawMaterialOption[]>;
}> {
  if (!indentNos.length) {
    return { indentMaterials: {}, indentProducts: {}, productMaterials: {} };
  }
  const [items, boms, indents] = await Promise.all([
    listMaster("items", branchCode),
    listMaster("boms", branchCode),
    (await db()).customerIndents.find({ branchCode, no: { $in: indentNos } }).toArray(),
  ]);
  const itemOf = new Map(items.map((i) => [i.id, i]));
  const bomOf = new Map(
    boms.filter((b) => b.active !== false).map((b) => [String(b.parent), (b.lines ?? []) as { item: string }[]]),
  );
  const stock = new Map<string, number>();
  for (const l of lots) stock.set(l.item, roundQty((stock.get(l.item) ?? 0) + Math.max(0, l.available)));
  const decimals = new Map(lots.map((l) => [l.item, l.decimals]));

  const rawMaterialsOf = (parent: string, seen: Set<string>, found: Map<string, RawMaterialOption>) => {
    if (seen.has(parent)) return;
    seen.add(parent);
    for (const { item } of bomOf.get(parent) ?? []) {
      if (bomOf.has(item)) rawMaterialsOf(item, seen, found);
      else if (itemOf.has(item) && !found.has(item)) {
        const rec = itemOf.get(item)!;
        found.set(item, {
          item,
          name: text(rec.name),
          uom: text(rec.uom),
          available: stock.get(item) ?? 0,
          decimals: decimals.get(item) ?? 3,
        });
      }
    }
  };

  const indentMaterials: Record<string, RawMaterialOption[]> = {};
  const indentProducts: Record<string, Option[]> = {};
  const productMaterials: Record<string, RawMaterialOption[]> = {};

  for (const indent of indents) {
    const foundForIndent = new Map<string, RawMaterialOption>();
    const productsForIndent = new Map<string, Option>();
    for (const row of indent.rows) {
      const sku = text(row.sku);
      if (!sku) continue;
      if (!productsForIndent.has(sku)) {
        const rec = itemOf.get(sku);
        productsForIndent.set(sku, { id: sku, name: rec ? text(rec.name) : sku });
      }
      if (!productMaterials[sku]) {
        const foundForProduct = new Map<string, RawMaterialOption>();
        rawMaterialsOf(sku, new Set(), foundForProduct);
        productMaterials[sku] = [...foundForProduct.values()];
      }
      for (const m of productMaterials[sku]!) {
        if (!foundForIndent.has(m.item)) foundForIndent.set(m.item, m);
      }
    }
    indentProducts[indent.no] = [...productsForIndent.values()];
    indentMaterials[indent.no] = [...foundForIndent.values()];
  }

  return { indentMaterials, indentProducts, productMaterials };
}

export async function getContractorContext(actor: ActorContext): Promise<ContractorContext> {
  const branch = await scope(actor, DC.VIEW);
  const [contractors, { lots }, outputs, indents, transports] = await Promise.all([
    listMaster("contractors", branch.code),
    loadLots(branch.code),
    semiFinishedProducts(branch.code),
    submittedIndents(branch.code),
    transportOptions(branch.code),
  ]);
  const bomData = await loadIndentBomData(
    branch.code,
    indents.map((i) => i.no),
    lots,
  );
  return {
    // The Contractor Master is the one source of contractors.
    contractors: contractors
      .filter((c) => c.active !== false)
      .map((c) => ({
        id: c.id,
        name: text(c.name),
        address: addressOf({
          address1: c.address1,
          address2: c.address2,
          city: c.city,
          district: c.district,
          state: c.state,
          pincode: c.pincode,
        }),
      })),
    ...bomData,
    outputs,
    indents: indents.map((i) => i.no),
    transports,
  };
}

export async function findContractorDc(actor: ActorContext, publicId: string) {
  const branch = await scope(actor, DC.VIEW);
  const doc = await (await db()).contractorDcs.findOne({ publicId, branchCode: branch.code });
  if (!doc) throw new NotFoundError();
  return doc;
}

export async function listContractorDcs(actor: ActorContext): Promise<ListModel> {
  const branch = await scope(actor, DC.VIEW);
  const col = await db();
  const [docs, inwards] = await Promise.all([
    col.contractorDcs.find({ branchCode: branch.code }).sort({ createdAt: -1 }).toArray(),
    col.contractorInwards.find({ branchCode: branch.code }).toArray(),
  ]);
  return {
    columns: [
      { label: "DC No." },
      { label: "Date" },
      { label: "Contractor" },
      { label: "Customer Indent" },
      { label: "Issued" },
      { label: "Expected Output" },
      { label: "Due Date" },
    ],
    rows: docs.map((d) => ({
      id: d.publicId,
      cells: [
        d.no,
        formatDate(d.date),
        d.contractorName,
        d.indentNo || "—",
        qtyByUom(d.lines),
        `${d.output.name} · ${d.output.expected} ${d.output.uom}`,
        formatDate(d.dueDate),
      ],
      status: statusOf(d, inwards),
      party: d.contractorName,
      date: d.date,
      canEdit: d.status === "Draft" && hasPermission(actor, DC.EDIT),
    })),
  };
}

export async function contractorDcView(actor: ActorContext, publicId: string): Promise<DocModel> {
  const d = await findContractorDc(actor, publicId);
  const [inwards, company] = await Promise.all([inwardsOf(publicId), companyHeader(d.branchCode)]);
  const p = progress(d, inwards);
  const actions: DocAction[] = [];
  if (d.status === "Draft" && hasPermission(actor, DC.EDIT)) actions.push("edit");
  if (isOpen(d) && hasPermission(actor, IN.CREATE)) actions.push("inward");
  if (isOpen(d) && hasPermission(actor, DC.EDIT)) actions.push("close");
  return {
    publicId,
    no: d.no,
    heading: "Contractor Returnable Delivery Challan",
    status: statusOf(d, inwards),
    version: d.updatedAt.toISOString(),
    company,
    fields: [
      ["Date", formatDate(d.date)],
      ["Contractor", d.contractorName],
      ["Contractor Address", d.address],
      ["Customer Indent", d.indentNo],
      ["Product", d.productName || "—"],
      ["Work Order", d.workOrder],
      ["Expected Return", formatDate(d.dueDate)],
      ["Job Work Process", d.operation],
      ["Purpose", d.purpose],
      ["Allowable Wastage", `${d.wastage}%`],
      ["Transporter", d.transporter],
      ["Truck No.", d.truck],
      ["Closure", d.closeNote],
    ],
    tables: [
      {
        // What was sent to the contractor; the reconciliation of it is not shown here.
        title: "Raw material dispatch",
        columns: [{ label: "Material" }, { label: "Issued qty", align: "right" }],
        rows: p.lines.map((l) => [`${l.name} (${l.grnNo})`, `${l.qty} ${l.uom}`]),
      },
      {
        title: "Expected output",
        columns: [
          { label: "Product" },
          { label: "Expected", align: "right" },
          { label: "Received", align: "right" },
        ],
        rows: [[d.output.name, `${d.output.expected} ${d.output.uom}`, String(p.received)]],
      },
      {
        title: "Linked inward history",
        columns: [{ label: "Inward No." }, { label: "Date" }, { label: "Received" }],
        rows: inwards.map((i) => [i.no, formatDate(i.date), String(i.receivedQty)]),
      },
    ],
    notes: [d.instructions && `Work instructions: ${d.instructions}`, d.remarks && `Remarks: ${d.remarks}`].filter(
      Boolean,
    ) as string[],
    actions,
    printBlock: d.status === "Draft" ? "Dispatch the challan before printing." : null,
  };
}

export async function saveContractorDc(actor: ActorContext, input: ContractorInput) {
  await scope(actor, input.publicId ? DC.EDIT : DC.CREATE);
  const col = await db();
  const existing = input.publicId ? await findContractorDc(actor, input.publicId) : null;
  if (existing) {
    if (existing.status !== "Draft") fail("A dispatched challan cannot be changed.");
    if (existing.updatedAt.toISOString() !== input.version) fail(STALE);
  }
  if (!validDate(input.date) || input.date > todayIso()) fail("Enter a valid DC date, not after today.");
  if (!validDate(input.dueDate) || input.dueDate < input.date)
    fail("The expected return date cannot be before the DC date.");
  const context = await getContractorContext(actor);
  const contractor = context.contractors.find((c) => c.id === input.contractorId);
  if (!contractor) return fail("Select an active contractor.");
  if (!input.indentNo) fail("Select the Customer Indent to load its products.");
  if (!context.indents.includes(input.indentNo)) fail("Select a submitted indent.");
  const indentProducts = context.indentProducts[input.indentNo] ?? [];
  const product = indentProducts.find((p) => p.id === text(input.productItem));
  if (!product) return fail("Select a product from the chosen Customer Indent.");
  const materials = context.productMaterials[product.id] ?? [];
  if (!materials.length) fail("No BOM configured for this product.");
  if (!text(input.purpose)) fail("Enter the purpose.");
  // The transporter is optional; when chosen, its name and truck come from the Transporter Master.
  let transport = { id: "", transporter: "", truck: "" };
  if (text(input.transporterId)) {
    const t = context.transports.find((x) => x.id === text(input.transporterId));
    if (!t) return fail("Select the transporter from the Transporter Master.");
    if (!t.active && existing?.transporterId !== t.id) fail("This transporter is inactive. Select another transporter.");
    transport = { id: t.id, transporter: t.transporter, truck: t.truck };
  } else if (existing && text(input.transporter) === existing.transporter && text(input.truck) === existing.truck) {
    // A draft made before the master was linked keeps the transporter it was saved with.
    transport = { id: "", transporter: existing.transporter, truck: existing.truck };
  }
  if (!OPERATIONS.includes(input.operation)) fail("Select the job work process.");
  if (!(input.wastage >= 0 && input.wastage <= 100)) fail("Enter an allowable wastage from 0 to 100%.");
  const output = context.outputs.find((o) => o.id === input.outputItem);
  if (!output) return fail("Select the expected semi-finished product.");
  if (!(input.expected > 0)) fail("Enter the expected output quantity.");
  // Only the components of the indent's BOM can be issued; a blank quantity means "not issued".
  const issued = input.lines.filter((l) => l.qty !== 0);
  if (!issued.length) fail("Enter the issue quantity of at least one material.");
  if (new Set(issued.map((l) => l.item)).size !== issued.length) fail("Each material can appear only once.");
  const { lots } = await loadLots((await scope(actor, DC.VIEW)).code);
  const lines = issued.flatMap((l) => {
    const material = materials.find((m) => m.item === l.item);
    if (!material) return fail("Only materials of the selected product's BOM can be issued.");
    if (!(l.qty > 0)) return fail(`${material.name}: enter a quantity above zero.`);
    if (l.qty > material.available)
      return fail(`${material.name}: only ${material.available} ${material.uom} is in stock.`);
    // The oldest stock batches go first.
    const out: { lotId: string; grnNo: string; item: string; name: string; uom: string; qty: number }[] = [];
    let left = roundQty(l.qty);
    for (const lot of lots
      .filter((x) => x.item === l.item && x.available > 0)
      .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id))) {
      if (left <= 0) break;
      const take = roundQty(Math.min(left, lot.available));
      out.push({ lotId: lot.id, grnNo: lot.grnNo, item: lot.item, name: lot.name, uom: lot.uom, qty: take });
      left = roundQty(left - take);
    }
    return out;
  });

  const now = new Date();
  const fields = {
    date: input.date,
    dueDate: input.dueDate,
    contractorId: contractor.id,
    contractorName: contractor.name,
    address: contractor.address,
    indentNo: input.indentNo,
    productItem: product.id,
    productName: product.name,
    workOrder: text(input.workOrder),
    purpose: text(input.purpose),
    operation: input.operation,
    wastage: input.wastage,
    transporterId: transport.id,
    transporter: transport.transporter,
    truck: transport.truck,
    remarks: text(input.remarks),
    instructions: text(input.instructions),
    lines,
    output: { item: output.id, name: output.name, uom: output.uom, expected: input.expected },
    updatedAt: now,
  };
  let publicId: string;
  let no: string;
  let updatedAt = now;
  if (existing) {
    const result = await col.contractorDcs.updateOne(
      { publicId: existing.publicId, updatedAt: existing.updatedAt },
      { $set: fields },
    );
    if (!result.matchedCount) fail(STALE);
    ({ publicId, no } = existing);
  } else {
    publicId = newPublicId("rdc");
    ({ no } = await insertNumbered(actor, col.contractorDcs, "RDC", {
      publicId,
      status: "Draft",
      closeNote: "",
      createdByName: actorName(actor),
      createdAt: now,
      ...fields,
    }));
  }
  if (input.dispatch) {
    const sent = await col.contractorDcs.updateOne(
      { publicId, status: "Draft", updatedAt },
      { $set: { status: "Dispatched", updatedAt: (updatedAt = new Date()) } },
    );
    if (!sent.matchedCount) fail(STALE);
    try {
      await postStockMoves(actor, "Contractor Issue", no, input.date, lines);
    } catch (error) {
      await col.contractorDcs.updateOne({ publicId }, { $set: { status: "Draft" } });
      throw error;
    }
  }
  await audit(
    actor,
    existing ? "UPDATE" : "CREATE",
    "Contractor DC",
    publicId,
    `${input.dispatch ? "Dispatched" : "Saved draft"} ${no}`,
  );
  return { publicId, no };
}

export async function closeContractorDc(
  actor: ActorContext,
  input: { publicId: string; version: string; note: string },
) {
  await scope(actor, DC.EDIT);
  const dc = await findContractorDc(actor, input.publicId);
  if (dc.updatedAt.toISOString() !== input.version) fail(STALE);
  if (!isOpen(dc)) fail("This challan is not open.");
  const inwards = await inwardsOf(dc.publicId);
  const p = progress(dc, inwards);
  if (inwards.some((i) => i.status !== "Completed") || p.lines.some((l) => l.balance !== 0))
    fail("Cannot close: reconcile all issued raw material and complete every inward and its QC.");
  if (p.accepted < dc.output.expected && !text(input.note))
    fail("Accepted output is below the planned quantity. Enter the reason.");
  await (await db()).contractorDcs.updateOne(
    { publicId: dc.publicId },
    { $set: { status: "Closed", closeNote: text(input.note), updatedAt: new Date() } },
  );
  await audit(actor, "UPDATE", "Contractor DC", dc.publicId, `Closed ${dc.no}`);
  return { publicId: dc.publicId, no: dc.no };
}

// ---------------------------------------------------------------- inward

/** Open challans with what is still outstanding, leaving `except`'s own quantities out. */
export async function getInwardContext(actor: ActorContext, except?: string): Promise<InwardDc[]> {
  const branch = await scope(actor, IN.VIEW);
  const col = await db();
  const [dcs, inwards] = await Promise.all([
    col.contractorDcs.find({ branchCode: branch.code, status: "Dispatched" }).sort({ createdAt: -1 }).toArray(),
    col.contractorInwards.find({ branchCode: branch.code }).toArray(),
  ]);
  return dcs.map((dc) => {
    const p = progress(dc, inwards, except);
    return {
      publicId: dc.publicId,
      no: dc.no,
      date: dc.date,
      contractorId: dc.contractorId,
      contractorName: dc.contractorName,
      indentNo: dc.indentNo,
      workOrder: dc.workOrder,
      operation: dc.operation,
      wastage: dc.wastage,
      output: {
        name: dc.output.name,
        uom: dc.output.uom,
        expected: dc.output.expected,
        accepted: p.accepted,
        inInspection: p.inInspection,
      },
      lines: p.lines.map((l) => ({
        lotId: l.lotId,
        item: l.item,
        grnNo: l.grnNo,
        name: l.name,
        uom: l.uom,
        issued: l.qty,
        open: l.open,
      })),
    };
  });
}

export async function findInward(actor: ActorContext, publicId: string) {
  const branch = await scope(actor, IN.VIEW);
  const doc = await (await db()).contractorInwards.findOne({ publicId, branchCode: branch.code });
  if (!doc) throw new NotFoundError();
  return doc;
}

export async function listInwards(actor: ActorContext): Promise<ListModel> {
  const branch = await scope(actor, IN.VIEW);
  const docs = await (await db()).contractorInwards
    .find({ branchCode: branch.code })
    .sort({ createdAt: -1 })
    .toArray();
  return {
    columns: [
      { label: "Inward No." },
      { label: "Date" },
      { label: "Contractor" },
      { label: "Returnable DC" },
      { label: "Contractor Challan No." },
      { label: "Receipt Qty", align: "right" },
    ],
    rows: docs.map((d) => ({
      id: d.publicId,
      cells: [d.no, formatDate(d.date), d.contractorName, d.dcNo, d.contractorDocNo, String(d.receivedQty)],
      status: d.status,
      party: d.contractorName,
      date: d.date,
      canEdit: d.status === "Draft" && hasPermission(actor, IN.EDIT),
    })),
  };
}

export async function inwardView(actor: ActorContext, publicId: string): Promise<DocModel> {
  const d = await findInward(actor, publicId);
  const col = await db();
  const [dc, company] = await Promise.all([
    col.contractorDcs.findOne({ publicId: d.dcPublicId }),
    companyHeader(d.branchCode),
  ]);
  if (!dc) throw new NotFoundError();
  return {
    publicId,
    no: d.no,
    heading: "Contractor Material Inward",
    status: d.status,
    version: d.updatedAt.toISOString(),
    company,
    fields: [
      ["Inward Date", formatDate(d.date)],
      ["Contractor", d.contractorName],
      ["Returnable DC", d.dcNo],
      ["Contractor Challan No.", d.contractorDocNo],
      ["Contractor Challan Date", formatDate(d.contractorDocDate)],
      ["Customer Indent", dc.indentNo],
      ["Allowable Wastage", `${dc.wastage}%`],
      ["QC Remarks", d.qc?.note ?? ""],
    ],
    tables: [
      {
        title: "Semi-finished goods received",
        columns: [
          { label: "Product" },
          { label: "Receipt Qty", align: "right" },
          { label: "Accepted", align: "right" },
          { label: "Processed scrap", align: "right" },
        ],
        rows: [
          [
            dc.output.name,
            `${d.receivedQty} ${dc.output.uom}`,
            d.qc ? String(d.qc.accepted) : "—",
            d.qc ? String(d.qc.scrap) : "—",
          ],
        ],
      },
      {
        title: "Original raw material",
        columns: [
          { label: "Raw material" },
          ...RECON_KEYS.map((k) => ({ label: RECON_LABELS[k], align: "right" as const })),
        ],
        rows: d.lines.map((l) => {
          const issued = dc.lines.find((x) => x.lotId === l.lotId);
          return [`${issued?.name ?? ""} (${issued?.grnNo ?? ""})`, ...RECON_KEYS.map((k) => String(l[k]))];
        }),
      },
    ],
    notes: d.remarks ? [`Remarks: ${d.remarks}`] : [],
    actions: [
      ...(d.status === "Draft" && hasPermission(actor, IN.EDIT) ? (["edit"] as const) : []),
      ...(d.status === "QC Pending" && hasPermission(actor, IN.EDIT) ? (["qc"] as const) : []),
    ],
    printBlock: d.status === "Draft" ? "Post the inward before printing." : null,
    link: { href: recordHref("returnable", d.dcPublicId), label: `View ${d.dcNo}` },
  };
}

/** Why the quantities of an inward do not fit what is outstanding, or null. */
function overdrawn(
  dc: ContractorDcDoc,
  inwards: readonly ContractorInwardDoc[],
  inward: Pick<ContractorInwardDoc, "publicId" | "receivedQty" | "lines">,
) {
  const p = progress(dc, inwards, inward.publicId);
  for (const l of inward.lines) {
    const line = p.lines.find((x) => x.lotId === l.lotId);
    if (!line) return "Reload the linked challan's material lines.";
    if (reconTotal(l) > line.open) return `${line.name}: only ${line.open} ${line.uom} is outstanding.`;
  }
  const pendingOutput = roundQty(dc.output.expected - p.accepted - p.inInspection);
  return inward.receivedQty > pendingOutput ? `Receipt exceeds the pending output of ${pendingOutput}.` : null;
}

export async function saveInward(actor: ActorContext, input: InwardInput) {
  await scope(actor, input.publicId ? IN.EDIT : IN.CREATE);
  const col = await db();
  const existing = input.publicId ? await findInward(actor, input.publicId) : null;
  if (existing) {
    if (existing.status !== "Draft") fail("A posted inward cannot be changed.");
    if (existing.updatedAt.toISOString() !== input.version) fail(STALE);
  }
  const branch = await scope(actor, IN.VIEW);
  const dc = await col.contractorDcs.findOne({ publicId: input.dcPublicId, branchCode: branch.code });
  if (!dc || !isOpen(dc)) return fail("Select an open Returnable DC.");
  if (!validDate(input.date) || input.date < dc.date || input.date > todayIso())
    fail("The inward date must be between the DC date and today.");
  if (!text(input.contractorDocNo)) fail("Enter the contractor challan number.");
  if (!validDate(input.contractorDocDate)) fail("Enter the contractor challan date.");
  if (!(input.receivedQty >= 0)) fail("Enter a receipt quantity of zero or more.");
  const lines = input.lines.filter((l) => reconTotal(l) !== 0);
  if (lines.some((l) => RECON_KEYS.some((k) => !(l[k] >= 0)))) fail("Quantities cannot be negative.");
  if (!input.receivedQty && !lines.length) fail("Enter a goods receipt or a raw material quantity.");
  if (lines.some((l) => l.rejected + l.scrap > 0) && !text(input.remarks))
    fail("Enter remarks for rejected or scrap material.");

  const now = new Date();
  const publicId = existing?.publicId ?? newPublicId("cmi");
  const inwards = await inwardsOf(dc.publicId);
  const problem = overdrawn(dc, inwards, { publicId, receivedQty: input.receivedQty, lines });
  if (problem) fail(problem);
  const fields = {
    date: input.date,
    dcPublicId: dc.publicId,
    dcNo: dc.no,
    contractorName: dc.contractorName,
    contractorDocNo: text(input.contractorDocNo),
    contractorDocDate: input.contractorDocDate,
    receivedQty: input.receivedQty,
    lines,
    remarks: text(input.remarks),
    status: input.submit ? ("QC Pending" as const) : ("Draft" as const),
    updatedAt: now,
  };
  let no = existing?.no ?? "";
  if (existing) {
    const result = await col.contractorInwards.updateOne(
      { publicId, updatedAt: existing.updatedAt },
      { $set: fields },
    );
    if (!result.matchedCount) fail(STALE);
  } else {
    ({ no } = await insertNumbered(actor, col.contractorInwards, "CMI", {
      publicId,
      qc: null,
      createdByName: actorName(actor),
      createdAt: now,
      ...fields,
    }));
  }
  // Two inwards posted at once must not together exceed the challan: the later one goes back to draft.
  if (input.submit) {
    const late = overdrawn(dc, await inwardsOf(dc.publicId), { publicId, receivedQty: input.receivedQty, lines });
    if (late) {
      await col.contractorInwards.updateOne({ publicId }, { $set: { status: "Draft" } });
      fail(late);
    }
  }
  await audit(actor, existing ? "UPDATE" : "CREATE", "Contractor Inward", publicId, `${fields.status}: ${no}`);
  return { publicId, no };
}

/** Quality check: split the receipt into accepted and scrap, and take unused material back to stock. */
export async function postInwardQc(
  actor: ActorContext,
  input: { publicId: string; version: string; accepted: number; scrap: number; note: string },
) {
  await scope(actor, IN.EDIT);
  const col = await db();
  const inward = await findInward(actor, input.publicId);
  if (inward.updatedAt.toISOString() !== input.version) fail(STALE);
  if (inward.status !== "QC Pending") fail("This inward is not waiting for inspection.");
  const dc = await col.contractorDcs.findOne({ publicId: inward.dcPublicId });
  if (!dc || !isOpen(dc)) return fail("The linked Returnable DC is not open.");
  if (!(input.accepted >= 0 && input.scrap >= 0) || roundQty(input.accepted + input.scrap) !== inward.receivedQty)
    fail(`Accepted plus processed scrap must equal the receipt quantity of ${inward.receivedQty}.`);
  const p = progress(dc, await inwardsOf(dc.publicId));
  const overWaste = inward.lines.some((l) => {
    const line = p.lines.find((x) => x.lotId === l.lotId);
    return line && ((line.scrap + l.scrap) / line.qty) * 100 > dc.wastage;
  });
  if ((overWaste || input.scrap > 0) && !text(input.note))
    fail("Enter QC remarks: there is scrap, or the agreed wastage is exceeded.");

  const qc = { accepted: input.accepted, scrap: input.scrap, note: text(input.note), by: actorName(actor) };
  const done = await col.contractorInwards.updateOne(
    { publicId: inward.publicId, status: "QC Pending", updatedAt: inward.updatedAt },
    { $set: { status: "Completed", qc, updatedAt: new Date() } },
  );
  if (!done.matchedCount) fail(STALE);
  try {
    await postStockMoves(
      actor,
      "Contractor Return",
      inward.no,
      todayIso(),
      inward.lines.filter((l) => l.returned > 0).map((l) => ({ lotId: l.lotId, qty: -l.returned })),
    );
  } catch (error) {
    await col.contractorInwards.updateOne({ publicId: inward.publicId }, { $set: { status: "QC Pending", qc: null } });
    throw error;
  }
  await audit(actor, "UPDATE", "Contractor Inward", inward.publicId, `QC completed for ${inward.no}`);
  return { publicId: inward.publicId, no: inward.no };
}
