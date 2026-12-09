import { after } from "next/server";

import type { AuditAction } from "@/constants/status";
import type { ActorContext } from "@/types/session";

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
  const entry = {
    action,
    actorPublicId: actor?.user.publicId ?? who?.publicId ?? null,
    actorName: actor ? `${actor.user.firstName} ${actor.user.lastName}` : (who?.name ?? null),
    actorEmail: actor?.user.email ?? who?.email ?? null,
    entityType,
    entityPublicId,
    summary,
    ipAddress: actor?.ipAddress ?? null,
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
