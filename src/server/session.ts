import { cookies, headers } from "next/headers";

import { SESSION_COOKIE_NAME } from "@/constants/auth";
import { isPermissionKey, type PermissionKey } from "@/constants/permissions";
import type { ActorContext } from "@/types/session";

import { newToken, sha256 } from "./crypto";
import { db } from "./db";
import { fileUrl } from "./files";
import type { UserDoc } from "./models";

export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 12;

function cookieOptions(maxAge: number) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    path: "/",
    // `__Host-` cookies are ignored unless Secure and Path=/ are both set.
    secure: process.env.NODE_ENV === "production",
    maxAge,
  };
}

export async function clientIp(): Promise<string | null> {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || null;
}

/** Starts a session: random token in an httpOnly cookie, only its hash in the database. */
export async function startSession(userPublicId: string): Promise<void> {
  const col = await db();
  const token = newToken();
  const now = new Date();
  await col.sessions.insertOne({
    tokenHash: sha256(token),
    userPublicId,
    ipAddress: await clientIp(),
    createdAt: now,
    expiresAt: new Date(now.getTime() + SESSION_MAX_AGE_SECONDS * 1000),
  });
  (await cookies()).set(SESSION_COOKIE_NAME, token, cookieOptions(SESSION_MAX_AGE_SECONDS));
}

export async function endSession(): Promise<void> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE_NAME)?.value;
  if (token) await (await db()).sessions.deleteOne({ tokenHash: sha256(token) });
  store.set(SESSION_COOKIE_NAME, "", cookieOptions(0));
}

/** Signs the user out everywhere (password change, deactivation). */
export async function endAllSessions(userPublicId: string, exceptCurrent = false): Promise<void> {
  const token = exceptCurrent ? (await cookies()).get(SESSION_COOKIE_NAME)?.value : undefined;
  await (await db()).sessions.deleteMany({ userPublicId, ...(token ? { tokenHash: { $ne: sha256(token) } } : {}) });
}

/** Loads the actor for a user record: role, branch and effective permissions. */
export async function actorFor(user: UserDoc, ipAddress: string | null): Promise<ActorContext | null> {
  const col = await db();
  const [role, branch] = await Promise.all([col.roles.findOne({ publicId: user.rolePublicId }), col.branches.findOne({ publicId: user.branchPublicId })]);
  if (!role || !branch || user.status !== "ACTIVE") return null;
  const permissions = new Set<PermissionKey>(role.status === "ACTIVE" ? role.permissions.filter(isPermissionKey) : []);
  return {
    userId: user.publicId,
    roleId: role.publicId,
    branchId: branch.publicId,
    permissions,
    ipAddress,
    user: {
      publicId: user.publicId,
      employeeCode: user.employeeCode,
      firstName: user.firstName,
      lastName: user.lastName,
      email: user.email,
      avatarUrl: fileUrl(user.avatarFileId),
      status: user.status,
      role: { publicId: role.publicId, slug: role.slug, name: role.name, isSuperAdmin: role.isSuperAdmin },
      branch: { publicId: branch.publicId, code: branch.code, name: branch.name },
    },
  };
}

/**
 * The signed-in actor, resolved from the database on every request so a
 * deactivation or permission change takes effect immediately. Null when the
 * cookie is missing, unknown or expired.
 */
export async function getActor(): Promise<ActorContext | null> {
  const token = (await cookies()).get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;
  const col = await db();
  const session = await col.sessions.findOne({ tokenHash: sha256(token), expiresAt: { $gt: new Date() } });
  if (!session) return null;
  const user = await col.users.findOne({ publicId: session.userPublicId });
  return user ? actorFor(user, session.ipAddress) : null;
}
