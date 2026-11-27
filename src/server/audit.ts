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
  try {
    await (await db()).auditLogs.insertOne({
      action,
      actorPublicId: actor?.user.publicId ?? who?.publicId ?? null,
      actorName: actor ? `${actor.user.firstName} ${actor.user.lastName}` : (who?.name ?? null),
      actorEmail: actor?.user.email ?? who?.email ?? null,
      entityType,
      entityPublicId,
      summary,
      ipAddress: actor?.ipAddress ?? null,
      createdAt: new Date(),
    });
  } catch (error) {
    console.error("[audit] failed to write audit log", error);
  }
}
