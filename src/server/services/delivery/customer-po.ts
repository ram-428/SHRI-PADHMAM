import { PERMISSIONS } from "@/constants/permissions";
import {
  money,
  type CpoContext,
  type DocModel,
  type ListModel,
  type RateRevision,
} from "@/features/delivery-challan/definitions";
import { hasPermission } from "@/lib/authorization";
import { NotFoundError } from "@/lib/errors";
import type { ActorContext } from "@/types/session";
import { formatDate } from "@/utils/format";

import { audit } from "../../audit";
import { newPublicId } from "../../crypto";
import { db } from "../../db";
import {
  actorName,
  companyHeader,
  customerOptions,
  fail,
  finishedProducts,
  insertNumbered,
  scope,
  text,
  validDate,
} from "./shared";

const P = PERMISSIONS.CUSTOMER_PO;

export async function rateRevisions(branchCode: string): Promise<RateRevision[]> {
  return (await db()).customerPos.find({ branchCode }).toArray();
}

export async function getCpoContext(actor: ActorContext): Promise<CpoContext> {
  const branch = await scope(actor, P.VIEW);
  const [customers, products, revisions] = await Promise.all([
    customerOptions(branch.code),
    finishedProducts(branch.code),
    rateRevisions(branch.code),
  ]);
  return {
    customers,
    products,
    // Plain objects only: these are handed to the client form.
    revisions: revisions.map(({ no, seq, customerId, effectiveFrom, reference, items }) => ({
      no,
      seq,
      customerId,
      effectiveFrom,
      reference,
      items: items.map(({ item, rate }) => ({ item, rate })),
    })),
  };
}

export async function listCustomerPos(actor: ActorContext): Promise<ListModel> {
  const branch = await scope(actor, P.VIEW);
  const docs = await (await db()).customerPos
    .find({ branchCode: branch.code })
    .sort({ effectiveFrom: -1, seq: -1 })
    .toArray();
  return {
    columns: [
      { label: "PO No." },
      { label: "Customer PO Ref." },
      { label: "Effective From" },
      { label: "Customer" },
      { label: "Address" },
      { label: "Products", align: "right" },
    ],
    rows: docs.map((d) => ({
      id: d.publicId,
      cells: [
        d.no,
        d.reference || "—",
        formatDate(d.effectiveFrom),
        d.customerName,
        d.address,
        String(d.items.length),
      ],
      status: "",
      party: d.customerName,
      date: d.effectiveFrom,
      canEdit: hasPermission(actor, P.CREATE),
    })),
  };
}

export async function findCustomerPo(actor: ActorContext, publicId: string) {
  const branch = await scope(actor, P.VIEW);
  const doc = await (await db()).customerPos.findOne({ publicId, branchCode: branch.code });
  if (!doc) throw new NotFoundError();
  return doc;
}

export async function customerPoView(actor: ActorContext, publicId: string): Promise<DocModel> {
  const d = await findCustomerPo(actor, publicId);
  return {
    publicId,
    no: d.no,
    heading: "Customer Purchase Order",
    status: "",
    version: d.createdAt.toISOString(),
    company: await companyHeader(d.branchCode),
    fields: [
      ["Customer", d.customerName],
      ["Address", d.address],
      ["Customer PO No.", d.reference],
      ["Effective From", formatDate(d.effectiveFrom)],
      ["Revision of", d.revisionOf],
      ["Entered by", d.createdByName],
    ],
    tables: [
      {
        title: "Product rates",
        columns: [{ label: "Product" }, { label: "UOM" }, { label: "Unit Rate", align: "right" }],
        rows: d.items.map((i) => [i.name, i.uom, money(i.rate)]),
      },
    ],
    notes: ["These rates apply until a newer effective date is saved for the same customer and product."],
    actions: hasPermission(actor, P.CREATE) ? ["revise"] : [],
  };
}

export interface CpoInput {
  customerId: string;
  address: string;
  reference: string;
  effectiveFrom: string;
  revisionOf: string;
  items: { item: string; rate: number }[];
}

/** Every save adds a new rate record; earlier ones are never changed. */
export async function saveCustomerPo(actor: ActorContext, input: CpoInput) {
  const branch = await scope(actor, P.CREATE);
  const [customers, products] = await Promise.all([
    customerOptions(branch.code),
    finishedProducts(branch.code),
  ]);
  const customer = customers.find((c) => c.id === input.customerId);
  if (!customer) return fail("Select an active customer.");
  if (!text(input.address)) fail("Enter the customer address.");
  if (!validDate(input.effectiveFrom)) fail("Enter a valid Effective From date.");
  if (!input.items.length) fail("Add at least one product.");
  if (new Set(input.items.map((i) => i.item)).size !== input.items.length)
    fail("Each product can appear only once.");
  const items = input.items.map((line, index) => {
    const product = products.find((p) => p.id === line.item);
    if (!product) return fail(`Line ${index + 1}: select a finished-goods product.`);
    if (!Number.isFinite(line.rate) || line.rate < 0 || line.rate > 1e9)
      return fail(`Line ${index + 1} (${product.name}): enter a unit rate of zero or more.`);
    return { item: product.id, name: product.name, uom: product.uom, rate: line.rate };
  });

  const col = await db();
  const publicId = newPublicId("cpo");
  const { no } = await insertNumbered(actor, col.customerPos, "CPO", {
    publicId,
    customerId: customer.id,
    customerName: customer.name,
    address: text(input.address),
    reference: text(input.reference),
    effectiveFrom: input.effectiveFrom,
    revisionOf: text(input.revisionOf),
    items,
    createdByName: actorName(actor),
    createdAt: new Date(),
  });
  await audit(actor, "CREATE", "Customer PO", publicId, `Customer rates ${no} for ${customer.name}`);
  return { publicId, no };
}
