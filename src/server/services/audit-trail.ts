import { PERMISSIONS } from "@/constants/permissions";
import type { AuditTrailRow } from "@/features/audit-trail/definitions";
import { assertPermission } from "@/lib/authorization";
import type { ActorContext } from "@/types/session";

import { getSelectedBranch } from "../branch-context";
import { db } from "../db";

/** Most recent entries shown on the Audit Trail screen. */
const LIMIT = 1000;

/** Business activity of the selected branch (receipts, orders, indents…), newest first. Sign-in events are left out. */
export async function listAuditTrail(actor: ActorContext): Promise<AuditTrailRow[]> {
  assertPermission(actor, PERMISSIONS.AUDIT_LOGS.VIEW);
  const branch = await getSelectedBranch(actor);
  const rows = await (await db()).auditLogs
    .find({
      branchCode: branch.code,
      action: { $nin: ["LOGIN", "LOGOUT", "LOGIN_FAILED"] },
    })
    .sort({ createdAt: -1 })
    .limit(LIMIT)
    .toArray();
  return rows.map((r) => ({
    id: String(r._id),
    at: r.createdAt.toISOString(),
    action: r.action,
    module: r.entityType,
    reference: r.entityPublicId ?? "",
    summary: r.summary ?? "",
    by: r.actorName ?? "System",
  }));
}
