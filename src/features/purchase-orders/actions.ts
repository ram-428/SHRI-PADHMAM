"use server";

import { z } from "zod";

import { protectedAction } from "@/server/action";
import { movePurchaseOrder, savePurchaseOrder } from "@/server/services/purchase-orders";

import { SHIP_CATEGORIES } from "./definitions";

const code = z.string().trim().max(120);
const lineSchema = z.object({
  item: code,
  qty: z.number().finite(),
  rate: z.number().finite(),
  delivery: z.string().trim().max(10),
});
const saveSchema = z.object({
  publicId: z.string().trim().max(40).nullable(),
  version: z.string().max(40).nullable(),
  date: z.string().trim().max(10),
  requisition: z.string().trim().max(60),
  supplier: code,
  billTo: code,
  shipCategory: z.enum(SHIP_CATEGORIES),
  shipTo: z.string().max(200),
  lines: z.array(lineSchema).max(200),
  terms: z.array(z.object({ title: z.string().max(60), text: z.string().max(1000) })).max(30),
  specification: z.string().max(2000),
  despatchMode: z.string().max(100),
  deliveryNote: z.string().max(100),
  submit: z.boolean(),
});
const moveSchema = z.object({
  publicId: z.string().trim().min(1).max(40),
  version: z.string().max(40),
  action: z.enum(["submit", "approve", "reject", "issue", "cancel"]),
  reason: z.string().max(500),
});

// Permissions are checked inside the service (they differ per step).
const saveImpl = protectedAction(saveSchema, "Saved successfully.", null, (input, actor) =>
  savePurchaseOrder(actor, input),
);
const moveImpl = protectedAction(moveSchema, "Updated successfully.", null, (input, actor) =>
  movePurchaseOrder(actor, input),
);

/** Saves a purchase order as a draft, or saves it and sends it for approval. */
export async function savePurchaseOrderAction(input: z.input<typeof saveSchema>) {
  return saveImpl(input);
}

/** Moves a purchase order to its next status. */
export async function movePurchaseOrderAction(input: z.input<typeof moveSchema>) {
  return moveImpl(input);
}
