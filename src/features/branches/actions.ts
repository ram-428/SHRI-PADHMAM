"use server";

import { cookies } from "next/headers";
import { z } from "zod";

import { ForbiddenError, NotFoundError } from "@/lib/errors";
import { protectedAction } from "@/server/action";
import { BRANCH_COOKIE, canSwitchBranch } from "@/server/branch-context";
import { db } from "@/server/db";
import { publicIdSchema } from "@/validations/fields";

const schema = z.object({ publicId: publicIdSchema });

const selectImpl = protectedAction(schema, "Branch changed.", null, async (input, actor) => {
  if (input.publicId !== actor.user.branch.publicId && !canSwitchBranch(actor)) throw new ForbiddenError();
  const branch = await (await db()).branches.findOne({ publicId: input.publicId, status: "ACTIVE" });
  if (!branch) throw new NotFoundError();
  (await cookies()).set(BRANCH_COOKIE, branch.publicId, { httpOnly: true, sameSite: "lax", path: "/", secure: process.env.NODE_ENV === "production", maxAge: 60 * 60 * 24 * 365 });
  return { publicId: branch.publicId, name: branch.name };
});

/** Remembers the branch chosen in the header; every screen then shows that branch's data. */
export async function selectBranchAction(input: z.input<typeof schema>) {
  return selectImpl(input);
}
