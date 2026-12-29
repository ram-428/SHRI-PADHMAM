import type { Filter } from "mongodb";

import { temporaryPasswordExpiresAt } from "@/constants/auth";
import { TABLE_QUERY_KEYS, EXPORT_MAX_ROWS } from "@/constants/pagination";
import { ERROR_MESSAGES, USER_MESSAGES } from "@/constants/messages";
import { ROUTES } from "@/constants/routes";
import { RECORD_STATUS_VALUES } from "@/constants/status";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import { normalizeCode, normalizeEmail } from "@/lib/normalize";
import { buildPaginatedResult, resolveAllowedValue, resolvePagination, resolveQueryValue, resolveSearchTerm, resolveSort } from "@/lib/pagination";
import type { PaginatedResult, RawSearchParams } from "@/types/pagination";
import type { ActorContext } from "@/types/session";
import type { CreateUserResult, UserAssignmentOptions, UserDetail, UserExportResult, UserListItem } from "@/types/user";
import { toCsv } from "@/utils/csv";
import type { CreateUserInput, ExportUsersInput, UpdateUserInput } from "@/validations/user";

import { audit } from "../audit";
import { getSelectedBranch } from "../branch-context";
import { hashPassword, newPublicId, temporaryPassword } from "../crypto";
import { db } from "../db";
import type { BranchDoc, RoleDoc, UserDoc } from "../models";
import { emailLayout, escapeHtml, mailConfigured, sendMail } from "../mail";
import { endAllSessions } from "../session";
import { createPasswordResetLink } from "./auth";

export const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const iso = (d: Date | null) => (d ? d.toISOString() : null);
const fullName = (u: Pick<UserDoc, "firstName" | "lastName">) => `${u.firstName} ${u.lastName}`;

async function lookups() {
  const col = await db();
  const [roles, branches] = await Promise.all([col.roles.find().toArray(), col.branches.find().toArray()]);
  return { roles: new Map(roles.map((r) => [r.publicId, r])), branches: new Map(branches.map((b) => [b.publicId, b])) };
}

function toDetail(
  u: UserDoc,
  role: RoleDoc | undefined,
  branch: BranchDoc | undefined,
  allBranches?: ReadonlyMap<string, BranchDoc>,
): UserDetail {
  const others = (u.extraBranchPublicIds ?? []).flatMap((id) => allBranches?.get(id) ?? []);
  return {
    branches: (branch ? [branch, ...others] : others).map(({ publicId, code, name, status }) => ({
      publicId,
      code,
      name,
      status,
    })),
    publicId: u.publicId,
    employeeCode: u.employeeCode,
    firstName: u.firstName,
    lastName: u.lastName,
    email: u.email,
    phone: u.phone,
    joinDate: u.joinDate,
    status: u.status,
    lastLoginAt: iso(u.lastLoginAt),
    createdAt: u.createdAt.toISOString(),
    updatedAt: u.updatedAt.toISOString(),
    isSuperAdmin: Boolean(role?.isSuperAdmin),
    mustChangePassword: u.mustChangePassword,
    role: { publicId: role?.publicId ?? "", name: role?.name ?? "—", slug: role?.slug ?? "", isSuperAdmin: Boolean(role?.isSuperAdmin), status: role?.status ?? "INACTIVE" },
    branch: { publicId: branch?.publicId ?? "", code: branch?.code ?? "", name: branch?.name ?? "—", status: branch?.status ?? "INACTIVE" },
  };
}

/** Public ids of the Super Admin role(s). The Super Admin is managed with `pnpm superadmin`, not on the Users screen. */
async function superAdminRoleIds(): Promise<string[]> {
  return (await (await db()).roles.find({ isSuperAdmin: true }, { projection: { publicId: 1 } }).toArray()).map((r) => r.publicId);
}

/** A user belongs to their own branch and to every other branch assigned to them. */
const inBranch = (publicId: string): Filter<UserDoc> => ({
  $or: [{ branchPublicId: publicId }, { extraBranchPublicIds: publicId }],
});

/** Every branch of a user, their own first. */
const branchIdsOf = (u: Pick<UserDoc, "branchPublicId" | "extraBranchPublicIds">) => [
  u.branchPublicId,
  ...(u.extraBranchPublicIds ?? []),
];

/** Users-screen filter. The Super Admin is never listed or exported. */
async function userFilter(search: string | undefined, status: string | undefined, rolePublicId: string | undefined, branchPublicId?: string): Promise<Filter<UserDoc>> {
  const filter: Filter<UserDoc> = {};
  const hidden = await superAdminRoleIds();
  if (search) {
    const rx = new RegExp(escapeRegex(search), "i");
    filter.$or = [{ firstName: rx }, { lastName: rx }, { email: rx }, { employeeCode: rx }];
  }
  if (status) filter.status = status as UserDoc["status"];
  filter.rolePublicId = rolePublicId ? (hidden.includes(rolePublicId) ? { $in: [] } : rolePublicId) : { $nin: hidden };
  if (branchPublicId) filter.$and = [inBranch(branchPublicId)];
  return filter;
}

const SORT_FIELDS = ["updatedAt", "createdAt", "firstName", "lastName", "email", "employeeCode", "status", "lastLoginAt"] as const;

/** Users of one branch (the branch selected in the header). */
export async function listUsers(params: RawSearchParams, branchPublicId?: string): Promise<PaginatedResult<UserListItem>> {
  const col = await db();
  const pagination = resolvePagination(params);
  const sort = resolveSort(params, SORT_FIELDS, "updatedAt");
  const filter = await userFilter(resolveSearchTerm(params), resolveAllowedValue(params, TABLE_QUERY_KEYS.STATUS, RECORD_STATUS_VALUES), resolveQueryValue(params, TABLE_QUERY_KEYS.ROLE), branchPublicId);
  const [docs, total, maps] = await Promise.all([
    col.users.find(filter).sort({ [sort.sortBy]: sort.sortDir === "asc" ? 1 : -1, publicId: 1 }).skip(pagination.skip).limit(pagination.take).toArray(),
    col.users.countDocuments(filter),
    lookups(),
  ]);
  return buildPaginatedResult(docs.map((u) => toDetail(u, maps.roles.get(u.rolePublicId), maps.branches.get(u.branchPublicId), maps.branches)), total, pagination);
}

export async function getUser(actor: ActorContext, publicId: string): Promise<UserDetail> {
  const col = await db();
  const branch = await getSelectedBranch(actor);
  const u = await col.users.findOne({ publicId, ...inBranch(branch.publicId) });
  if (!u) throw new NotFoundError();
  const maps = await lookups();
  return toDetail(u, maps.roles.get(u.rolePublicId), maps.branches.get(u.branchPublicId), maps.branches);
}

export async function getAssignmentOptions(actor: ActorContext): Promise<UserAssignmentOptions> {
  const col = await db();
  const selected = await getSelectedBranch(actor);
  const [branches, roles] = await Promise.all([
    // A Super Admin can assign a user to any active branch; everyone else only to the branch they are working in.
    col.branches
      .find(actor.user.role.isSuperAdmin ? { status: "ACTIVE" } : { publicId: selected.publicId, status: "ACTIVE" })
      .sort({ name: 1 })
      .toArray(),
    col.roles.find({ status: "ACTIVE" }).sort({ name: 1 }).toArray(),
  ]);
  const superRoles = roles.filter((r) => r.isSuperAdmin).map((r) => r.publicId);
  return {
    branches: branches.map(({ publicId, code, name }) => ({ publicId, code, name })),
    // The Super Admin role is not offered on the Users screen (filter or form).
    roles: roles.filter((r) => !r.isSuperAdmin).map(({ publicId, name, slug, isSuperAdmin }) => ({ publicId, name, slug, isSuperAdmin })),
    superAdminCount: await col.users.countDocuments({ rolePublicId: { $in: superRoles } }),
  };
}

/**
 * A Super Admin may give a user any active branches. Everyone else may only add or remove the
 * branch selected in the header.
 */
function assertBranchChoice(actor: ActorContext, chosen: string[], before: string[], selected: string) {
  if (actor.user.role.isSuperAdmin) return;
  const changed = [...chosen.filter((id) => !before.includes(id)), ...before.filter((id) => !chosen.includes(id))];
  if (changed.every((id) => id === selected)) return;
  throw new ValidationError("Choose the branch selected in the header.", {
    fieldErrors: [{ field: "branchPublicId", message: "Choose the branch selected in the header." }],
  });
}

/** The additional branches picked: without repeats or the main one, and newly added ones active. */
async function extraBranches(input: { branchPublicId: string; extraBranchPublicIds?: string[] }, before: string[]) {
  const ids = [...new Set(input.extraBranchPublicIds)].filter((id) => id !== input.branchPublicId);
  const added = ids.filter((id) => !before.includes(id));
  if (added.length) {
    const active = await (await db()).branches.countDocuments({ publicId: { $in: added }, status: "ACTIVE" });
    if (active !== added.length)
      throw new ValidationError(ERROR_MESSAGES.VALIDATION, {
        fieldErrors: [{ field: "branchPublicId", message: USER_MESSAGES.BRANCH_INACTIVE }],
      });
  }
  return ids;
}

/** Checks the role and branch picked on the user form. */
async function assertAssignment(input: { rolePublicId: string; branchPublicId: string }, existing?: UserDoc) {
  const col = await db();
  const [role, branch] = await Promise.all([col.roles.findOne({ publicId: input.rolePublicId }), col.branches.findOne({ publicId: input.branchPublicId })]);
  const errors = [];
  if (!role || role.status !== "ACTIVE") errors.push({ field: "rolePublicId", message: USER_MESSAGES.ROLE_INACTIVE });
  if (!branch || branch.status !== "ACTIVE") errors.push({ field: "branchPublicId", message: USER_MESSAGES.BRANCH_INACTIVE });
  // There is exactly one Super Admin, managed with `pnpm superadmin`; the user form can never create another.
  if (role?.isSuperAdmin && existing?.rolePublicId !== role.publicId) errors.push({ field: "rolePublicId", message: USER_MESSAGES.SUPER_ADMIN_ASSIGN });
  if (errors.length) throw new ValidationError(ERROR_MESSAGES.VALIDATION, { fieldErrors: errors });
  return { role: role!, branch: branch! };
}

async function assertUnique(email: string, employeeCode: string, exceptPublicId?: string) {
  const col = await db();
  const clash = await col.users.findOne({ $or: [{ email }, { employeeCode }], ...(exceptPublicId ? { publicId: { $ne: exceptPublicId } } : {}) });
  if (!clash) return;
  const fieldErrors = [];
  if (clash.email === email) fieldErrors.push({ field: "email", message: "This email is already used by another user." });
  if (clash.employeeCode === employeeCode) fieldErrors.push({ field: "employeeCode", message: "This employee code is already in use." });
  throw new ConflictError(ERROR_MESSAGES.CONFLICT, { fieldErrors });
}

export async function createUser(actor: ActorContext, input: CreateUserInput): Promise<CreateUserResult> {
  const email = normalizeEmail(input.email);
  const employeeCode = normalizeCode(input.employeeCode);
  await assertUnique(email, employeeCode);
  const selected = await getSelectedBranch(actor);
  const extra = await extraBranches(input, []);
  assertBranchChoice(actor, [input.branchPublicId, ...extra], [], selected.publicId);
  const { role, branch } = await assertAssignment(input);
  const password = temporaryPassword();
  const now = new Date();
  const passwordExpiresAt = temporaryPasswordExpiresAt(now);
  const doc: UserDoc = {
    publicId: newPublicId("usr"),
    employeeCode,
    firstName: input.firstName,
    lastName: input.lastName,
    email,
    phone: input.phone || null,
    joinDate: input.joinDate || null,
    passwordHash: await hashPassword(password),
    mustChangePassword: true,
    temporaryPasswordExpiresAt: passwordExpiresAt,
    status: "ACTIVE",
    rolePublicId: role.publicId,
    branchPublicId: branch.publicId,
    extraBranchPublicIds: extra,
    avatarFileId: null,
    lastLoginAt: null,
    failedLoginCount: 0,
    lockedUntil: null,
    createdAt: now,
    updatedAt: now,
  };
  await (await db()).users.insertOne(doc);
  await audit(actor, "CREATE", "User", doc.publicId, `Created user ${fullName(doc)}`);
  const loginUrl = `${process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"}${ROUTES.LOGIN}`;
  const configured = mailConfigured();
  const mailDelivered = configured
    ? await sendMail({
        to: doc.email,
        subject: "Your Shri Padhmam ERP one-time password",
        text: `Hello ${doc.firstName},

An account has been created for you. Sign in with the email address below.

Sign in: ${loginUrl}
Email: ${doc.email}
One-time password: ${password}

This password expires in 1 day. You will be asked to choose your own password after signing in.`,
        html: emailLayout(
          "Your one-time password",
          [
            `Hello ${escapeHtml(doc.firstName)},`,
            `An account has been created for you in branch <strong>${escapeHtml(branch.name)}</strong> with the role <strong>${escapeHtml(role.name)}</strong>.`,
            `Sign in with this email address: <strong>${escapeHtml(doc.email)}</strong><br>One-time password: <strong style="font-family:Consolas,monospace">${escapeHtml(password)}</strong>`,
            "This password expires in 1 day.",
          ],
          { label: "Sign in", href: loginUrl },
          "You will be asked to choose your own password the first time you sign in. Do not share this email.",
        ),
      })
    : false;
  // The one-time password is shown to the admin only when the email could not be sent.
  return {
    ...toDetail(doc, role, branch),
    mailDelivered,
    mailConfigured: configured,
    loginUrl: ROUTES.LOGIN,
    ...(mailDelivered ? {} : { temporaryPassword: password }),
  };
}

async function loadForChange(actor: ActorContext, publicId: string): Promise<UserDoc> {
  const col = await db();
  const selected = await getSelectedBranch(actor);
  const u = await col.users.findOne({ publicId, ...inBranch(selected.publicId) });
  if (!u) throw new NotFoundError();
  const role = await col.roles.findOne({ publicId: u.rolePublicId });
  if (role?.isSuperAdmin && !actor.user.role.isSuperAdmin) throw new ForbiddenError(USER_MESSAGES.SUPER_ADMIN_EDIT);
  return u;
}

async function assertNotLastSuperAdmin(u: UserDoc) {
  const col = await db();
  const role = await col.roles.findOne({ publicId: u.rolePublicId });
  if (!role?.isSuperAdmin) return;
  const others = await col.users.countDocuments({ rolePublicId: role.publicId, status: "ACTIVE", publicId: { $ne: u.publicId } });
  if (others === 0) throw new ValidationError(USER_MESSAGES.LAST_SUPER_ADMIN);
}

export async function updateUser(actor: ActorContext, input: UpdateUserInput): Promise<{ publicId: string }> {
  const existing = await loadForChange(actor, input.publicId);
  if (existing.publicId === actor.user.publicId && input.rolePublicId !== existing.rolePublicId) throw new ValidationError(USER_MESSAGES.OWN_USER_ROLE, { fieldErrors: [{ field: "rolePublicId", message: USER_MESSAGES.OWN_USER_ROLE }] });
  const email = normalizeEmail(input.email);
  const employeeCode = normalizeCode(input.employeeCode);
  await assertUnique(email, employeeCode, existing.publicId);
  const selected = await getSelectedBranch(actor);
  const before = branchIdsOf(existing);
  // Not sent means "leave the other branches as they are".
  const extra = await extraBranches(
    { ...input, extraBranchPublicIds: input.extraBranchPublicIds ?? existing.extraBranchPublicIds },
    before,
  );
  assertBranchChoice(actor, [input.branchPublicId, ...extra], before, selected.publicId);
  const { role, branch } = await assertAssignment(input, existing);
  if (existing.rolePublicId !== role.publicId) await assertNotLastSuperAdmin(existing);
  await (await db()).users.updateOne(
    { publicId: existing.publicId },
    { $set: { employeeCode, firstName: input.firstName, lastName: input.lastName, email, phone: input.phone || null, joinDate: input.joinDate || null, rolePublicId: role.publicId, branchPublicId: branch.publicId, extraBranchPublicIds: extra, updatedAt: new Date() } },
  );
  await audit(actor, "UPDATE", "User", existing.publicId, `Updated user ${input.firstName} ${input.lastName}`);
  return { publicId: existing.publicId };
}

export async function setUserStatus(actor: ActorContext, publicId: string, active: boolean): Promise<null> {
  const u = await loadForChange(actor, publicId);
  if (!active) {
    if (u.publicId === actor.user.publicId) throw new ValidationError(USER_MESSAGES.OWN_USER_DEACTIVATE);
    await assertNotLastSuperAdmin(u);
  }
  await (await db()).users.updateOne({ publicId }, { $set: { status: active ? "ACTIVE" : "INACTIVE", updatedAt: new Date(), ...(active ? { failedLoginCount: 0, lockedUntil: null } : {}) } });
  if (!active) await endAllSessions(publicId);
  await audit(actor, active ? "ACTIVATE" : "DEACTIVATE", "User", publicId, `${active ? "Activated" : "Deactivated"} user ${fullName(u)}`);
  return null;
}

export async function deleteUser(actor: ActorContext, publicId: string): Promise<null> {
  const u = await loadForChange(actor, publicId);
  if (u.publicId === actor.user.publicId) throw new ValidationError(USER_MESSAGES.OWN_USER_DELETE);
  await assertNotLastSuperAdmin(u);
  const col = await db();
  await col.users.deleteOne({ publicId });
  await endAllSessions(publicId);
  await audit(actor, "DELETE", "User", publicId, `Deleted user ${fullName(u)}`);
  return null;
}

export async function sendUserPasswordReset(actor: ActorContext, publicId: string): Promise<null> {
  const u = await loadForChange(actor, publicId);
  if (u.status !== "ACTIVE") throw new ValidationError(USER_MESSAGES.RESET_INACTIVE);
  const { delivered } = await createPasswordResetLink(u);
  await audit(actor, "PASSWORD_RESET_REQUESTED", "User", publicId, `Password reset requested for ${fullName(u)}${delivered ? " (emailed)" : " (email not sent)"}`);
  if (!delivered) {
    throw new ValidationError(mailConfigured() ? USER_MESSAGES.RESET_EMAIL_FAILED : "Email is not set up yet (SMTP). The reset link was written to the server log.");
  }
  return null;
}

export async function exportUsers(actor: ActorContext, input: ExportUsersInput): Promise<UserExportResult> {
  const col = await db();
  const branch = await getSelectedBranch(actor);
  const filter = await userFilter(input.search, input.status, input.rolePublicId, branch.publicId);
  const [docs, total, maps] = await Promise.all([col.users.find(filter).sort({ updatedAt: -1, createdAt: -1 }).limit(EXPORT_MAX_ROWS).toArray(), col.users.countDocuments(filter), lookups()]);
  const rows = docs
    .filter((u) => !(input.excludeSuperAdmin && maps.roles.get(u.rolePublicId)?.isSuperAdmin))
    .map((u) => [u.employeeCode, u.firstName, u.lastName, u.email, maps.roles.get(u.rolePublicId)?.name ?? "", branchIdsOf(u).map((id) => maps.branches.get(id)?.name).filter(Boolean).join("; "), u.status]);
  return {
    csv: toCsv(["Employee code", "First name", "Last name", "Email", "Role", "Branch", "Status"], rows),
    filename: `users-${new Date().toISOString().slice(0, 10)}.csv`,
    rowCount: rows.length,
    truncated: total > EXPORT_MAX_ROWS,
  };
}
