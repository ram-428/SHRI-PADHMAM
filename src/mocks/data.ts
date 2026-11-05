import { ALL_PERMISSION_KEYS, type PermissionKey } from "@/constants/permissions";
import { AUDIT_ACTION_LABELS, type AuditAction, type BranchType } from "@/constants/status";
import type { AuditLogListItem } from "@/types/audit-log";
import type { BranchDetail } from "@/types/branch";
import type { CustomerDetail } from "@/types/customer";
import type { NotificationFeed } from "@/types/notification";
import type { RoleDetail } from "@/types/role";
import type { OrganizationSettings } from "@/types/settings";
import type { ActorContext } from "@/types/session";
import type { LoginTwoFactorChallenge, TwoFactorStatus } from "@/types/two-factor";
import type { UserDetail } from "@/types/user";

/**
 * Static sample data. The app has no backend: every screen reads from here and
 * every action reports success without persisting anything.
 */

const daysAgo = (days: number): string =>
  new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();

export const MOCK_ORGANIZATION: OrganizationSettings = {
  publicId: "org-shri-padhmam",
  name: "Shri Padhmam Manufacturing",
  legalName: "Shri Padhmam Manufacturing Pvt Ltd",
  code: "SPM",
  email: "info@example.com",
  phone: "+91 98765 43210",
  taxId: "33ABCDE1234F1Z5",
  addressLine: "12, Industrial Estate Road",
  city: "Coimbatore",
  state: "Tamil Nadu",
  postalCode: "641001",
  country: "India",
  logoUrl: null,
  status: "ACTIVE",
  updatedAt: daysAgo(3),
};

function branch(
  n: number,
  code: string,
  name: string,
  type: BranchType,
  city: string,
  userCount: number,
  status: "ACTIVE" | "INACTIVE" = "ACTIVE",
): BranchDetail {
  return {
    publicId: `branch-${n}`,
    code,
    name,
    type,
    isHeadOffice: type === "HEAD_OFFICE",
    email: `${code.toLowerCase()}@example.com`,
    phone: `+91 98${String(n).padStart(2, "0")}0 1${String(n).padStart(4, "0")}`,
    city,
    state: "Tamil Nadu",
    logoUrl: null,
    status,
    createdAt: daysAgo(200 - n * 10),
    userCount,
    addressLine1: `${n * 7}, Main Road`,
    addressLine2: null,
    postalCode: `6410${String(n).padStart(2, "0")}`,
    country: "India",
    updatedAt: daysAgo(n),
  };
}

export const MOCK_BRANCHES: readonly BranchDetail[] = [
  branch(1, "HO", "Head Office", "HEAD_OFFICE", "Coimbatore", 6),
  branch(2, "FAC1", "Coimbatore Factory", "FACTORY", "Coimbatore", 5),
  branch(3, "WH1", "Tiruppur Warehouse", "WAREHOUSE", "Tiruppur", 3),
  branch(4, "RO1", "Chennai Regional Office", "REGIONAL_OFFICE", "Chennai", 4),
  branch(5, "RT1", "Madurai Outlet", "RETAIL_OUTLET", "Madurai", 2),
  branch(6, "WH2", "Salem Warehouse", "WAREHOUSE", "Salem", 0, "INACTIVE"),
];

function role(
  n: number,
  slug: string,
  name: string,
  description: string,
  flags: { isSystem?: boolean; isSuperAdmin?: boolean; inactive?: boolean },
  userCount: number,
  permissionCount: number,
): RoleDetail {
  return {
    publicId: `role-${n}`,
    slug,
    name,
    description,
    isSystem: flags.isSystem ?? false,
    isSuperAdmin: flags.isSuperAdmin ?? false,
    status: flags.inactive ? "INACTIVE" : "ACTIVE",
    createdAt: daysAgo(220 - n * 5),
    updatedAt: daysAgo(n),
    userCount,
    permissionCount,
  };
}

export const MOCK_ROLES: readonly RoleDetail[] = [
  role(1, "super_admin", "Super Admin", "Full access to every module.", { isSystem: true, isSuperAdmin: true }, 1, ALL_PERMISSION_KEYS.length),
  role(2, "admin", "Admin", "Manages users, roles and branches.", { isSystem: true }, 3, 22),
  role(3, "manager", "Manager", "Runs day-to-day branch operations.", { isSystem: true }, 8, 14),
  role(4, "employee", "Employee", "Standard staff access.", { isSystem: true }, 9, 6),
  role(5, "viewer", "Viewer", "Read-only access to reports.", { isSystem: true }, 2, 4),
  role(6, "auditor", "Auditor", "Reviews audit logs and settings.", {}, 0, 5, ),
];

const FIRST_NAMES = ["Ramesh", "Lakshmi", "Karthik", "Priya", "Suresh", "Divya", "Arun", "Meena", "Vignesh", "Kavitha", "Senthil", "Anitha", "Prakash", "Deepa", "Mohan", "Revathi", "Gopal", "Sangeetha", "Balaji", "Nithya"];
const LAST_NAMES = ["Kumar", "Subramanian", "Raj", "Devi", "Murugan", "Selvam", "Pillai", "Nair", "Iyer", "Chandran"];

export const MOCK_USERS: readonly UserDetail[] = FIRST_NAMES.map((firstName, index) => {
  const r = index === 0 ? MOCK_ROLES[0]! : MOCK_ROLES[1 + (index % 4)]!;
  const b = MOCK_BRANCHES[index % 5]!;
  const lastName = LAST_NAMES[index % LAST_NAMES.length]!;

  return {
    publicId: `user-${index + 1}`,
    employeeCode: `EMP${String(index + 1).padStart(4, "0")}`,
    firstName,
    lastName,
    email: `${firstName.toLowerCase()}.${lastName.toLowerCase()}@example.com`,
    phone: `+91 90000 ${String(10000 + index * 137).slice(0, 5)}`,
    joinDate: daysAgo(900 - index * 31).slice(0, 10),
    status: index === 7 || index === 15 ? "INACTIVE" : "ACTIVE",
    lastLoginAt: index % 4 === 3 ? null : daysAgo(index % 9),
    createdAt: daysAgo(400 - index * 12),
    isSuperAdmin: r.isSuperAdmin,
    role: { publicId: r.publicId, name: r.name, slug: r.slug, isSuperAdmin: r.isSuperAdmin, status: r.status },
    branch: { publicId: b.publicId, code: b.code, name: b.name, status: b.status },
    updatedAt: daysAgo(index % 6),
    mustChangePassword: false,
  };
});

const CUSTOMER_NAMES = ["Sakthi Packaging", "Annapoorna Foods", "Kovai Textiles", "Lotus Electronics", "Metro Fresh Mart", "Sundaram Exports", "Green Leaf Organics", "Aadhi Traders", "Vasanth & Co", "Pearl Garments", "Bharath Pharma", "Nila Home Appliances"];

export const MOCK_CUSTOMERS: readonly CustomerDetail[] = CUSTOMER_NAMES.map((name, index) => {
  const b = MOCK_BRANCHES[index % 5]!;
  return {
    publicId: `customer-${index + 1}`,
    code: `CUS${String(index + 1).padStart(4, "0")}`,
    name,
    contactPerson: `${FIRST_NAMES[index]} ${LAST_NAMES[index % LAST_NAMES.length]}`,
    email: `accounts@${name.toLowerCase().replace(/[^a-z]+/g, "")}.example`,
    phone: `+91 80000 ${String(20000 + index * 211).slice(0, 5)}`,
    city: b.city,
    state: "Tamil Nadu",
    branch: { publicId: b.publicId, code: b.code, name: b.name },
    status: index === 4 ? "INACTIVE" : "ACTIVE",
    createdAt: daysAgo(300 - index * 14),
    addressLine1: `${index + 10}, Market Street`,
    addressLine2: null,
    postalCode: `6410${String(index).padStart(2, "0")}`,
    country: "India",
    notes: index % 3 === 0 ? "Preferred customer. Net 30 payment terms." : null,
    updatedAt: daysAgo(index),
  };
});

const AUDIT_SAMPLES: readonly [AuditAction, string, string, string][] = [
  ["LOGIN", "User", "Signed in from a new session", "Ramesh Kumar"],
  ["CREATE", "User", "Created user Divya Devi", "Ramesh Kumar"],
  ["UPDATE", "Branch", "Updated branch Chennai Regional Office", "Lakshmi Subramanian"],
  ["PERMISSIONS_UPDATED", "Role", "Updated permissions for Manager", "Ramesh Kumar"],
  ["DEACTIVATE", "User", "Deactivated user Meena Nair", "Karthik Raj"],
  ["CREATE", "Customer", "Created customer Sakthi Packaging", "Priya Devi"],
  ["PASSWORD_CHANGED", "User", "Changed own password", "Suresh Murugan"],
  ["LOGIN_FAILED", "User", "Failed sign-in attempt", "Unknown"],
  ["ACTIVATE", "Branch", "Activated branch Madurai Outlet", "Ramesh Kumar"],
  ["LOGOUT", "User", "Signed out", "Divya Selvam"],
  ["UPDATE", "Customer", "Updated customer Kovai Textiles", "Arun Pillai"],
  ["DELETE", "Role", "Deleted role Temporary Reviewer", "Ramesh Kumar"],
];

export const MOCK_AUDIT_LOGS: readonly AuditLogListItem[] = Array.from({ length: 36 }, (_, index) => {
  const [action, entityType, summary, actorName] = AUDIT_SAMPLES[index % AUDIT_SAMPLES.length]!;
  return {
    key: `audit-${index}`,
    action,
    actionLabel: AUDIT_ACTION_LABELS[action],
    actorName,
    actorEmail: actorName === "Unknown" ? null : `${actorName.split(" ")[0]!.toLowerCase()}@example.com`,
    entityType,
    entityPublicId: `${entityType.toLowerCase()}-${(index % 6) + 1}`,
    summary,
    ipAddress: `10.0.${index % 4}.${20 + index}`,
    createdAt: new Date(Date.now() - index * 3_600_000 * 5).toISOString(),
  };
});

export const MOCK_NOTIFICATIONS: NotificationFeed = {
  unreadCount: 0,
  items: [],
};

export const MOCK_TWO_FACTOR_STATUS: TwoFactorStatus = {
  emailOtpEnabled: false,
  smsOtpEnabled: false,
  authenticatorEnabled: false,
  email: "ramesh.kumar@example.com",
  phone: "+91 90000 10000",
  phoneMasked: "+91 ••••• 10000",
};

const SUPER_ADMIN_USER = MOCK_USERS[0]!;

/** The signed-in user every screen assumes. Super Admin, so nothing is hidden. */
export const MOCK_ACTOR: ActorContext = {
  userId: 1,
  roleId: 1,
  branchId: 1,
  user: {
    publicId: SUPER_ADMIN_USER.publicId,
    employeeCode: SUPER_ADMIN_USER.employeeCode,
    firstName: SUPER_ADMIN_USER.firstName,
    lastName: SUPER_ADMIN_USER.lastName,
    email: SUPER_ADMIN_USER.email,
    avatarUrl: null,
    status: "ACTIVE",
    role: {
      publicId: SUPER_ADMIN_USER.role.publicId,
      slug: SUPER_ADMIN_USER.role.slug,
      name: SUPER_ADMIN_USER.role.name,
      isSuperAdmin: true,
    },
    branch: {
      publicId: SUPER_ADMIN_USER.branch.publicId,
      code: SUPER_ADMIN_USER.branch.code,
      name: SUPER_ADMIN_USER.branch.name,
    },
  },
  permissions: new Set<PermissionKey>(),
  ipAddress: null,
};

export const MOCK_LOGIN_CHALLENGE: LoginTwoFactorChallenge = {
  challengePublicId: "challenge-demo",
  method: "EMAIL",
  availableMethods: ["EMAIL", "SMS", "AUTHENTICATOR"],
  emailMasked: "r•••••@example.com",
  phoneMasked: "+91 ••••• 10000",
  expiresAt: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
};
