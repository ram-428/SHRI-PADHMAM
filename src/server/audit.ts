import { after } from "next/server";

import type { AuditAction } from "@/constants/status";
import type { ActorContext } from "@/types/session";

import { getSelectedBranch } from "./branch-context";
import { db } from "./db";

/** Appends to the audit log. Failures are logged, never thrown, so auditing cannot block a save. */
export async function audit(
  actor: ActorContext | null,
  action: AuditAction,
  entityType: string,
  entityPublicId: string | null,
  summary: string | null,
  who?: { name: string | null; email: string | null; publicId: string | null },
): Promise<void> {
  // The branch the action was done in (the one chosen in the header), so each branch's activity list
  // shows only its own. Read the header choice now: the log itself is written after the response.
  // Outside a request there is no header choice, so the user's own branch is used.
  let branchCode: string | undefined = actor?.user.branch.code;
  if (actor) {
    try {
      branchCode = (await getSelectedBranch(actor)).code;
    } catch {
      /* no request context */
    }
  }
  const entry = {
    action,
    actorPublicId: actor?.user.publicId ?? who?.publicId ?? null,
    actorName: actor ? `${actor.user.firstName} ${actor.user.lastName}` : (who?.name ?? null),
    actorEmail: actor?.user.email ?? who?.email ?? null,
    entityType,
    entityPublicId,
    summary,
    ipAddress: actor?.ipAddress ?? null,
    ...(branchCode ? { branchCode } : {}),
    createdAt: new Date(),
  };
  const write = async () => {
    try {
      await (await db()).auditLogs.insertOne(entry);
    } catch (error) {
      console.error("[audit] failed to write audit log", error);
    }
  };
  // Inside a request the log is written after the response is sent, so the user does not wait for it.
  // Outside a request (scripts, tests) there is nothing to defer to, so it is written right away.
  try {
    after(write);
  } catch {
    await write();
  }
}
