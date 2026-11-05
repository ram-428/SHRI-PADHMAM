import { DEFAULT_PASSWORD_POLICY } from "@/constants/password-policy";
import { TABLE_QUERY_KEYS } from "@/constants/pagination";
import { ALL_PERMISSION_KEYS, type PermissionKey } from "@/constants/permissions";
import { RECORD_STATUS_VALUES } from "@/constants/status";
import {
  buildPaginatedResult,
  resolveAllowedValue,
  resolvePagination,
  resolveQueryValue,
  resolveSearchTerm,
} from "@/lib/pagination";
import type { PaginatedResult, RawSearchParams } from "@/types/pagination";
import type { PermissionMatrixData } from "@/types/role-permissions";
import type { RoleListItem } from "@/types/role";
import type { CompanyBrand, OrganizationSettings, PasswordPolicySettings, SecurityPolicy } from "@/types/settings";
import type { TwoFactorStatus } from "@/types/two-factor";
import type { UserAssignmentOptions, UserListItem } from "@/types/user";

import { MOCK_BRANCHES, MOCK_ORGANIZATION, MOCK_ROLES, MOCK_TWO_FACTOR_STATUS, MOCK_USERS } from "./data";

/** Stand-ins for the former service layer, running over static sample data. */

function readSortValue(item: object, field: string): string | number {
  const value = (item as Record<string, unknown>)[field];
  if (typeof value === "number") return value;
  return typeof value === "string" ? value.toLowerCase() : "";
}

function paginate<T extends object>(all: readonly T[], params: RawSearchParams, defaultSort = "createdAt"): PaginatedResult<T> {
  const pagination = resolvePagination(params);
  const sortBy = resolveQueryValue(params, TABLE_QUERY_KEYS.SORT_BY) ?? defaultSort;
  const ascending = resolveQueryValue(params, TABLE_QUERY_KEYS.SORT_DIR) === "asc";
  const sorted = [...all].sort((left, right) => {
    const a = readSortValue(left, sortBy);
    const b = readSortValue(right, sortBy);
    const order = a < b ? -1 : a > b ? 1 : 0;
    return ascending ? order : -order;
  });
  return buildPaginatedResult(sorted.slice(pagination.skip, pagination.skip + pagination.take), sorted.length, pagination);
}

function matchesSearch(search: string | undefined, ...fields: (string | null)[]): boolean {
  if (!search) return true;
  const needle = search.toLowerCase();
  return fields.some((field) => field?.toLowerCase().includes(needle));
}

export async function listUsers(params: RawSearchParams): Promise<PaginatedResult<UserListItem>> {
  const search = resolveSearchTerm(params);
  const status = resolveAllowedValue(params, TABLE_QUERY_KEYS.STATUS, RECORD_STATUS_VALUES);
  const rolePublicId = resolveQueryValue(params, TABLE_QUERY_KEYS.ROLE);
  return paginate(
    MOCK_USERS.filter(
      (user) =>
        matchesSearch(search, user.firstName, user.lastName, user.email, user.employeeCode) &&
        (!status || user.status === status) &&
        (!rolePublicId || user.role.publicId === rolePublicId),
    ),
    params,
  );
}

export async function getAssignmentOptions(): Promise<UserAssignmentOptions> {
  return {
    branches: MOCK_BRANCHES.filter((b) => b.status === "ACTIVE").map(({ publicId, code, name }) => ({ publicId, code, name })),
    roles: MOCK_ROLES.filter((r) => r.status === "ACTIVE").map(({ publicId, name, slug, isSuperAdmin }) => ({ publicId, name, slug, isSuperAdmin })),
    superAdminCount: MOCK_USERS.filter((user) => user.isSuperAdmin).length,
  };
}

export async function listRoles(params: RawSearchParams): Promise<PaginatedResult<RoleListItem>> {
  const search = resolveSearchTerm(params);
  const status = resolveAllowedValue(params, TABLE_QUERY_KEYS.STATUS, RECORD_STATUS_VALUES);
  return paginate(
    MOCK_ROLES.filter((role) => matchesSearch(search, role.name, role.description) && (!status || role.status === status)),
    params,
  );
}

export async function getMatrix(rolePublicId?: string): Promise<PermissionMatrixData> {
  const roles = MOCK_ROLES.map(({ publicId, name, slug, isSuperAdmin, isSystem, status }) => ({ publicId, name, slug, isSuperAdmin, isSystem, status }));
  const selected = roles.find((role) => role.publicId === rolePublicId) ?? roles[0] ?? null;
  const granted = selected ? (selected.isSuperAdmin ? ALL_PERMISSION_KEYS : ALL_PERMISSION_KEYS.filter((_, index) => index % 3 === 0)) : [];
  return { roles, selected, grantedKeys: granted as PermissionKey[], readOnly: selected?.isSuperAdmin ?? true };
}

export async function getOrganizationSettings(): Promise<OrganizationSettings> {
  return MOCK_ORGANIZATION;
}

export async function getCompanyBrand(): Promise<CompanyBrand> {
  return { name: MOCK_ORGANIZATION.name, logoUrl: MOCK_ORGANIZATION.logoUrl };
}

export async function getPasswordPolicy(): Promise<PasswordPolicySettings> {
  return { policy: DEFAULT_PASSWORD_POLICY };
}

export async function getSecurityPolicy(): Promise<SecurityPolicy> {
  return { inactivityDeactivateAfterDays: 90 };
}

export async function getTwoFactorStatus(): Promise<TwoFactorStatus> {
  return MOCK_TWO_FACTOR_STATUS;
}
