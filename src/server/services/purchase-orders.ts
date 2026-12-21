import { PERMISSIONS } from "@/constants/permissions";
import { DATE_PATTERN } from "@/features/customer-indent/definitions";
import { decimalPlaces, uomDecimals, type SupplierLine } from "@/features/masters/definitions";
import {
  PO_ACTIONS,
  allowedActions,
  isEditable,
  moqShortfall,
  needsReason,
  orderTotal,
  paymentTerm,
  supplierTerms,
  type PoAction,
  type PoContact,
  type PoContext,
  type PoDetail,
  type PoLine,
  type PoListItem,
  type PoParty,
  type PoRights,
  type PoSpec,
  type PoStatus,
  type PoSupplier,
  type PoSupplierItem,
  type PoTerm,
  type ShipCategory,
} from "@/features/purchase-orders/definitions";
import { assertPermission, hasPermission } from "@/lib/authorization";
import { ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import type { ActorContext } from "@/types/session";

import { audit } from "../audit";
import { getSelectedBranch } from "../branch-context";
import { newPublicId } from "../crypto";
import { db } from "../db";
import type { PurchaseOrderDoc } from "../models";
import { getMasterContext, listMaster } from "./masters";

const text = (v: unknown) => String(v ?? "").trim();

/** A business-rule failure shown to the user as-is. */
const fail = (message: string): never => {
  throw new ValidationError(message, { fieldErrors: [{ field: "root", message }] });
};

const STALE = "This purchase order was changed by someone else. Reload the page and try again.";

export function poRights(actor: ActorContext): PoRights {
  return {
    create: hasPermission(actor, PERMISSIONS.PURCHASE_ORDER.CREATE),
    edit: hasPermission(actor, PERMISSIONS.PURCHASE_ORDER.EDIT),
    approve: hasPermission(actor, PERMISSIONS.PURCHASE_ORDER.APPROVE),
  };
}

// ---------------------------------------------------------------- master lookups

interface AddressSource {
  address1?: unknown;
  address2?: unknown;
  district?: unknown;
  city?: unknown;
  state?: unknown;
  pincode?: unknown;
  gst?: unknown;
  phone?: unknown;
  email?: unknown;
}

/** An item's characteristics and Standards, as printed under Specifications. */
function specsOf(rows: unknown): PoSpec[] {
  return (Array.isArray(rows) ? rows : [])
    .map((r: { characteristic?: unknown; standard?: unknown }) => ({
      characteristic: text(r?.characteristic),
      standard: text(r?.standard),
    }))
    .filter((r) => r.characteristic || r.standard);
}

const party = (key: string, name: string, r: AddressSource): PoParty => ({
  key,
  name,
  address: [r.address1, r.address2, r.district]
    .map((part) => text(part).replace(/[\s,]+$/, ""))
    .filter(Boolean)
    .join(", "),
  city: text(r.city),
  state: text(r.state),
  pin: text(r.pincode),
  country: "India",
  gst: text(r.gst),
  phone: text(r.phone),
  email: text(r.email),
});

/** Active suppliers, buying locations and delivery addresses from the Masters. */
export async function getPoContext(actor: ActorContext): Promise<PoContext> {
  assertPermission(actor, PERMISSIONS.PURCHASE_ORDER.VIEW);
  const col = await db();
  const selected = await getSelectedBranch(actor);
  const [organization, branches, suppliers, maps, items, uoms, characteristics, me] =
    await Promise.all([
      col.organization.findOne({}),
      col.branches.find({ status: "ACTIVE" }).sort({ name: 1 }).toArray(),
      listMaster("suppliers", selected.code),
      listMaster("supplier-maps", selected.code),
      listMaster("items", selected.code),
      listMaster("uoms", selected.code),
      listMaster("item-characteristics", selected.code),
      col.users.findOne({ publicId: actor.user.publicId }),
    ]);
  if (!organization) throw new NotFoundError();

  const company = party("company", organization.name, {
    address1: organization.addressLine,
    address2: organization.addressLine2,
    district: organization.district,
    city: organization.city,
    state: organization.state,
    pincode: organization.postalCode,
    gst: organization.taxId,
    phone: organization.phone,
    email: organization.email,
  });
  const branchParties = branches.map((b) =>
    party(`branch:${b.code}`, `${organization.name} - ${b.name}`, { ...b, address1: b.address }),
  );
  const ownBranch = branchParties.find((b) => b.key === `branch:${selected.code}`);
  // The order's header carries the company name only, never the branch's. A branch whose address
  // is not filled in yet prints the company's registered address.
  const issuer = ownBranch?.address
    ? { ...ownBranch, name: company.name }
    : {
        ...company,
        gst: ownBranch?.gst || company.gst,
        phone: ownBranch?.phone || company.phone,
        email: ownBranch?.email || company.email,
      };

  const itemById = new Map(items.filter((i) => i.active !== false).map((i) => [i.id, i]));
  const specsByItem = new Map(characteristics.map((c) => [text(c.item), specsOf(c.specifications)]));
  const uomList = uoms.map((u) => ({ symbol: text(u.symbol), decimals: Number(u.decimals ?? 3) }));

  const supplierOptions: PoSupplier[] = suppliers
    .filter((s) => s.active !== false)
    .map((s) => {
      const lines = maps
        .filter((m) => m.supplier === s.id && m.active !== false)
        .flatMap((m) => (m.lines ?? []) as SupplierLine[]);
      const mapped = new Map<string, PoSupplierItem>();
      for (const line of lines) {
        const item = itemById.get(line.item);
        if (!item || mapped.has(line.item)) continue;
        mapped.set(line.item, {
          item: item.id,
          name: text(item.name),
          sap: text(item.fer),
          specs: specsByItem.get(item.id) ?? [],
          uom: text(item.uom),
          decimals: uomDecimals(uomList, text(item.uom)),
          lead: Number(line.lead) || 0,
          moq: Number(line.moq) || 0,
          price: text(line.price),
          effectiveFrom: text(line.effectiveFrom),
          priceHistory: line.priceHistory ?? [],
        });
      }
      const payment = paymentTerm(text(s.paymentType), text(s.creditDays), text(s.advancePercent));
      return {
        id: s.id,
        party: party(s.id, text(s.name), {
          address1: s.corpAddress1,
          address2: s.corpAddress2,
          district: s.corpDistrict,
          city: s.corpCity,
          state: s.corpState,
          pincode: s.corpPincode,
          gst: s.gst,
          phone: s.primaryPhone,
        }),
        paymentTerm: payment,
        terms: supplierTerms(s, payment),
        items: [...mapped.values()],
      };
    });

  // Subcontractors are kept in the Supplier Master; material goes to their factory.
  const subcontractorParties = suppliers
    .filter((s) => s.active !== false)
    .map((s) => {
      const at = text(s.factoryAddress1) ? "factory" : "corp";
      return party(`subcontractor:${s.id}`, text(s.name), {
        address1: s[`${at}Address1`],
        address2: s[`${at}Address2`],
        district: s[`${at}District`],
        city: s[`${at}City`],
        state: s[`${at}State`],
        pincode: s[`${at}Pincode`],
        gst: s.gst,
        phone: s.primaryPhone,
      });
    });

  const buying = [company, ...branchParties];
  return {
    issuer,
    suppliers: supplierOptions,
    billTo: buying,
    shipTo: { Company: buying, Subcontractor: subcontractorParties },
    defaultParty: ownBranch?.key ?? "company",
    author: { name: actorName(actor), email: actor.user.email, phone: me?.phone ?? "" },
  };
}

// ---------------------------------------------------------------- reads

const latestDelivery = (lines: readonly PoLine[]) =>
  lines.reduce((latest, l) => (l.delivery > latest ? l.delivery : latest), "");

/** Orders of the branch selected in the header, newest first. */
export async function listPurchaseOrders(actor: ActorContext): Promise<PoListItem[]> {
  assertPermission(actor, PERMISSIONS.PURCHASE_ORDER.VIEW);
  const branch = await getSelectedBranch(actor);
  const docs = await (
    await db()
  ).purchaseOrders
    .find({ branchCode: branch.code })
    .sort({ createdAt: -1, seq: -1 })
    .toArray();
  return docs.map((d) => ({
    publicId: d.publicId,
    no: d.no,
    date: d.date,
    supplierId: d.supplierId,
    supplierName: d.supplier.name,
    delivery: latestDelivery(d.lines),
    total: d.total,
    status: d.status,
  }));
}

async function findOrder(actor: ActorContext, publicId: string): Promise<PurchaseOrderDoc> {
  const branch = await getSelectedBranch(actor);
  const doc = await (await db()).purchaseOrders.findOne({ publicId, branchCode: branch.code });
  if (!doc) throw new NotFoundError();
  return doc;
}

export async function getPurchaseOrder(actor: ActorContext, publicId: string): Promise<PoDetail> {
  assertPermission(actor, PERMISSIONS.PURCHASE_ORDER.VIEW);
  const d = await findOrder(actor, publicId);
  const col = await db();
  // Orders saved before SAP codes, specifications and the creator's contact were stored get them
  // from the Masters and the user record.
  const needsItems = d.lines.some((l) => l.sap === undefined || l.specs === undefined);
  const [organization, author, items, characteristics] = await Promise.all([
    col.organization.findOne({}),
    d.creator ? Promise.resolve(null) : col.users.findOne({ publicId: d.createdBy }),
    needsItems ? listMaster("items", d.branchCode) : Promise.resolve([]),
    needsItems ? listMaster("item-characteristics", d.branchCode) : Promise.resolve([]),
  ]);
  const sapOf = new Map(items.map((i) => [i.id, text(i.fer)]));
  const specsOfItem = new Map(characteristics.map((c) => [text(c.item), specsOf(c.specifications)]));
  const contact: PoContact =
    d.creator ??
    (author
      ? { name: `${author.firstName} ${author.lastName}`.trim(), email: author.email, phone: author.phone ?? "" }
      : { name: "", email: "", phone: "" });
  return {
    publicId: d.publicId,
    no: d.no,
    date: d.date,
    status: d.status,
    requisition: d.requisition,
    supplierId: d.supplierId,
    shipCategory: d.shipCategory,
    // The header carries the company name only; orders saved earlier had the branch added to it.
    issuer: { ...d.issuer, name: organization?.name ?? d.issuer.name },
    supplier: { ...d.supplier },
    billTo: { ...d.billTo },
    shipTo: { ...d.shipTo },
    lines: d.lines.map((l) => ({
      ...l,
      sap: l.sap ?? sapOf.get(l.item) ?? "",
      specs: l.specs ?? specsOfItem.get(l.item) ?? [],
    })),
    total: d.total,
    terms: d.terms.map((t) => ({ ...t })),
    specification: d.specification,
    despatchMode: d.despatchMode ?? "",
    deliveryNote: d.deliveryNote ?? "",
    contact,
    history: d.history.map((h) => ({ ...h, at: h.at.toISOString() })),
    version: d.updatedAt.toISOString(),
  };
}

// ---------------------------------------------------------------- save

export interface PoLineInput {
  item: string;
  qty: number;
  rate: number;
  delivery: string;
}

export interface SavePoInput {
  /** Existing order to change; null to create. */
  publicId: string | null;
  /** `version` of the order being changed. */
  version: string | null;
  date: string;
  requisition: string;
  supplier: string;
  billTo: string;
  shipCategory: ShipCategory;
  shipTo: string;
  lines: PoLineInput[];
  terms: PoTerm[];
  specification: string;
  despatchMode: string;
  deliveryNote: string;
  /** false saves a draft; true also sends it for approval. */
  submit: boolean;
}

type OrderFields = Pick<
  SavePoInput,
  "date" | "supplier" | "billTo" | "shipCategory" | "shipTo" | "lines"
>;

/** Checks an order against the Masters and copies the names and addresses it prints. */
function build(input: OrderFields, context: PoContext) {
  if (!DATE_PATTERN.test(input.date)) fail("Enter a valid PO date.");
  const supplier = context.suppliers.find((s) => s.id === input.supplier);
  if (!supplier) return fail("Choose an active supplier from the Supplier Master.");
  const billTo = context.billTo.find((p) => p.key === input.billTo);
  if (!billTo) return fail("Choose the Bill To address.");
  const shipTo = context.shipTo[input.shipCategory]?.find((p) => p.key === input.shipTo);
  if (!shipTo) return fail("Choose the Ship To address.");
  if (!input.lines.length) fail("Add at least one product.");

  const lines: PoLine[] = input.lines.map((l, i) => {
    const item = supplier.items.find((x) => x.item === l.item);
    if (!item)
      return fail(
        `Line ${i + 1}: choose an active item mapped to ${supplier.party.name} in Supplier–Item Mapping.`,
      );
    const who = `Line ${i + 1} (${item.name})`;
    if (!DATE_PATTERN.test(l.delivery) || l.delivery < input.date)
      fail(`${who}: enter an expected delivery date on or after the PO date.`);
    if (!(l.qty > 0) || l.qty > 1e9) fail(`${who}: enter a quantity greater than zero.`);
    if (decimalPlaces(l.qty) > item.decimals)
      fail(
        item.decimals === 0
          ? `${who}: ${item.uom} takes whole numbers only.`
          : `${who}: ${item.uom} allows up to ${item.decimals} decimal places.`,
      );
    if (!(l.rate > 0) || l.rate > 1e9) fail(`${who}: enter a unit price greater than zero.`);
    return {
      item: item.item,
      name: item.name,
      sap: item.sap,
      specs: item.specs,
      uom: item.uom,
      qty: l.qty,
      rate: l.rate,
      delivery: l.delivery,
    };
  });

  // The total of each item, over all its lines, has to reach the MOQ from Supplier–Item Mapping.
  const shortfall = moqShortfall(lines, supplier.items);
  if (shortfall) fail(shortfall);

  return {
    supplierId: supplier.id,
    supplier: supplier.party,
    billTo,
    shipTo,
    lines,
    total: orderTotal(lines),
  };
}

/** Next document number sequence for the branch and numbering year (never below the configured starting sequence). */
async function nextSequence(branchCode: string, year: string): Promise<number> {
  const col = await db();
  const start =
    Number(
      (await col.master("number-settings").findOne({ branch: branchCode, document: "PO" }))
        ?.startSerial ?? 1,
    ) || 1;
  const last = await col.purchaseOrders
    .find({ branchCode, year })
    .sort({ seq: -1 })
    .limit(1)
    .toArray();
  return Math.max(start, (last[0]?.seq ?? 0) + 1);
}

const actorName = (actor: ActorContext) => `${actor.user.firstName} ${actor.user.lastName}`.trim();

export async function savePurchaseOrder(
  actor: ActorContext,
  input: SavePoInput,
): Promise<{ publicId: string; no: string; status: PoStatus }> {
  assertPermission(
    actor,
    input.publicId ? PERMISSIONS.PURCHASE_ORDER.EDIT : PERMISSIONS.PURCHASE_ORDER.CREATE,
  );
  const col = await db();
  const [existing, context] = await Promise.all([
    input.publicId ? findOrder(actor, input.publicId) : Promise.resolve(null),
    getPoContext(actor),
  ]);
  if (existing) {
    if (!isEditable(existing.status))
      fail(`A purchase order that is ${existing.status.toLowerCase()} cannot be changed.`);
    if (existing.updatedAt.toISOString() !== input.version) fail(STALE);
  }

  const now = new Date();
  const status: PoStatus = input.submit ? "Pending Approval" : "Draft";
  // An approved order that is changed has to be approved again.
  const amended = existing?.status === "Approved";
  const action = amended
    ? input.submit
      ? "Amended and submitted for approval"
      : "Amended, back to draft"
    : input.submit
      ? "Submitted for approval"
      : "Draft saved";
  const entry = { action, by: actorName(actor), at: now, reason: "" };
  const fields = {
    ...build(input, context),
    date: input.date,
    requisition: text(input.requisition),
    shipCategory: input.shipCategory,
    issuer: context.issuer,
    terms: input.terms.map((t) => ({ title: text(t.title), text: text(t.text) })),
    specification: text(input.specification),
    despatchMode: text(input.despatchMode),
    deliveryNote: text(input.deliveryNote),
    status,
    updatedAt: now,
  };

  if (existing) {
    const result = await col.purchaseOrders.updateOne(
      { publicId: existing.publicId, updatedAt: existing.updatedAt },
      { $set: fields, $push: { history: entry } },
    );
    if (!result.matchedCount) fail(STALE);
    await audit(
      actor,
      "UPDATE",
      "Purchase Order",
      existing.publicId,
      `${action}: purchase order ${existing.no}`,
    );
    return { publicId: existing.publicId, no: existing.no, status };
  }

  const [branch, { numberingYear: year }] = await Promise.all([
    getSelectedBranch(actor),
    getMasterContext(actor),
  ]);
  const publicId = newPublicId("po");
  const creator = context.author;
  for (let attempt = 0; ; attempt += 1) {
    const seq = await nextSequence(branch.code, year);
    const no = `${branch.code}-PO-${year}-${String(seq).padStart(5, "0")}`;
    try {
      await col.purchaseOrders.insertOne({
        publicId,
        no,
        branchCode: branch.code,
        year,
        seq,
        createdBy: actor.user.publicId,
        creator,
        createdAt: now,
        history: [entry],
        ...fields,
      });
      await audit(actor, "CREATE", "Purchase Order", publicId, `${action}: purchase order ${no}`);
      return { publicId, no, status };
    } catch (error) {
      // Two people saving at once picked the same number: take the next one.
      if ((error as { code?: number }).code === 11000 && attempt < 4) continue;
      throw error;
    }
  }
}

// ---------------------------------------------------------------- workflow

export interface MovePoInput {
  publicId: string;
  version: string;
  action: PoAction;
  reason: string;
}

/** Submit, approve, reject, issue or cancel an order. */
export async function movePurchaseOrder(
  actor: ActorContext,
  input: MovePoInput,
): Promise<{ publicId: string; no: string; status: PoStatus }> {
  assertPermission(actor, PERMISSIONS.PURCHASE_ORDER.VIEW);
  const doc = await findOrder(actor, input.publicId);
  if (doc.updatedAt.toISOString() !== input.version) fail(STALE);

  const step = PO_ACTIONS[input.action];
  if (!(step.from as readonly PoStatus[]).includes(doc.status))
    fail(`A purchase order that is ${doc.status.toLowerCase()} cannot take this step.`);
  if (!allowedActions(doc.status, poRights(actor)).includes(input.action))
    throw new ForbiddenError();
  const reason = text(input.reason);
  if (needsReason(input.action) && !reason) fail("Enter a reason.");

  // A draft may have gone out of date since it was saved: check it again before it goes for approval.
  const refreshed =
    input.action === "submit"
      ? build(
          {
            date: doc.date,
            supplier: doc.supplierId,
            billTo: doc.billTo.key,
            shipCategory: doc.shipCategory,
            shipTo: doc.shipTo.key,
            lines: doc.lines,
          },
          await getPoContext(actor),
        )
      : {};

  const now = new Date();
  const result = await (
    await db()
  ).purchaseOrders.updateOne(
    { publicId: doc.publicId, updatedAt: doc.updatedAt },
    {
      $set: { ...refreshed, status: step.to, updatedAt: now },
      $push: { history: { action: step.done, by: actorName(actor), at: now, reason } },
    },
  );
  if (!result.matchedCount) fail(STALE);
  await audit(
    actor,
    "UPDATE",
    "Purchase Order",
    doc.publicId,
    `${step.done}: purchase order ${doc.no}`,
  );
  return { publicId: doc.publicId, no: doc.no, status: step.to };
}
