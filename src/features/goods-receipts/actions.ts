"use server";

import { z } from "zod";

import { protectedAction } from "@/server/action";
import { saveGoodsReceipt } from "@/server/services/goods-receipts";

const short = z.string().trim().max(150);
const date = z.string().trim().max(10);
const amount = z.number().finite().min(0).max(1e9);
const optionalAmount = z.number().finite().min(0).max(1e9).nullable();

const lineSchema = z.object({
  poLine: z.number().int().min(0).max(1000),
  received: z.number().finite().max(1e9),
  batch: short,
  mfg: date,
  expiry: date,
  duty: optionalAmount,
  cess: optionalAmount,
  gst: optionalAmount,
});

const saveSchema = z.object({
  publicId: z.string().trim().max(40).nullable(),
  version: z.string().max(40).nullable(),
  poPublicId: z.string().trim().min(1).max(40),
  date,
  documentNo: short,
  documentDate: date,
  gateNo: short,
  gateDate: date,
  boxCount: z.string().trim().max(9),
  coaEnclosed: z.string().max(40),
  certificate: z.string().max(60),
  transporter: z.string().trim().max(120),
  freight: z.string().max(10),
  freightBilled: z.string().max(60),
  freightAmount: amount,
  delivery: z.string().max(10),
  collection: amount,
  handling: amount,
  lrNo: short,
  lrDate: date,
  lrDetails: z.string().trim().max(400),
  purchaseType: z.string().max(10),
  lines: z.array(lineSchema).max(200),
});

// Permissions are checked inside the service (they differ for a new and a saved receipt).
const saveImpl = protectedAction(saveSchema, "Saved successfully.", null, (input, actor) =>
  saveGoodsReceipt(actor, input),
);

/** Records a goods receipt against an issued purchase order, or changes a saved one. */
export async function saveGoodsReceiptAction(input: z.input<typeof saveSchema>) {
  return saveImpl(input);
}
