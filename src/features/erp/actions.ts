"use server";

import { z } from "zod";

import { protectedAction } from "@/server/action";
import { loadErpSnapshot, saveErpTable } from "@/server/services/erp";

const cell = z.union([z.string().max(2000), z.number()]);
const saveSchema = z.object({
  key: z.string().regex(/^[a-z0-9-]+:\d{1,2}$/),
  rows: z.array(z.record(z.string().max(64), cell)).max(5000),
  baseVersion: z.number().int().min(0),
  historyEntry: z.object({ id: z.string().max(120), entry: z.string().max(2000) }).nullable(),
});
const emptySchema = z.object({}).default({});

const saveImpl = protectedAction(saveSchema, "Saved.", null, (input, actor) => saveErpTable(actor, input.key, input.rows, input.baseVersion, input.historyEntry));
const loadImpl = protectedAction(emptySchema, "OK", null, (_input, actor) => loadErpSnapshot(actor));

/** Saves one ERP screen table (any signed-in user; the Branches table also checks branch permissions). */
export async function saveErpTableAction(input: z.input<typeof saveSchema>) {
  return saveImpl(input);
}

/** Latest saved ERP tables, used to recover after a conflicting save. */
export async function loadErpSnapshotAction(input: z.input<typeof emptySchema>) {
  return loadImpl(input);
}
