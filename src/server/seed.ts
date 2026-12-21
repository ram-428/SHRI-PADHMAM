import { temporaryPasswordExpiresAt } from "@/constants/auth";
import { DEFAULT_PASSWORD_POLICY } from "@/constants/password-policy";
import { ALL_PERMISSION_KEYS, PERMISSIONS } from "@/constants/permissions";

import { hashPassword, temporaryPassword } from "./crypto";
import type { Collections } from "./db";
import type { RoleDoc } from "./models";

const viewKeys = ALL_PERMISSION_KEYS.filter((k) => k.endsWith(":view"));
const P = PERMISSIONS;

/** Built-in roles and their starting permissions. Admins can change them in Role Permissions. */
const ROLES: Omit<RoleDoc, "createdAt" | "updatedAt">[] = [
  {
    publicId: "role_superadmin",
    slug: "super_admin",
    name: "Super Admin",
    description: "Full access to every module.",
    isSystem: true,
    isSuperAdmin: true,
    status: "ACTIVE",
    permissions: [...ALL_PERMISSION_KEYS],
  },
  {
    publicId: "role_admin00001",
    slug: "admin",
    name: "Admin",
    description: "Manages users, roles and branches.",
    isSystem: true,
    isSuperAdmin: false,
    status: "ACTIVE",
    permissions: [...ALL_PERMISSION_KEYS],
  },
  {
    publicId: "role_manager0001",
    slug: "manager",
    name: "Manager",
    description: "Runs day-to-day branch operations.",
    isSystem: true,
    isSuperAdmin: false,
    status: "ACTIVE",
    permissions: [
      P.DASHBOARD.VIEW,
      P.USERS.VIEW,
      P.BRANCHES.VIEW,
      P.PROFILE.VIEW,
      P.PROFILE.EDIT,
      P.SECURITY.VIEW,
      P.SECURITY.EDIT,
      P.SETTINGS.VIEW,
    ],
  },
  {
    publicId: "role_employee001",
    slug: "employee",
    name: "Employee",
    description: "Standard staff access.",
    isSystem: true,
    isSuperAdmin: false,
    status: "ACTIVE",
    permissions: [
      P.DASHBOARD.VIEW,
      P.PROFILE.VIEW,
      P.PROFILE.EDIT,
      P.SECURITY.VIEW,
      P.SECURITY.EDIT,
      P.SETTINGS.VIEW,
    ],
  },
  {
    publicId: "role_viewer00001",
    slug: "viewer",
    name: "Viewer",
    description: "Read-only access.",
    isSystem: true,
    isSuperAdmin: false,
    status: "ACTIVE",
    permissions: viewKeys,
  },
];

/**
 * Masters used to share one "Master Data" permission (masters:view / create / edit / delete). Each
 * master now has its own. A role that held the old permission is given the matching permission on
 * every master, so nobody loses access when this runs; it can then be narrowed in Role Permissions.
 * Safe to run repeatedly.
 */
export async function migrateMasterPermissions(col: Collections): Promise<void> {
  const actions = ["view", "create", "edit", "delete"] as const;
  const legacy = actions.map((action) => `masters:${action}`);
  const roles = await col.roles.find({ permissions: { $in: legacy } }).toArray();
  for (const role of roles) {
    const next = new Set(role.permissions.filter((key) => !key.startsWith("masters:")));
    for (const action of actions) {
      if (!role.permissions.includes(`masters:${action}`)) continue;
      for (const key of ALL_PERMISSION_KEYS) {
        if (key.startsWith("master_") && key.endsWith(`:${action}`)) next.add(key);
      }
    }
    await col.roles.updateOne(
      { publicId: role.publicId },
      { $set: { permissions: [...next], updatedAt: new Date() } },
    );
  }
}

/**
 * Company details moved from Masters › Company Master to Settings › Company Profile.
 * A role that could open or edit Company Master keeps the matching Company Profile permission.
 */
export async function migrateCompanyProfilePermissions(col: Collections): Promise<void> {
  const roles = await col.roles
    .find({ permissions: { $in: ["master_companies:view", "master_companies:edit"] } })
    .toArray();
  for (const role of roles) {
    const next = new Set(role.permissions.filter((key) => !key.startsWith("master_companies:")));
    if (role.permissions.includes("master_companies:view")) next.add("company:view");
    if (role.permissions.includes("master_companies:edit")) next.add("company:edit");
    await col.roles.updateOne(
      { publicId: role.publicId },
      { $set: { permissions: [...next], updatedAt: new Date() } },
    );
  }
}

/**
 * First-run bootstrap. Runs only when the database has no users: creates the
 * company record, a Head Office branch, built-in roles and the first Super Admin.
 */
export async function seedIfEmpty(col: Collections): Promise<void> {
  if ((await col.users.estimatedDocumentCount()) > 0) return;

  const now = new Date();
  const adminEmail = (process.env.ADMIN_EMAIL || "admin@shripadhmam.local").trim().toLowerCase();
  let adminPassword = process.env.ADMIN_PASSWORD?.trim();
  if (!adminPassword) {
    // Do not take the live site down. The first account is created on the next
    // request after ADMIN_EMAIL and ADMIN_PASSWORD are set on the host.
    if (process.env.NODE_ENV === "production") {
      console.error(
        "[seed] No users yet. Set ADMIN_EMAIL and ADMIN_PASSWORD in the hosting environment, then redeploy.",
      );
      return;
    }
    adminPassword = temporaryPassword();
    console.warn(
      `\n[seed] Created the first Super Admin.\n[seed]   Sign in with: ${adminEmail}\n[seed]   Temporary password: ${adminPassword}\n[seed] You will be asked to change it. Set ADMIN_EMAIL / ADMIN_PASSWORD in .env.local to choose your own.\n`,
    );
  }

  // Only the minimum the system needs: a company record (filled in later under Settings › Company Profile)
  // and one Head Office branch for the first user. No sample records.
  await col.organization.updateOne(
    {},
    {
      $setOnInsert: {
        publicId: "org_shripadhmam",
        name: "SHRI PADHMAM INDUSTRIES - PDY",
        legalName: null,
        code: "SPM",
        email: null,
        phone: null,
        taxId: null,
        addressLine: null,
        city: null,
        state: null,
        postalCode: null,
        country: "India",
        logoFileId: null,
        status: "ACTIVE",
        passwordPolicy: DEFAULT_PASSWORD_POLICY,
        inactivityDeactivateAfterDays: 90,
        createdAt: now,
        updatedAt: now,
      },
    },
    { upsert: true },
  );
  await col.branches.updateOne(
    { isHeadOffice: true },
    {
      $setOnInsert: {
        publicId: "brn_ho000000",
        code: "HO",
        name: "SHRI PADHMAM INDUSTRIES - PDY",
        type: "HEAD_OFFICE",
        isHeadOffice: true,
        gst: null,
        address: null,
        email: null,
        phone: null,
        city: null,
        state: null,
        country: "India",
        status: "ACTIVE",
        createdAt: now,
        updatedAt: now,
      },
    },
    { upsert: true },
  );

  for (const role of ROLES)
    await col.roles.updateOne(
      { slug: role.slug },
      { $setOnInsert: { ...role, createdAt: now, updatedAt: now } },
      { upsert: true },
    );

  const headOffice = await col.branches.findOne({ isHeadOffice: true });
  await col.users.insertOne({
    publicId: "usr_superadmin01",
    employeeCode: "EMP0001",
    firstName: "System",
    lastName: "Administrator",
    email: adminEmail,
    phone: null,
    joinDate: null,
    passwordHash: await hashPassword(adminPassword),
    mustChangePassword: !process.env.ADMIN_PASSWORD?.trim(),
    temporaryPasswordExpiresAt: process.env.ADMIN_PASSWORD?.trim()
      ? null
      : temporaryPasswordExpiresAt(now),
    status: "ACTIVE",
    rolePublicId: "role_superadmin",
    branchPublicId: headOffice?.publicId ?? "brn_ho000000",
    avatarFileId: null,
    lastLoginAt: null,
    failedLoginCount: 0,
    lockedUntil: null,
    createdAt: now,
    updatedAt: now,
  });
}
