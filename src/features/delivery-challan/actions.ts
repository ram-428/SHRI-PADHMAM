"use server";

import { z } from "zod";

import { protectedAction } from "@/server/action";
import {
  closeContractorDc,
  postInwardQc,
  saveContractorDc,
  saveInward,
} from "@/server/services/delivery/contractor";
import { saveCustomerPo } from "@/server/services/delivery/customer-po";
import { savePurchaseReturn } from "@/server/services/delivery/purchase-returns";
import {
  convertToSalesDc,
  packingIdOfDc,
  recordDelivery,
  saveHistoricalDc,
  saveInvoice,
  savePackingList,
} from "@/server/services/delivery/sales";

// Permissions are checked inside the services (they differ per step).

const id = z.string().trim().max(40);
const code = z.string().trim().max(120);
const short = z.string().max(200);
const long = z.string().max(2000);
const date = z.string().trim().max(10);
const num = z.number().finite();
const existing = { publicId: id.nullable(), version: z.string().max(40).nullable() };

const cpoSchema = z.object({
  customerId: code,
  address: long,
  reference: short,
  effectiveFrom: date,
  revisionOf: short,
  items: z.array(z.object({ item: code, rate: num })).max(500),
});
const packingSchema = z.object({
  ...existing,
  date,
  customerId: code,
  warehouse: short,
  indentNo: short,
  gst: short,
  invoiceNo: short,
  invoiceDate: date,
  transporterId: id,
  transporter: short,
  truck: short,
  driver: short,
  mobile: short,
  rows: z
    .array(z.object({ item: code, batch: short, boxes: num, unitsPerBox: num }))
    .max(500),
});
const invoiceSchema = z.object({
  publicId: id,
  from: z.enum(["packing-lists", "sales"]),
  invoiceNo: short,
  invoiceDate: date,
});
const historicalSchema = z.object({
  date,
  customerId: code,
  warehouse: short,
  indentNo: short,
  invoiceNo: short,
  invoiceDate: date,
  transporter: short,
  truck: short,
  purpose: short,
  lines: z.array(z.object({ item: code, qty: num, rate: num })).max(200),
});
const deliverySchema = z.object({ publicId: id, version: z.string().max(40), date, receiver: short });
const returnSchema = z.object({
  ...existing,
  date,
  grnPublicId: id,
  transporter: short,
  truck: short,
  purpose: short,
  remarks: long,
  lines: z.array(z.object({ poLine: z.number().int(), qty: num })).max(200),
  release: z.boolean(),
});
const contractorSchema = z.object({
  ...existing,
  date,
  dueDate: date,
  contractorId: code,
  indentNo: short,
  productItem: code,
  workOrder: short,
  purpose: short,
  operation: short,
  wastage: num,
  transporterId: id,
  transporter: short,
  truck: short,
  remarks: long,
  instructions: long,
  lines: z.array(z.object({ item: code, qty: num })).max(100),
  outputItem: code,
  expected: num,
  dispatch: z.boolean(),
});
const closeSchema = z.object({ publicId: id, version: z.string().max(40), note: long });
const inwardSchema = z.object({
  ...existing,
  date,
  dcPublicId: id,
  contractorDocNo: short,
  contractorDocDate: date,
  receivedQty: num,
  remarks: long,
  lines: z
    .array(z.object({ lotId: short, consumed: num, returned: num, rejected: num, scrap: num }))
    .max(100),
  submit: z.boolean(),
});
const qcSchema = z.object({
  publicId: id,
  version: z.string().max(40),
  accepted: num,
  scrap: num,
  note: long,
});

const cpo = protectedAction(cpoSchema, "Customer PO saved.", null, (i, a) => saveCustomerPo(a, i));
const packing = protectedAction(packingSchema, "Packing List saved.", null, (i, a) => savePackingList(a, i));
const invoice = protectedAction(invoiceSchema, "Invoice details updated.", null, async (i, a) =>
  saveInvoice(a, {
    ...i,
    publicId: i.from === "sales" ? await packingIdOfDc(a, i.publicId) : i.publicId,
  }),
);
const convert = protectedAction(z.object({ packingId: id }), "Sales DC created.", null, (i, a) =>
  convertToSalesDc(a, i.packingId),
);
const historical = protectedAction(historicalSchema, "Historical despatch saved.", null, (i, a) =>
  saveHistoricalDc(a, i),
);
const deliver = protectedAction(deliverySchema, "Delivery recorded.", null, (i, a) => recordDelivery(a, i));
const purchaseReturn = protectedAction(returnSchema, "Purchase return saved.", null, (i, a) =>
  savePurchaseReturn(a, i),
);
const contractor = protectedAction(contractorSchema, "Challan saved.", null, (i, a) => saveContractorDc(a, i));
const close = protectedAction(closeSchema, "Challan closed.", null, (i, a) => closeContractorDc(a, i));
const inward = protectedAction(inwardSchema, "Inward saved.", null, (i, a) => saveInward(a, i));
const qc = protectedAction(qcSchema, "Quality check recorded.", null, (i, a) => postInwardQc(a, i));

export async function saveCustomerPoAction(input: z.input<typeof cpoSchema>) {
  return cpo(input);
}
export async function savePackingListAction(input: z.input<typeof packingSchema>) {
  return packing(input);
}
export async function saveInvoiceAction(input: z.input<typeof invoiceSchema>) {
  return invoice(input);
}
export async function convertPackingListAction(input: { packingId: string }) {
  return convert(input);
}
export async function saveHistoricalDcAction(input: z.input<typeof historicalSchema>) {
  return historical(input);
}
export async function recordDeliveryAction(input: z.input<typeof deliverySchema>) {
  return deliver(input);
}
export async function savePurchaseReturnAction(input: z.input<typeof returnSchema>) {
  return purchaseReturn(input);
}
export async function saveContractorDcAction(input: z.input<typeof contractorSchema>) {
  return contractor(input);
}
export async function closeContractorDcAction(input: z.input<typeof closeSchema>) {
  return close(input);
}
export async function saveInwardAction(input: z.input<typeof inwardSchema>) {
  return inward(input);
}
export async function postInwardQcAction(input: z.input<typeof qcSchema>) {
  return qc(input);
}
