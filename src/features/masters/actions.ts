"use server";

import { z } from "zod";

import { protectedAction } from "@/server/action";
import { deleteMaster, saveMaster, saveNumbering } from "@/server/services/masters";

import { MASTER_SLUGS } from "./definitions";

const rows = z.array(z.record(z.string().max(64), z.unknown())).max(500);
const saveSchema = z.object({
  slug: z.enum(MASTER_SLUGS),
  id: z.string().max(32).nullable(),
  active: z.boolean(),
  values: z.record(z.string().max(64), z.union([z.string().max(4000), z.number(), z.null()])),
  lines: rows.optional(),
  specifications: rows.optional(),
  maintenanceSchedules: rows.optional(),
  components: rows.optional(),
  sectionDependencies: rows.optional(),
  warehouses: rows.optional(),
});
const deleteSchema = z.object({ slug: z.enum(MASTER_SLUGS), id: z.string().trim().min(1).max(32) });
const numberingSchema = z.object({ document: z.string().max(8), startSerial: z.string().trim().max(9) });

// Permissions are checked per master inside the service (company and branch use their own).
const saveImpl = protectedAction(saveSchema, "Saved successfully.", null, (input, actor) => saveMaster(actor, input));
const deleteImpl = protectedAction(deleteSchema, "Deleted successfully.", null, (input, actor) => deleteMaster(actor, input.slug, input.id));
const numberingImpl = protectedAction(numberingSchema, "Starting Sequence saved successfully.", null, (input, actor) => saveNumbering(actor, input.document, input.startSerial));

export async function saveMasterAction(input: z.input<typeof saveSchema>) {
  return saveImpl(input);
}

export async function saveNumberingAction(input: z.input<typeof numberingSchema>) {
  return numberingImpl(input);
}

/** Permanently deletes a master record (refused while other masters still use it). */
export async function deleteMasterAction(input: z.input<typeof deleteSchema>) {
  return deleteImpl(input);
}
