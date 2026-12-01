import type { Filter } from "mongodb";

import { ERROR_MESSAGES, ROLE_MESSAGES, ROLE_PERMISSION_MESSAGES } from "@/constants/messages";
import { TABLE_QUERY_KEYS } from "@/constants/pagination";
import { PERMISSIONS, ALL_PERMISSION_KEYS, isPermissionKey, type PermissionKey } from "@/constants/permissions";
import { RECORD_STATUS_VALUES } from "@/constants/status";
import { ConflictError, NotFoundError, ValidationError } from "@/lib/errors";
import { normalizeSlug } from "@/lib/normalize";
import { buildPaginatedResult, resolveAllowedValue, resolvePagination, resolveSearchTerm, resolveSort } from "@/lib/pagination";
import type { PaginatedResult, RawSearchParams } from "@/types/pagination";
import type { PermissionMatrixData } from "@/types/role-permissions";
import type { RoleDetail, RoleListItem } from "@/types/role";
import type { ActorContext } from "@/types/session";
import type { CreateRoleInput, UpdateRoleInput } from "@/validations/role";

import { audit } from "../audit";
import { newPublicId } from "../crypto";
import { db } from "../db";
import type { RoleDoc } from "../models";
import { escapeRegex } from "./users";

async function toDetail(role: RoleDoc, userCounts?: Map<string, number>): Promise<RoleDetail> {
  const userCount = userCounts?.get(role.publicId) ?? (await (await db()).users.countDocuments({ rolePublicId: role.publicId }));
  return {
    publicId: role.publicId,
    slug: role.slug,
    name: role.name,
    description: role.description,
    isSystem: role.isSystem,
    isSuperAdmin: role.isSuperAdmin,
    status: role.status,
    createdAt: role.createdAt.toISOString(),
    updatedAt: role.updatedAt.toISOString(),
    userCount,
    permissionCount: role.permissions.filter(isPermissionKey).length,
  };
}

const SORT_FIELDS = ["updatedAt", "createdAt", "name", "slug", "status"] as const;

export async function listRoles(
  params: RawSearchParams,
  options?: { readonly assignedOnly?: boolean },
): Promise<PaginatedResult<RoleListItem>> {
  const col = await db();
  const pagination = resolvePagination(params);
  const sort = resolveSort(params, SORT_FIELDS, "updatedAt");
  const search = resolveSearchTerm(params);
  const status = resolveAllowedValue(params, TABLE_QUERY_KEYS.STATUS, RECORD_STATUS_VALUES);
  const clauses: Filter<RoleDoc>[] = [];
  if (search) {
    clauses.push({
      $or: [{ name: new RegExp(escapeRegex(search), "i") }, { description: new RegExp(escapeRegex(search), "i") }],
    });
  }
  if (status) clauses.push({ status });
  if (options?.assignedOnly) {
    clauses.push({
      $or: [{ isSuperAdmin: true }, { permissions: { $in: [...ALL_PERMISSION_KEYS] } }],
    });
  }
  const filter: Filter<RoleDoc> = clauses.length > 1 ? { $and: clauses } : (clauses[0] ?? {});
  const [docs, total, counts] = await Promise.all([
    col.roles.find(filter).sort({ [sort.sortBy]: sort.sortDir === "asc" ? 1 : -1, publicId: 1 }).skip(pagination.skip).limit(pagination.take).toArray(),
    col.roles.countDocuments(filter),
    col.users.aggregate<{ _id: string; n: number }>([{ $group: { _id: "$rolePublicId", n: { $sum: 1 } } }]).toArray(),
  ]);
  const byRole = new Map(counts.map((c) => [c._id, c.n]));
  return buildPaginatedResult(await Promise.all(docs.map((r) => toDetail(r, byRole))), total, pagination);
}

async function findRole(publicId: string): Promise<RoleDoc> {
  const role = await (await db()).roles.findOne({ publicId });
  if (!role) throw new NotFoundError();
  return role;
}

export async function getRole(publicId: string): Promise<RoleDetail> {
  return toDetail(await findRole(publicId));
}

async function assertUniqueName(name: string, slug: string | null, exceptPublicId?: string) {
  const col = await db();
  const clash = await col.roles.findOne({ $or: [{ name: new RegExp(`^${escapeRegex(name)}$`, "i") }, ...(slug ? [{ slug }] : [])], ...(exceptPublicId ? { publicId: { $ne: exceptPublicId } } : {}) });
  if (!clash) return;
  const fieldErrors = [];
  if (clash.name.toLowerCase() === name.toLowerCase()) fieldErrors.push({ field: "name", message: ROLE_MESSAGES.NAME_TAKEN });
  if (slug && clash.slug === slug) fieldErrors.push({ field: "slug", message: ROLE_MESSAGES.SLUG_TAKEN });
  throw new ConflictError(ERROR_MESSAGES.CONFLICT, { fieldErrors });
}

export async function createRole(actor: ActorContext, input: CreateRoleInput) {
  const slug = normalizeSlug(input.slug);
  await assertUniqueName(input.name, slug);
  const now = new Date();
  const publicId = newPublicId("rol");
  await (await db()).roles.insertOne({ publicId, slug, name: input.name, description: input.description || null, isSystem: false, isSuperAdmin: false, status: "ACTIVE", permissions: [], createdAt: now, updatedAt: now });
  await audit(actor, "CREATE", "Role", publicId, `Created role ${input.name}`);
  return { publicId };
}

export async function updateRole(actor: ActorContext, input: UpdateRoleInput) {
  const role = await findRole(input.publicId);
  await assertUniqueName(input.name, null, role.publicId);
  await (await db()).roles.updateOne({ publicId: role.publicId }, { $set: { name: input.name, description: input.description || null, updatedAt: new Date() } });
  await audit(actor, "UPDATE", "Role", role.publicId, `Updated role ${input.name}`);
  return { publicId: role.publicId };
}

export async function setRoleStatus(actor: ActorContext, publicId: string, active: boolean): Promise<null> {
  const role = await findRole(publicId);
  if (!active) {
    if (role.isSuperAdmin) throw new ValidationError(ROLE_MESSAGES.SUPER_ADMIN_DEACTIVATE);
    if (role.publicId === actor.user.role.publicId) throw new ValidationError(ROLE_MESSAGES.OWN_ROLE_DEACTIVATE);
    if ((await (await db()).users.countDocuments({ rolePublicId: publicId, status: "ACTIVE" })) > 0) throw new ValidationError(ROLE_MESSAGES.USERS_ASSIGNED_DEACTIVATE);
  }
  await (await db()).roles.updateOne({ publicId }, { $set: { status: active ? "ACTIVE" : "INACTIVE", updatedAt: new Date() } });
  await audit(actor, active ? "ACTIVATE" : "DEACTIVATE", "Role", publicId, `${active ? "Activated" : "Deactivated"} role ${role.name}`);
  return null;
}

export async function deleteRole(actor: ActorContext, publicId: string): Promise<null> {
  const role = await findRole(publicId);
  if (role.isSuperAdmin) throw new ValidationError(ROLE_MESSAGES.SUPER_ADMIN_DELETE);
  if (role.isSystem) throw new ValidationError(ROLE_MESSAGES.SYSTEM_ROLE_DELETE);
  if (role.publicId === actor.user.role.publicId) throw new ValidationError(ROLE_MESSAGES.OWN_ROLE_DELETE);
  if ((await (await db()).users.countDocuments({ rolePublicId: publicId })) > 0) throw new ValidationError(ROLE_MESSAGES.USERS_ASSIGNED_DELETE);
  await (await db()).roles.deleteOne({ publicId });
  await audit(actor, "DELETE", "Role", publicId, `Deleted role ${role.name}`);
  return null;
}

export async function getMatrix(rolePublicId?: string): Promise<PermissionMatrixData> {
  const docs = await (await db()).roles.find().sort({ createdAt: 1 }).toArray();
  const roles = docs.map(({ publicId, name, slug, isSuperAdmin, isSystem, status, permissions }) => ({
    publicId,
    name,
    slug,
    isSuperAdmin,
    isSystem,
    status,
    permissionCount: (permissions ?? []).filter(isPermissionKey).length,
  }));
  const selectedDoc = docs.find((r) => r.publicId === rolePublicId) ?? docs.find((r) => !r.isSuperAdmin) ?? docs[0];
  const selected = roles.find((r) => r.publicId === selectedDoc?.publicId) ?? null;
  return { roles, selected, grantedKeys: (selectedDoc?.permissions ?? []).filter(isPermissionKey), readOnly: selectedDoc?.isSuperAdmin ?? true };
}

export async function saveRolePermissions(actor: ActorContext, rolePublicId: string, keys: string[]) {
  const role = await findRole(rolePublicId);
  if (role.isSuperAdmin) throw new ValidationError(ROLE_PERMISSION_MESSAGES.SUPER_ADMIN_LOCKED);
  const granted = [...new Set(keys.filter(isPermissionKey))] as PermissionKey[];
  if (role.publicId === actor.user.role.publicId && !actor.user.role.isSuperAdmin && !granted.includes(PERMISSIONS.ROLE_PERMISSIONS.EDIT)) {
    throw new ValidationError(ROLE_PERMISSION_MESSAGES.OWN_ROLE_EDIT);
  }
  await (await db()).roles.updateOne({ publicId: role.publicId }, { $set: { permissions: granted, updatedAt: new Date() } });
  await audit(actor, "PERMISSIONS_UPDATED", "Role", role.publicId, `Updated permissions for ${role.name} (${granted.length} granted)`);
  return { grantedKeys: granted };
}
