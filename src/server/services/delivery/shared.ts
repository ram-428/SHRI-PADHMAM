import type { Collection, Filter } from "mongodb";

import type { PermissionKey } from "@/constants/permissions";
import { DATE_PATTERN } from "@/features/customer-indent/definitions";
import type { CustomerOption, ProductOption, TransportOption } from "@/features/delivery-challan/definitions";
import { isFinishedGoods, type MasterRecord, type WarehouseRow } from "@/features/masters/definitions";
import { assertPermission } from "@/lib/authorization";
import { ValidationError } from "@/lib/errors";
import type { ActorContext } from "@/types/session";
import { DEFAULT_TIME_ZONE } from "@/utils/format";

import { getSelectedBranch } from "../../branch-context";
import { db } from "../../db";
import { getMasterContext, listMaster } from "../masters";

export const text = (v: unknown) => String(v ?? "").trim();

/** A business-rule failure shown to the user as-is. */
export const fail = (message: string): never => {
  throw new ValidationError(message, { fieldErrors: [{ field: "root", message }] });
};

export const STALE = "This record was changed by someone else. Reload the page and try again.";

export const todayIso = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: DEFAULT_TIME_ZONE }).format(new Date());

export const validDate = (v: string) =>
  DATE_PATTERN.test(v) &&
  !Number.isNaN(Date.parse(v)) &&
  new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v;

export const actorName = (actor: ActorContext) =>
  `${actor.user.firstName} ${actor.user.lastName}`.trim();

/** The Transporter Master as the challan forms offer it: one entry per transporter and truck. */
export async function transportOptions(branchCode: string): Promise<TransportOption[]> {
  return (await listMaster("transporters", branchCode))
    .map((t) => ({
      id: t.id,
      active: t.active !== false,
      transporter: text(t.name),
      truck: text(t.truckNo),
      driver: text(t.driverName),
      mobile: text(t.driverMobile),
    }))
    .sort((a, b) => a.transporter.localeCompare(b.transporter) || a.truck.localeCompare(b.truck));
}

/** Checks the permission and returns the branch every record belongs to. */
export async function scope(actor: ActorContext, permission: PermissionKey) {
  assertPermission(actor, permission);
  return getSelectedBranch(actor);
}

/** Name, address and GST number printed at the head of a challan. */
export async function companyHeader(branchCode: string) {
  const col = await db();
  const [organization, branch] = await Promise.all([
    col.organization.findOne({}),
    col.branches.findOne({ code: branchCode }),
  ]);
  return {
    name: organization?.name ?? "",
    address: [branch?.address, branch?.address2, branch?.city, branch?.state, branch?.pincode]
      .map((p) => text(p).replace(/[\s,]+$/, ""))
      .filter(Boolean)
      .join(", "),
    gst: text(branch?.gst ?? organization?.taxId),
  };
}

export const addressOf = (r: object) => {
  const a = r as Record<string, unknown>;
  return ["address1", "address2", "city", "district", "state", "pincode"]
    .map((k) => text(a[k]).replace(/[\s,]+$/, ""))
    .filter(Boolean)
    .join(", ");
};

export const toCustomer = (c: MasterRecord): CustomerOption => ({
  id: c.id,
  name: text(c.name),
  address: addressOf(c),
  gst: text(c.gst),
  warehouses: ((c.warehouses ?? []) as WarehouseRow[]).map((w) => ({
    name: w.name,
    address: addressOf(w) || addressOf(c),
    gst: text(w.gst) || text(c.gst),
  })),
});

const toProduct = (i: MasterRecord): ProductOption => ({
  id: i.id,
  name: text(i.name),
  uom: text(i.uom),
  unitsPerBox: Number(i.unitsPerCase) > 0 ? Number(i.unitsPerCase) : 1,
});

export async function customerOptions(branchCode: string) {
  return (await listMaster("customers", branchCode)).filter((c) => c.active !== false).map(toCustomer);
}

export async function finishedProducts(branchCode: string) {
  return (await listMaster("items", branchCode))
    .filter((i) => i.active !== false && isFinishedGoods(i.type))
    .map(toProduct);
}

export async function semiFinishedProducts(branchCode: string) {
  return (await listMaster("items", branchCode))
    .filter((i) => i.active !== false && /semi/i.test(text(i.type)))
    .map(toProduct);
}

export async function submittedIndents(branchCode: string) {
  const docs = await (await db()).customerIndents
    .find({ branchCode, status: "Submitted" })
    .sort({ createdAt: -1 })
    .toArray();
  return docs.map((d) => ({ no: d.no, customerId: d.customer, skus: [...new Set(d.rows.map((r) => r.sku))] }));
}

interface Numbered {
  no: string;
  branchCode: string;
  year: string;
  seq: number;
}

/**
 * Saves a new document under the next number of its branch and numbering year, e.g.
 * HO-DC-26-00001. Two people saving at once: the unique index makes one take the next number.
 */
export async function insertNumbered<T extends Numbered>(
  actor: ActorContext,
  collection: Collection<T>,
  code: string,
  fields: object,
): Promise<{ no: string; seq: number }> {
  const [{ branchCode, numberingYear: year }, col] = await Promise.all([getMasterContext(actor), db()]);
  const setting = await col.master("number-settings").findOne({ branch: branchCode, document: code });
  const start = Number(setting?.startSerial ?? 1) || 1;
  for (let attempt = 0; ; attempt += 1) {
    const [last] = await collection
      .find({ branchCode, year } as Filter<T>)
      .sort({ seq: -1 })
      .limit(1)
      .toArray();
    const seq = Math.max(start, (last?.seq ?? 0) + 1);
    const no = `${branchCode}-${code}-${year}-${String(seq).padStart(5, "0")}`;
    try {
      await collection.insertOne({ ...fields, no, branchCode, year, seq } as never);
      return { no, seq };
    } catch (error) {
      const e = error as { code?: number; keyPattern?: Record<string, unknown> };
      // Only a clash on the number is retried; any other unique index is a real conflict.
      if (e.code === 11000 && e.keyPattern?.seq && attempt < 4) continue;
      throw error;
    }
  }
}
