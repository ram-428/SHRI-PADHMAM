"use server";

import { z } from "zod";

import { protectedAction } from "@/server/action";
import { saveGrnQc } from "@/server/services/grn-qc";

const short = (max: number) => z.string().trim().max(max);

const testSchema = z.object({
  name: short(120),
  specification: short(300),
  method: short(150),
  observation: short(500),
  source: z.string().max(40),
  result: z.enum(["", "Pass", "Fail"]),
});

const lineSchema = z.object({
  poLine: z.number().int().min(0).max(1000),
  testingDate: short(10),
  samplesChecked: short(80),
  tests: z.array(testSchema).max(50),
  remarks: short(500),
  testedBy: short(120),
  approvedBy: short(120),
  accepted: z.number().finite().min(0).max(1e9),
  reason: z.string().max(40),
});

const saveSchema = z.object({
  grnPublicId: z.string().trim().min(1).max(40),
  action: z.enum(["Approve", "Reject"]),
  lines: z.array(lineSchema).min(1).max(200),
});

// The permission is checked inside the service.
const saveImpl = protectedAction(saveSchema, "Inspection saved.", null, (input, actor) =>
  saveGrnQc(actor, input),
);

/** Records the incoming inspection of a receipt: approves or rejects it. */
export async function saveGrnQcAction(input: z.input<typeof saveSchema>) {
  return saveImpl(input);
}
