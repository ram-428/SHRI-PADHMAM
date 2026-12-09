import { cookies } from "next/headers";
import { cache } from "react";

import { PERMISSIONS } from "@/constants/permissions";
import { hasPermission } from "@/lib/authorization";
import type { ActorContext } from "@/types/session";

import { db } from "./db";

/** Cookie holding the branch chosen in the header dropdown (branch public id). */
export const BRANCH_COOKIE = "erp.branch";

export interface SelectedBranch {
  readonly publicId: string;
  readonly code: string;
  readonly name: string;
}

/** Super Admins and users allowed to view branches can switch; everyone else works in their own branch. */
export function canSwitchBranch(actor: ActorContext): boolean {
  return actor.user.role.isSuperAdmin || hasPermission(actor, PERMISSIONS.BRANCHES.VIEW);
}

/** Branches the actor may pick in the header: all active ones, or only their own. */
export const selectableBranches = cache(async (actor: ActorContext) => {
  const col = await db();
  const branches = await col.branches
    .find(canSwitchBranch(actor) ? { status: "ACTIVE" } : { publicId: actor.user.branch.publicId })
    .sort({ name: 1 })
    .toArray();
  return branches.map((b) => ({
    publicId: b.publicId,
    code: b.code,
    name: b.name,
    city: b.city,
    active: b.status === "ACTIVE",
  }));
});

/**
 * The branch every screen shows data for: the one chosen in the header (if the
 * actor may use it and it is still active), otherwise the actor's own branch.
 */
export const getSelectedBranch = cache(async (actor: ActorContext): Promise<SelectedBranch> => {
  const own: SelectedBranch = {
    publicId: actor.user.branch.publicId,
    code: actor.user.branch.code,
    name: actor.user.branch.name,
  };
  if (!canSwitchBranch(actor)) return own;
  const chosen = (await cookies()).get(BRANCH_COOKIE)?.value;
  if (!chosen || chosen === own.publicId) return own;
  const branch = await (await db()).branches.findOne({ publicId: chosen, status: "ACTIVE" });
  return branch ? { publicId: branch.publicId, code: branch.code, name: branch.name } : own;
});
