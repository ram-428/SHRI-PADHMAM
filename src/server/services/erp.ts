import { getScreen } from "@/features/erp";
import { ConflictError, NotFoundError } from "@/lib/errors";
import type { ActorContext } from "@/types/session";

import { db } from "../db";
import type { ErpCell } from "../models";

export type ErpRow = Record<string, ErpCell>;
export interface ErpTableState {
  rows: ErpRow[];
  history: Record<string, string[]>;
  version: number;
}
/** Saved ERP tables keyed "<screen slug>:<table index>". A table nobody has saved yet is empty. */
export type ErpSnapshot = Record<string, ErpTableState>;

export async function loadErpSnapshot(): Promise<ErpSnapshot> {
  const tables = await (await db()).erpTables.find().toArray();
  const snapshot: ErpSnapshot = {};
  for (const t of tables) snapshot[t.key] = { rows: t.rows, history: t.history, version: t.version };
  return snapshot;
}

const CONFLICT = "Someone else saved this table a moment ago. The latest data has been loaded — please redo your change.";

/**
 * Saves one ERP table. `baseVersion` is the version the browser last loaded; if
 * someone else saved in between, the save is rejected instead of overwriting
 * their work, and the browser reloads the latest data.
 */
export async function saveErpTable(actor: ActorContext, key: string, rows: ErpRow[], baseVersion: number, historyEntry: { id: string; entry: string } | null): Promise<ErpTableState> {
  const [slug, index] = key.split(":");
  if (!slug || !getScreen(slug)?.tables[Number(index)]) throw new NotFoundError();

  const col = await db();
  const current = await col.erpTables.findOne({ key });
  if ((current?.version ?? 0) !== baseVersion) throw new ConflictError(CONFLICT);
  const history = { ...(current?.history ?? {}) };
  if (historyEntry) history[historyEntry.id] = [...(history[historyEntry.id] ?? []), `${historyEntry.entry} · ${actor.user.firstName} ${actor.user.lastName}`];
  const version = baseVersion + 1;
  const result = await col.erpTables.updateOne(
    { key, version: current?.version ?? { $exists: false } },
    { $set: { rows, history, version, updatedAt: new Date(), updatedBy: actor.user.publicId } },
    { upsert: !current },
  );
  if (current && result.modifiedCount === 0) throw new ConflictError(CONFLICT);
  return { rows, history, version };
}
