import { AUDIT_ACTION_LABELS } from "@/constants/status";
import type { DashboardActivityItem, DashboardCount, DashboardSlice } from "@/types/dashboard";
import type { NotificationFeed } from "@/types/notification";
import type { ActorContext } from "@/types/session";

import { db } from "../db";

export interface AdminSummary {
  readonly users: DashboardCount;
  readonly roles: DashboardCount;
  readonly branches: DashboardCount;
  readonly usersByBranch: readonly DashboardSlice[];
  readonly activity: readonly DashboardActivityItem[];
}

async function count(col: { countDocuments: (f: object) => Promise<number> }, filter: object = {}): Promise<DashboardCount> {
  const [total, active] = await Promise.all([col.countDocuments(filter), col.countDocuments({ ...filter, status: "ACTIVE" })]);
  return { total, active, inactive: total - active };
}

/**
 * Live administration figures and the latest audit-log activity for the dashboard.
 * User counts are for the selected branch; the per-branch breakdown covers all branches.
 */
export async function getAdminSummary(branchPublicId?: string): Promise<AdminSummary> {
  const col = await db();
  const [users, roles, branches, byBranch, branchDocs, logs] = await Promise.all([
    count(col.users, branchPublicId ? { branchPublicId } : {}),
    count(col.roles),
    count(col.branches),
    col.users.aggregate<{ _id: string; n: number }>([{ $match: { status: "ACTIVE" } }, { $group: { _id: "$branchPublicId", n: { $sum: 1 } } }]).toArray(),
    col.branches.find().toArray(),
    col.auditLogs.find({ action: { $nin: ["LOGIN", "LOGOUT", "LOGIN_FAILED"] } }).sort({ createdAt: -1 }).limit(8).toArray(),
  ]);
  const names = new Map(branchDocs.map((b) => [b.publicId, b.name]));
  return {
    users,
    roles,
    branches,
    usersByBranch: byBranch.map((b) => ({ key: b._id, label: names.get(b._id) ?? "—", count: b.n })).sort((a, b) => b.count - a.count),
    activity: logs.map((l) => ({ key: String(l._id), action: l.action, actionLabel: AUDIT_ACTION_LABELS[l.action], actorName: l.actorName, entityType: l.entityType, summary: l.summary, createdAt: l.createdAt.toISOString() })),
  };
}

export async function getNotifications(actor: ActorContext): Promise<NotificationFeed> {
  const col = await db();
  const [items, unreadCount] = await Promise.all([
    col.notifications.find({ userPublicId: actor.user.publicId }).sort({ createdAt: -1 }).limit(20).toArray(),
    col.notifications.countDocuments({ userPublicId: actor.user.publicId, readAt: null }),
  ]);
  return {
    unreadCount,
    items: items.map((n) => ({ publicId: n.publicId, type: n.type, title: n.title, body: n.body, href: n.href, readAt: n.readAt?.toISOString() ?? null, createdAt: n.createdAt.toISOString() })),
  };
}

export async function markNotificationsRead(actor: ActorContext, publicId: string | null): Promise<NotificationFeed> {
  await (await db()).notifications.updateMany({ userPublicId: actor.user.publicId, readAt: null, ...(publicId ? { publicId } : {}) }, { $set: { readAt: new Date() } });
  return getNotifications(actor);
}
