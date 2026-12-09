import { PERMISSIONS } from "@/constants/permissions";
import {
  DATE_PATTERN,
  MONTH_PATTERN,
  QTY_KEYS,
  WEEK_COUNT,
  sumOf,
  type IndentCustomer,
  type IndentDetail,
  type IndentEntryContext,
  type IndentListItem,
  type IndentRow,
  type IndentSku,
} from "@/features/customer-indent/definitions";
import { assertPermission } from "@/lib/authorization";
import { NotFoundError, ValidationError } from "@/lib/errors";
import type { ActorContext } from "@/types/session";

import { audit } from "../audit";
import { getSelectedBranch } from "../branch-context";
import { newPublicId } from "../crypto";
import { db } from "../db";
import type { CustomerIndentDoc } from "../models";
import { getMasterContext, listMaster } from "./masters";

const text = (v: unknown) => String(v ?? "").trim();

/** A business-rule failure shown to the user as-is. */
const fail = (message: string): never => {
  throw new ValidationError(message, { fieldErrors: [{ field: "root", message }] });
};

// ---------------------------------------------------------------- lookups

/** Active customers and finished-goods SKUs from the Masters. */
async function masterLists(): Promise<{
  customers: IndentCustomer[];
  skus: IndentSku[];
  allCustomers: Map<string, string>;
  allSkus: Map<string, IndentSku>;
}> {
  const [customerRecords, itemRecords] = await Promise.all([
    listMaster("customers"),
    listMaster("items"),
  ]);
  const customers = customerRecords
    .filter((c) => c.active !== false)
    .map((c) => ({ id: c.id, name: text(c.name) }));
  const skus = itemRecords
    .filter((i) => i.active !== false && i.type === "Finished Goods")
    .map((i) => ({ id: i.id, name: text(i.name), uom: text(i.uom) }));
  return {
    customers,
    skus,
    allCustomers: new Map(customerRecords.map((c) => [c.id, text(c.name)])),
    allSkus: new Map(
      itemRecords.map((i) => [i.id, { id: i.id, name: text(i.name), uom: text(i.uom) }]),
    ),
  };
}

const toListItem = (d: CustomerIndentDoc, customers: Map<string, string>): IndentListItem => ({
  publicId: d.publicId,
  no: d.no,
  date: d.date,
  customer: d.customer,
  customerName: customers.get(d.customer) ?? d.customer,
  month: d.month,
  status: d.status,
  skuCount: d.rows.length,
  createdAt: d.createdAt.toISOString(),
});

// ---------------------------------------------------------------- reads

/** Indents of the branch selected in the header, newest first. */
export async function listIndents(actor: ActorContext): Promise<IndentListItem[]> {
  assertPermission(actor, PERMISSIONS.CUSTOMER_INDENT.VIEW);
  const branch = await getSelectedBranch(actor);
  const [docs, { allCustomers }] = await Promise.all([
    (await db()).customerIndents
      .find({ branchCode: branch.code })
      .sort({ createdAt: -1, seq: -1 })
      .toArray(),
    masterLists(),
  ]);
  return docs.map((d) => toListItem(d, allCustomers));
}

export async function getIndent(actor: ActorContext, publicId: string): Promise<IndentDetail> {
  assertPermission(actor, PERMISSIONS.CUSTOMER_INDENT.VIEW);
  const branch = await getSelectedBranch(actor);
  const doc = await (await db()).customerIndents.findOne({ publicId, branchCode: branch.code });
  if (!doc) throw new NotFoundError();
  const { allCustomers } = await masterLists();
  return {
    ...toListItem(doc, allCustomers),
    remarks: doc.remarks,
    rows: doc.rows.map((r) => ({ ...r, w: [...r.w] })),
  };
}

/** What the entry screen needs: customers, SKUs, and submitted history to pre-fill from. */
export async function getEntryContext(actor: ActorContext): Promise<IndentEntryContext> {
  assertPermission(actor, PERMISSIONS.CUSTOMER_INDENT.VIEW);
  const branch = await getSelectedBranch(actor);
  const [{ customers, skus }, docs] = await Promise.all([
    masterLists(),
    (await db()).customerIndents
      .find({ branchCode: branch.code, status: "Submitted" })
      .sort({ createdAt: 1, seq: 1 })
      .toArray(),
  ]);
  return {
    customers,
    skus,
    history: docs.map((d) => ({
      customer: d.customer,
      month: d.month,
      rows: d.rows.map((r) => ({ ...r, w: [...r.w] })),
    })),
  };
}

// ---------------------------------------------------------------- save

export interface SaveIndentInput {
  /** Existing draft to update; null to create. */
  publicId: string | null;
  date: string;
  customer: string;
  month: string;
  remarks: string;
  rows: IndentRow[];
  /** "Draft" saves for later; "Submitted" records the indent. */
  status: "Draft" | "Submitted";
}

/** Next document number sequence for the branch and numbering year (never below the configured starting sequence). */
async function nextSequence(branchCode: string, year: string): Promise<number> {
  const col = await db();
  const start =
    Number(
      (await col.master("number-settings").findOne({ branch: branchCode, document: "CI" }))
        ?.startSerial ?? 1,
    ) || 1;
  const last = await col.customerIndents
    .find({ branchCode, year })
    .sort({ seq: -1 })
    .limit(1)
    .toArray();
  return Math.max(start, (last[0]?.seq ?? 0) + 1);
}

function validate(
  input: SaveIndentInput,
  customers: Set<string>,
  activeSkus: Set<string>,
  names: Map<string, IndentSku>,
  existingSkus: Set<string>,
) {
  if (!DATE_PATTERN.test(input.date)) fail("Enter a valid indent date.");
  if (!MONTH_PATTERN.test(input.month)) fail("Enter a valid firm month.");
  if (!customers.has(input.customer)) fail("Choose an active customer from the Customer Master.");
  if (!input.rows.length) fail("Add at least one SKU.");
  if (new Set(input.rows.map((r) => r.sku)).size !== input.rows.length)
    fail("A SKU can appear only once in an indent.");
  for (const row of input.rows) {
    const name = names.get(row.sku)?.name ?? row.sku;
    // New SKUs must be active finished goods; one already on this draft may stay even if deactivated since.
    if (!activeSkus.has(row.sku) && !existingSkus.has(row.sku))
      fail(`${name}: choose an active finished-goods item from the Item Master.`);
    if (row.w.length !== WEEK_COUNT) fail(`${name}: enter all ${WEEK_COUNT} weekly quantities.`);
    for (const v of [...QTY_KEYS.map((k) => row[k]), ...row.w]) {
      if (!Number.isInteger(v) || v < 0)
        fail(`${name}: quantities must be whole numbers of zero or more.`);
    }
    if (input.status === "Submitted" && sumOf(row.w) !== row.firm)
      fail(
        `${name}: weekly quantities (${sumOf(row.w)}) must add up to the firm month quantity (${row.firm}).`,
      );
  }
}

export async function saveIndent(
  actor: ActorContext,
  input: SaveIndentInput,
): Promise<{ publicId: string; no: string; status: "Draft" | "Submitted" }> {
  assertPermission(
    actor,
    input.publicId ? PERMISSIONS.CUSTOMER_INDENT.EDIT : PERMISSIONS.CUSTOMER_INDENT.CREATE,
  );
  const col = await db();
  const branch = await getSelectedBranch(actor);
  // Independent reads go out together: each one is a network round trip.
  const [existing, { customers, skus, allSkus }, context] = await Promise.all([
    input.publicId
      ? col.customerIndents.findOne({ publicId: input.publicId, branchCode: branch.code })
      : Promise.resolve(null),
    masterLists(),
    input.publicId ? Promise.resolve(null) : getMasterContext(actor),
  ]);
  if (input.publicId && !existing) throw new NotFoundError();

  validate(
    { ...input, customer: text(input.customer), month: text(input.month) },
    new Set(customers.map((c) => c.id)),
    new Set(skus.map((s) => s.id)),
    allSkus,
    new Set(existing?.rows.map((r) => r.sku)),
  );
  const now = new Date();
  const rows = input.rows.map((r) => ({
    sku: r.sku,
    past: r.past,
    firm: r.firm,
    f1: r.f1,
    f2: r.f2,
    w: [...r.w],
  }));
  const fields = {
    date: input.date,
    customer: input.customer,
    month: input.month,
    remarks: text(input.remarks),
    rows,
    status: input.status,
    updatedAt: now,
    submittedAt: input.status === "Submitted" ? now : null,
  };

  if (existing) {
    await col.customerIndents.updateOne({ publicId: existing.publicId }, { $set: fields });
    await audit(
      actor,
      "UPDATE",
      "Customer Indent",
      existing.publicId,
      `${input.status === "Submitted" ? "Submitted" : "Saved draft"} customer indent ${existing.no}`,
    );
    return { publicId: existing.publicId, no: existing.no, status: input.status };
  }

  const year = (context ?? (await getMasterContext(actor))).numberingYear;
  const publicId = newPublicId("ind");
  for (let attempt = 0; ; attempt += 1) {
    const seq = await nextSequence(branch.code, year);
    const no = `${branch.code}-CI-${year}-${String(seq).padStart(5, "0")}`;
    try {
      await col.customerIndents.insertOne({
        publicId,
        no,
        branchCode: branch.code,
        year,
        seq,
        createdBy: actor.user.publicId,
        createdAt: now,
        ...fields,
      });
      await audit(
        actor,
        "CREATE",
        "Customer Indent",
        publicId,
        `${input.status === "Submitted" ? "Submitted" : "Created draft"} customer indent ${no}`,
      );
      return { publicId, no, status: input.status };
    } catch (error) {
      // Two people saving at once picked the same number: take the next one.
      if ((error as { code?: number }).code === 11000 && attempt < 4) continue;
      throw error;
    }
  }
}

export async function deleteIndent(actor: ActorContext, publicId: string): Promise<null> {
  assertPermission(actor, PERMISSIONS.CUSTOMER_INDENT.DELETE);
  const col = await db();
  const branch = await getSelectedBranch(actor);
  const doc = await col.customerIndents.findOne({ publicId, branchCode: branch.code });
  if (!doc) throw new NotFoundError();
  if (doc.status === "Submitted")
    fail("A submitted indent cannot be deleted. Its history is kept for the variance reports.");
  await col.customerIndents.deleteOne({ publicId, status: "Draft" });
  await audit(
    actor,
    "DELETE",
    "Customer Indent",
    publicId,
    `Deleted draft customer indent ${doc.no}`,
  );
  return null;
}
