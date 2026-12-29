import { PERMISSIONS } from "@/constants/permissions";
import { DATE_PATTERN } from "@/features/customer-indent/definitions";
import { roundQty } from "@/features/goods-receipts/definitions";
import { decimalPlaces } from "@/features/masters/definitions";
import {
  issueValue,
  stockLotId,
  type StockLot,
  type StockRegisterData,
  type StockRights,
  type StockStatementRow,
  type StockTransaction,
} from "@/features/stock-register/definitions";
import { assertPermission, hasPermission } from "@/lib/authorization";
import { ValidationError } from "@/lib/errors";
import type { ActorContext } from "@/types/session";
import { DEFAULT_TIME_ZONE } from "@/utils/format";

import { audit } from "../audit";
import { getSelectedBranch } from "../branch-context";
import { newPublicId } from "../crypto";
import { db } from "../db";
import { decimalsOf } from "./goods-receipts";
import { getMasterContext } from "./masters";

const text = (v: unknown) => String(v ?? "").trim();
const fail = (message: string): never => {
  throw new ValidationError(message, { fieldErrors: [{ field: "root", message }] });
};
const todayIso = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: DEFAULT_TIME_ZONE }).format(new Date());
const validDate = (v: string) => DATE_PATTERN.test(v) && !Number.isNaN(Date.parse(v));
const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

export function stockRights(actor: ActorContext): StockRights {
  return {
    issue: hasPermission(actor, PERMISSIONS.STOCK_REGISTER.CREATE),
    export: hasPermission(actor, PERMISSIONS.STOCK_REGISTER.EXPORT),
  };
}

/** Accepted lots of the branch with what has been issued out of each. */
export async function loadLots(branchCode: string) {
  const col = await db();
  const [inspections, issues, decimals] = await Promise.all([
    col.grnQc.find({ branchCode, "lines.accepted": { $gt: 0 } }).toArray(),
    col.stockIssues.find({ branchCode }).sort({ createdAt: 1 }).toArray(),
    decimalsOf(branchCode),
  ]);
  const issued = new Map<string, { qty: number; value: number }>();
  for (const i of issues) {
    const id = stockLotId(i.grnPublicId, i.poLine);
    const so = issued.get(id) ?? { qty: 0, value: 0 };
    issued.set(id, { qty: roundQty(so.qty + i.qty), value: round2(so.value + i.value) });
  }
  const lots: StockLot[] = [];
  for (const q of inspections)
    for (const l of q.lines) {
      if (!(l.accepted > 0)) continue;
      const id = stockLotId(q.grnPublicId, l.poLine);
      const out = issued.get(id) ?? { qty: 0, value: 0 };
      lots.push({
        id,
        grnNo: q.grnNo,
        item: l.item,
        name: l.name,
        uom: l.uom,
        batch: l.batch,
        date: q.completedOn,
        accepted: l.accepted,
        value: l.value,
        available: roundQty(l.accepted - out.qty),
        availableValue: round2(l.value - out.value),
        decimals: decimals(l.uom),
      });
    }
  return { lots, issues, inspections };
}

/** The statement (stock on hand by item) and the stock-in / stock-out ledger of the branch. */
export async function getStockRegister(actor: ActorContext): Promise<StockRegisterData> {
  assertPermission(actor, PERMISSIONS.STOCK_REGISTER.VIEW);
  const branch = await getSelectedBranch(actor);
  const { lots, issues, inspections } = await loadLots(branch.code);

  const byItem = new Map<string, StockStatementRow>();
  for (const l of lots) {
    if (l.available <= 0) continue;
    const row = byItem.get(l.item) ?? { item: l.item, name: l.name, uom: l.uom, grnNos: [], qty: 0, value: 0 };
    row.qty = roundQty(row.qty + l.available);
    row.value = round2(row.value + l.availableValue);
    if (!row.grnNos.includes(l.grnNo)) row.grnNos.push(l.grnNo);
    byItem.set(l.item, row);
  }

  const transactions: StockTransaction[] = [];
  for (const q of inspections)
    for (const l of q.lines)
      if (l.accepted > 0)
        transactions.push({
          id: `in:${q.grnPublicId}:${l.poLine}`,
          date: q.completedOn,
          type: "GRN QC",
          item: l.item,
          name: l.name,
          uom: l.uom,
          batch: l.batch,
          grnNo: q.grnNo,
          ref: q.grnNo,
          qtyIn: l.accepted,
          qtyOut: 0,
          value: l.value,
        });
  for (const i of issues)
    transactions.push({
      id: `out:${i.publicId}`,
      date: i.date,
      type: i.source ?? "Material Issue",
      item: i.item,
      name: i.name,
      uom: i.uom,
      batch: i.batch,
      grnNo: i.grnNo,
      ref: i.ref,
      // Material coming back from a contractor is held as a negative issue of the same lot.
      qtyIn: Math.max(0, -i.qty),
      qtyOut: Math.max(0, i.qty),
      value: Math.abs(i.value),
    });
  transactions.sort((a, b) => b.date.localeCompare(a.date) || (a.type === b.type ? b.id.localeCompare(a.id) : a.type === "GRN QC" ? 1 : -1));

  return {
    statement: [...byItem.values()].sort((a, b) => a.name.localeCompare(b.name)),
    transactions,
    lots: lots.filter((l) => l.available > 0).sort((a, b) => a.date.localeCompare(b.date) || a.grnNo.localeCompare(b.grnNo)),
    grnNos: [...new Set(lots.map((l) => l.grnNo))].sort(),
  };
}

export interface MaterialIssueInput {
  lotId: string;
  date: string;
  qty: number;
  ref: string;
}

/** Issues material out of one accepted lot. Never more than the lot still holds. */
export async function recordMaterialIssue(
  actor: ActorContext,
  input: MaterialIssueInput,
): Promise<{ no: string }> {
  assertPermission(actor, PERMISSIONS.STOCK_REGISTER.CREATE);
  const branch = await getSelectedBranch(actor);
  const col = await db();
  const { lots } = await loadLots(branch.code);
  const lot = lots.find((l) => l.id === input.lotId);
  if (!lot) return fail("Select an available QC-accepted batch.");

  const ref = text(input.ref);
  if (!validDate(input.date) || input.date < lot.date || input.date > todayIso())
    fail("The issue date must be between the date the lot was released and today.");
  if (!Number.isFinite(input.qty) || input.qty <= 0)
    fail("Enter the quantity to issue.");
  if (input.qty > lot.available)
    fail(`Only ${lot.available} ${lot.uom} is available in this batch.`);
  if (decimalPlaces(input.qty) > lot.decimals)
    fail(lot.decimals === 0 ? `${lot.uom} takes whole numbers only.` : `${lot.uom} allows up to ${lot.decimals} decimal places.`);
  if (!ref) fail("Enter the production or issue reference.");
  if (ref.length > 120) fail("The reference is too long.");

  const [grnPublicId, poLine] = [lot.id.split(":")[0]!, Number(lot.id.split(":")[1])];
  const value = issueValue(
    { accepted: lot.accepted, value: lot.value },
    lot.available,
    lot.availableValue,
    input.qty,
  );
  const { numberingYear: year } = await getMasterContext(actor);
  const now = new Date();
  const publicId = newPublicId("iss");

  for (let attempt = 0; ; attempt += 1) {
    const last = await col.stockIssues.find({ branchCode: branch.code, year }).sort({ seq: -1 }).limit(1).toArray();
    const seq = (last[0]?.seq ?? 0) + 1;
    const no = `${branch.code}-ISS-${year}-${String(seq).padStart(5, "0")}`;
    try {
      await col.stockIssues.insertOne({
        publicId,
        no,
        branchCode: branch.code,
        year,
        seq,
        grnPublicId,
        grnNo: lot.grnNo,
        poLine,
        item: lot.item,
        name: lot.name,
        uom: lot.uom,
        batch: lot.batch,
        date: input.date,
        qty: input.qty,
        value,
        ref,
        createdBy: actor.user.publicId,
        createdByName: `${actor.user.firstName} ${actor.user.lastName}`.trim(),
        createdAt: now,
      });
      break;
    } catch (error) {
      if ((error as { code?: number }).code === 11000 && attempt < 4) continue;
      throw error;
    }
  }

  // Two people issuing from the same lot at once: the later one is taken back out.
  const after = (await loadLots(branch.code)).lots.find((l) => l.id === lot.id);
  if (!after || after.available < 0) {
    await col.stockIssues.deleteOne({ publicId });
    return fail("The stock changed while you were saving. Check the available quantity and try again.");
  }

  await audit(actor, "CREATE", "Stock Issue", publicId, `Issued ${input.qty} ${lot.uom} of ${lot.name} (${lot.grnNo})`);
  const saved = await col.stockIssues.findOne({ publicId });
  return { no: saved?.no ?? "" };
}

/**
 * Stock movements made by the delivery challans, lot by lot: a positive quantity goes out of the
 * lot, a negative one comes back into it. All are checked first; none is kept if a lot runs short.
 */
export async function postStockMoves(
  actor: ActorContext,
  source: StockTransaction["type"],
  ref: string,
  date: string,
  moves: readonly { lotId: string; qty: number }[],
): Promise<void> {
  if (!moves.length) return;
  const branch = await getSelectedBranch(actor);
  const col = await db();
  const { lots } = await loadLots(branch.code);
  const { numberingYear: year } = await getMasterContext(actor);
  const made: string[] = [];
  try {
    for (const move of moves) {
      const lot = lots.find((l) => l.id === move.lotId);
      if (!lot) return fail("A stock batch of this challan no longer exists.");
      if (move.qty > 0 && date < lot.date)
        fail(`${lot.name} was released to stock after the challan date.`);
      if (move.qty > lot.available) fail(`Only ${lot.available} ${lot.uom} of ${lot.name} is in stock.`);
      const [grnPublicId, poLine] = [lot.id.split(":")[0]!, Number(lot.id.split(":")[1])];
      const value =
        move.qty > 0
          ? issueValue(lot, lot.available, lot.availableValue, move.qty)
          : -round2((lot.value * -move.qty) / lot.accepted);
      const publicId = newPublicId("iss");
      for (let attempt = 0; ; attempt += 1) {
        const [last] = await col.stockIssues.find({ branchCode: branch.code, year }).sort({ seq: -1 }).limit(1).toArray();
        const seq = (last?.seq ?? 0) + 1;
        try {
          await col.stockIssues.insertOne({
            publicId,
            no: `${branch.code}-ISS-${year}-${String(seq).padStart(5, "0")}`,
            branchCode: branch.code,
            year,
            seq,
            source,
            grnPublicId,
            grnNo: lot.grnNo,
            poLine,
            item: lot.item,
            name: lot.name,
            uom: lot.uom,
            batch: lot.batch,
            date,
            qty: move.qty,
            value,
            ref,
            createdBy: actor.user.publicId,
            createdByName: `${actor.user.firstName} ${actor.user.lastName}`.trim(),
            createdAt: new Date(),
          });
          break;
        } catch (error) {
          if ((error as { code?: number }).code === 11000 && attempt < 4) continue;
          throw error;
        }
      }
      made.push(publicId);
    }
    // Someone else may have taken from the same lot meanwhile.
    const after = (await loadLots(branch.code)).lots;
    if (moves.some((m) => (after.find((l) => l.id === m.lotId)?.available ?? -1) < 0))
      fail("The stock changed while you were saving. Check the available quantity and try again.");
  } catch (error) {
    await col.stockIssues.deleteMany({ publicId: { $in: made } });
    throw error;
  }
}
