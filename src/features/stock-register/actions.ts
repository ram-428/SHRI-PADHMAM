"use server";

import { z } from "zod";

import { protectedAction } from "@/server/action";
import { recordMaterialIssue } from "@/server/services/stock-register";

const issueSchema = z.object({
  lotId: z.string().trim().min(1).max(80),
  date: z.string().trim().max(10),
  qty: z.number().finite().min(0).max(1e9),
  ref: z.string().trim().max(120),
});

const issueImpl = protectedAction(issueSchema, "Stock out saved.", null, (input, actor) =>
  recordMaterialIssue(actor, input),
);

/** Issues material out of an accepted lot (stock out). */
export async function recordMaterialIssueAction(input: z.input<typeof issueSchema>) {
  return issueImpl(input);
}
