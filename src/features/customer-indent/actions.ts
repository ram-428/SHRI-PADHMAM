"use server";

import { z } from "zod";

import { protectedAction } from "@/server/action";
import { deleteIndent, saveIndent } from "@/server/services/customer-indents";

const qty = z.number().finite();
const rowSchema = z.object({
  sku: z.string().trim().min(1).max(32),
  past: qty,
  firm: qty,
  f1: qty,
  f2: qty,
  w: z.array(qty).max(8),
});
const saveSchema = z.object({
  publicId: z.string().trim().max(40).nullable(),
  date: z.string().trim().max(10),
  customer: z.string().trim().max(32),
  month: z.string().trim().max(7),
  remarks: z.string().max(1000),
  rows: z.array(rowSchema).max(500),
  status: z.enum(["Draft", "Submitted"]),
});
const idSchema = z.object({ publicId: z.string().trim().min(1).max(40) });

// Permissions are checked inside the service (create / edit / delete differ).
const saveImpl = protectedAction(saveSchema, "Saved successfully.", null, (input, actor) =>
  saveIndent(actor, input),
);
const deleteImpl = protectedAction(idSchema, "Deleted successfully.", null, (input, actor) =>
  deleteIndent(actor, input.publicId),
);

/** Saves a customer indent as a draft, or submits it (locks it). */
export async function saveIndentAction(input: z.input<typeof saveSchema>) {
  return saveImpl(input);
}

/** Deletes a draft indent. Submitted indents are kept. */
export async function deleteIndentAction(input: z.input<typeof idSchema>) {
  return deleteImpl(input);
}
