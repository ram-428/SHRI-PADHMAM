import { redirect } from "next/navigation";

import type { PermissionKey } from "@/constants/permissions";
import { ROUTES } from "@/constants/routes";
import { hasAllPermissions } from "@/lib/authorization";
import type { ActorContext } from "@/types/session";

import { getActor } from "./session";

/** Clears a dead session cookie and sends the browser to sign-in (see the route handler). */
export const SESSION_EXPIRED_PATH = "/api/auth/session-expired";

/** For server pages: the signed-in actor, or a redirect to sign-in. */
export async function requirePageActor(): Promise<ActorContext> {
  const actor = await getActor();
  if (!actor) redirect(SESSION_EXPIRED_PATH);
  return actor;
}

/** For server pages that need a permission: users without it go back to the dashboard. */
export async function requirePagePermission(...permissions: PermissionKey[]): Promise<ActorContext> {
  const actor = await requirePageActor();
  if (!hasAllPermissions(actor, permissions)) redirect(ROUTES.DASHBOARD);
  return actor;
}
