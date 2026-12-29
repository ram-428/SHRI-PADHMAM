/**
 * The permission catalog is the single source of truth for what the application
 * can authorize. The database is seeded from it and the Role Permission matrix
 * renders from it, so adding a future ERP module means editing this file and
 * re-running the seed — no schema change, no page-level permission strings.
 */

import { MASTER_DEFS, MASTER_GROUPS, type MasterSlug } from "@/features/masters/definitions";

export const PERMISSION_KEY_SEPARATOR = ":" as const;

export const PERMISSION_MODULES = {
  DASHBOARD: "dashboard",
  USERS: "users",
  ROLES: "roles",
  ROLE_PERMISSIONS: "role_permissions",
  BRANCHES: "branches",
  // Customers permission module temporarily hidden
  // CUSTOMERS: "customers",
  /** Customer Indent: monthly demand and the firm-month weekly supply schedule. */
  CUSTOMER_INDENT: "customer_indent",
  /** Purchase Orders: raise, approve and issue orders on suppliers. */
  PURCHASE_ORDER: "purchase_order",
  /** Goods Receipt Notes: record material received against issued purchase orders. */
  GOODS_RECEIPT: "goods_receipt",
  /** GRN QC: incoming inspection of goods receipts. */
  GRN_QC: "grn_qc",
  /** Stock Register: QC-accepted stock and material issues. */
  STOCK_REGISTER: "stock_register",
  /** Delivery Challan modules. */
  CUSTOMER_PO: "customer_po",
  PACKING_LIST: "packing_list",
  SALES_DC: "sales_dc",
  PURCHASE_RETURN: "purchase_return",
  CONTRACTOR_DC: "contractor_dc",
  CONTRACTOR_INWARD: "contractor_inward",
  /** General Settings (theme / accent). Stable key — do not rename. */
  SETTINGS: "settings",
  /** Company Profile under Settings. */
  COMPANY: "company",
  PROFILE: "profile",
  SECURITY: "security",
  AUDIT_LOGS: "audit_logs",
} as const;

/**
 * Every master has its own permission module (master_items, master_suppliers, …) so a role can be
 * given access to one master without the others. The Branch master uses the Branches permission.
 */
export type MasterPermissionSlug = Exclude<MasterSlug, "branches" | "companies">;
type Underscored<S extends string> = S extends `${infer A}-${infer B}`
  ? `${A}_${Underscored<B>}`
  : S;
type MasterModuleOf<S extends string> = `master_${Underscored<S>}`;
export type MasterPermissionModule = MasterModuleOf<MasterPermissionSlug>;

export type PermissionModule =
  (typeof PERMISSION_MODULES)[keyof typeof PERMISSION_MODULES] | MasterPermissionModule;

/** Sidebar-aligned groups. The matrix nests catalog modules under these. */
export const PERMISSION_GROUPS = {
  DASHBOARD: "dashboard",
  ADMINISTRATION: "administration",
  // Customers permission module temporarily hidden
  // CUSTOMER_MANAGEMENT: "customer_management",
  MASTERS: "masters",
  CUSTOMER_INDENT: "customer_indent",
  PURCHASE: "purchase",
  DELIVERY_CHALLAN: "delivery_challan",
  SETTINGS: "settings",
} as const;

export type PermissionGroupId = (typeof PERMISSION_GROUPS)[keyof typeof PERMISSION_GROUPS];

export const PERMISSION_GROUP_ORDER = [
  PERMISSION_GROUPS.DASHBOARD,
  PERMISSION_GROUPS.ADMINISTRATION,
  // Customers permission module temporarily hidden
  // PERMISSION_GROUPS.CUSTOMER_MANAGEMENT,
  PERMISSION_GROUPS.MASTERS,
  PERMISSION_GROUPS.CUSTOMER_INDENT,
  PERMISSION_GROUPS.PURCHASE,
  PERMISSION_GROUPS.DELIVERY_CHALLAN,
  PERMISSION_GROUPS.SETTINGS,
] as const satisfies readonly PermissionGroupId[];

export const PERMISSION_GROUP_LABELS: Readonly<Record<PermissionGroupId, string>> = {
  dashboard: "Dashboard",
  administration: "Administration",
  // Customers permission module temporarily hidden
  // customer_management: "Customer Management",
  masters: "Masters",
  customer_indent: "Customer Indent",
  purchase: "Purchase",
  delivery_challan: "Delivery Challan",
  settings: "Settings",
};

export const PERMISSION_ACTIONS = {
  VIEW: "view",
  CREATE: "create",
  EDIT: "edit",
  DELETE: "delete",
  APPROVE: "approve",
  EXPORT: "export",
  PRINT: "print",
} as const;

export type PermissionAction = (typeof PERMISSION_ACTIONS)[keyof typeof PERMISSION_ACTIONS];

export function buildPermissionKey<M extends PermissionModule, A extends PermissionAction>(
  module: M,
  action: A,
): `${M}${typeof PERMISSION_KEY_SEPARATOR}${A}` {
  return `${module}${PERMISSION_KEY_SEPARATOR}${action}`;
}

export function parsePermissionKey(key: string): { module: string; action: string } | null {
  const [module, action, ...rest] = key.split(PERMISSION_KEY_SEPARATOR);
  if (!module || !action || rest.length > 0) {
    return null;
  }
  return { module, action };
}

/** Number Settings is only viewed and edited; the other masters also create and delete. */
type MasterActionOf<S extends string> = S extends "number-settings"
  ? "view" | "edit"
  : "view" | "create" | "edit" | "delete";

type MasterPermissionMap = {
  [S in MasterPermissionSlug]: {
    [
      A in MasterActionOf<S> as Uppercase<A>
    ]: `${MasterModuleOf<S>}${typeof PERMISSION_KEY_SEPARATOR}${A}`;
  };
};

/** Masters in menu order, without Branch (which has its own permission). */
const MASTER_PERMISSION_SLUGS: readonly MasterPermissionSlug[] = MASTER_GROUPS.flatMap(
  ([, slugs]) => slugs,
).filter((slug): slug is MasterPermissionSlug => slug !== "branches");

export const masterModule = (slug: MasterPermissionSlug): MasterPermissionModule =>
  `master_${slug.replaceAll("-", "_")}` as MasterPermissionModule;

const masterActions = (slug: MasterPermissionSlug): readonly PermissionAction[] =>
  slug === "number-settings"
    ? [PERMISSION_ACTIONS.VIEW, PERMISSION_ACTIONS.EDIT]
    : [
        PERMISSION_ACTIONS.VIEW,
        PERMISSION_ACTIONS.CREATE,
        PERMISSION_ACTIONS.EDIT,
        PERMISSION_ACTIONS.DELETE,
      ];

const MASTER_PERMISSIONS = Object.fromEntries(
  MASTER_PERMISSION_SLUGS.map((slug) => [
    slug,
    Object.fromEntries(
      masterActions(slug).map((action) => [
        action.toUpperCase(),
        `${masterModule(slug)}${PERMISSION_KEY_SEPARATOR}${action}`,
      ]),
    ),
  ]),
) as unknown as MasterPermissionMap;

/** Typed references used by guards and pages: PERMISSIONS.USERS.CREATE */
export const PERMISSIONS = {
  DASHBOARD: {
    VIEW: buildPermissionKey(PERMISSION_MODULES.DASHBOARD, PERMISSION_ACTIONS.VIEW),
  },
  USERS: {
    VIEW: buildPermissionKey(PERMISSION_MODULES.USERS, PERMISSION_ACTIONS.VIEW),
    CREATE: buildPermissionKey(PERMISSION_MODULES.USERS, PERMISSION_ACTIONS.CREATE),
    EDIT: buildPermissionKey(PERMISSION_MODULES.USERS, PERMISSION_ACTIONS.EDIT),
    DELETE: buildPermissionKey(PERMISSION_MODULES.USERS, PERMISSION_ACTIONS.DELETE),
    EXPORT: buildPermissionKey(PERMISSION_MODULES.USERS, PERMISSION_ACTIONS.EXPORT),
  },
  ROLES: {
    VIEW: buildPermissionKey(PERMISSION_MODULES.ROLES, PERMISSION_ACTIONS.VIEW),
    CREATE: buildPermissionKey(PERMISSION_MODULES.ROLES, PERMISSION_ACTIONS.CREATE),
    EDIT: buildPermissionKey(PERMISSION_MODULES.ROLES, PERMISSION_ACTIONS.EDIT),
    DELETE: buildPermissionKey(PERMISSION_MODULES.ROLES, PERMISSION_ACTIONS.DELETE),
  },
  ROLE_PERMISSIONS: {
    VIEW: buildPermissionKey(PERMISSION_MODULES.ROLE_PERMISSIONS, PERMISSION_ACTIONS.VIEW),
    EDIT: buildPermissionKey(PERMISSION_MODULES.ROLE_PERMISSIONS, PERMISSION_ACTIONS.EDIT),
  },
  BRANCHES: {
    VIEW: buildPermissionKey(PERMISSION_MODULES.BRANCHES, PERMISSION_ACTIONS.VIEW),
    CREATE: buildPermissionKey(PERMISSION_MODULES.BRANCHES, PERMISSION_ACTIONS.CREATE),
    EDIT: buildPermissionKey(PERMISSION_MODULES.BRANCHES, PERMISSION_ACTIONS.EDIT),
    DELETE: buildPermissionKey(PERMISSION_MODULES.BRANCHES, PERMISSION_ACTIONS.DELETE),
    EXPORT: buildPermissionKey(PERMISSION_MODULES.BRANCHES, PERMISSION_ACTIONS.EXPORT),
  },
  // Customers permission module temporarily hidden
  // CUSTOMERS: {
  //   VIEW: buildPermissionKey(PERMISSION_MODULES.CUSTOMERS, PERMISSION_ACTIONS.VIEW),
  //   CREATE: buildPermissionKey(PERMISSION_MODULES.CUSTOMERS, PERMISSION_ACTIONS.CREATE),
  //   EDIT: buildPermissionKey(PERMISSION_MODULES.CUSTOMERS, PERMISSION_ACTIONS.EDIT),
  //   DELETE: buildPermissionKey(PERMISSION_MODULES.CUSTOMERS, PERMISSION_ACTIONS.DELETE),
  //   EXPORT: buildPermissionKey(PERMISSION_MODULES.CUSTOMERS, PERMISSION_ACTIONS.EXPORT),
  // },
  /** One entry per master, e.g. PERMISSIONS.MASTER.items.EDIT. */
  MASTER: MASTER_PERMISSIONS,
  CUSTOMER_INDENT: {
    VIEW: buildPermissionKey(PERMISSION_MODULES.CUSTOMER_INDENT, PERMISSION_ACTIONS.VIEW),
    CREATE: buildPermissionKey(PERMISSION_MODULES.CUSTOMER_INDENT, PERMISSION_ACTIONS.CREATE),
    EDIT: buildPermissionKey(PERMISSION_MODULES.CUSTOMER_INDENT, PERMISSION_ACTIONS.EDIT),
    DELETE: buildPermissionKey(PERMISSION_MODULES.CUSTOMER_INDENT, PERMISSION_ACTIONS.DELETE),
  },
  PURCHASE_ORDER: {
    VIEW: buildPermissionKey(PERMISSION_MODULES.PURCHASE_ORDER, PERMISSION_ACTIONS.VIEW),
    CREATE: buildPermissionKey(PERMISSION_MODULES.PURCHASE_ORDER, PERMISSION_ACTIONS.CREATE),
    EDIT: buildPermissionKey(PERMISSION_MODULES.PURCHASE_ORDER, PERMISSION_ACTIONS.EDIT),
    APPROVE: buildPermissionKey(PERMISSION_MODULES.PURCHASE_ORDER, PERMISSION_ACTIONS.APPROVE),
    EXPORT: buildPermissionKey(PERMISSION_MODULES.PURCHASE_ORDER, PERMISSION_ACTIONS.EXPORT),
  },
  GOODS_RECEIPT: {
    VIEW: buildPermissionKey(PERMISSION_MODULES.GOODS_RECEIPT, PERMISSION_ACTIONS.VIEW),
    CREATE: buildPermissionKey(PERMISSION_MODULES.GOODS_RECEIPT, PERMISSION_ACTIONS.CREATE),
    EDIT: buildPermissionKey(PERMISSION_MODULES.GOODS_RECEIPT, PERMISSION_ACTIONS.EDIT),
    EXPORT: buildPermissionKey(PERMISSION_MODULES.GOODS_RECEIPT, PERMISSION_ACTIONS.EXPORT),
  },
  GRN_QC: {
    VIEW: buildPermissionKey(PERMISSION_MODULES.GRN_QC, PERMISSION_ACTIONS.VIEW),
    /** Enter inspection results: approve or reject a receipt. */
    CREATE: buildPermissionKey(PERMISSION_MODULES.GRN_QC, PERMISSION_ACTIONS.CREATE),
    EXPORT: buildPermissionKey(PERMISSION_MODULES.GRN_QC, PERMISSION_ACTIONS.EXPORT),
  },
  STOCK_REGISTER: {
    VIEW: buildPermissionKey(PERMISSION_MODULES.STOCK_REGISTER, PERMISSION_ACTIONS.VIEW),
    /** Record a material issue (stock out). */
    CREATE: buildPermissionKey(PERMISSION_MODULES.STOCK_REGISTER, PERMISSION_ACTIONS.CREATE),
    EXPORT: buildPermissionKey(PERMISSION_MODULES.STOCK_REGISTER, PERMISSION_ACTIONS.EXPORT),
  },
  SALES_DC: {
    VIEW: buildPermissionKey(PERMISSION_MODULES.SALES_DC, PERMISSION_ACTIONS.VIEW),
    CREATE: buildPermissionKey(PERMISSION_MODULES.SALES_DC, PERMISSION_ACTIONS.CREATE),
    EDIT: buildPermissionKey(PERMISSION_MODULES.SALES_DC, PERMISSION_ACTIONS.EDIT),
    EXPORT: buildPermissionKey(PERMISSION_MODULES.SALES_DC, PERMISSION_ACTIONS.EXPORT),
  },
  PURCHASE_RETURN: {
    VIEW: buildPermissionKey(PERMISSION_MODULES.PURCHASE_RETURN, PERMISSION_ACTIONS.VIEW),
    CREATE: buildPermissionKey(PERMISSION_MODULES.PURCHASE_RETURN, PERMISSION_ACTIONS.CREATE),
    EDIT: buildPermissionKey(PERMISSION_MODULES.PURCHASE_RETURN, PERMISSION_ACTIONS.EDIT),
    EXPORT: buildPermissionKey(PERMISSION_MODULES.PURCHASE_RETURN, PERMISSION_ACTIONS.EXPORT),
  },
  CONTRACTOR_DC: {
    VIEW: buildPermissionKey(PERMISSION_MODULES.CONTRACTOR_DC, PERMISSION_ACTIONS.VIEW),
    CREATE: buildPermissionKey(PERMISSION_MODULES.CONTRACTOR_DC, PERMISSION_ACTIONS.CREATE),
    EDIT: buildPermissionKey(PERMISSION_MODULES.CONTRACTOR_DC, PERMISSION_ACTIONS.EDIT),
    EXPORT: buildPermissionKey(PERMISSION_MODULES.CONTRACTOR_DC, PERMISSION_ACTIONS.EXPORT),
  },
  CONTRACTOR_INWARD: {
    VIEW: buildPermissionKey(PERMISSION_MODULES.CONTRACTOR_INWARD, PERMISSION_ACTIONS.VIEW),
    CREATE: buildPermissionKey(PERMISSION_MODULES.CONTRACTOR_INWARD, PERMISSION_ACTIONS.CREATE),
    EDIT: buildPermissionKey(PERMISSION_MODULES.CONTRACTOR_INWARD, PERMISSION_ACTIONS.EDIT),
    EXPORT: buildPermissionKey(PERMISSION_MODULES.CONTRACTOR_INWARD, PERMISSION_ACTIONS.EXPORT),
  },
  PACKING_LIST: {
    VIEW: buildPermissionKey(PERMISSION_MODULES.PACKING_LIST, PERMISSION_ACTIONS.VIEW),
    CREATE: buildPermissionKey(PERMISSION_MODULES.PACKING_LIST, PERMISSION_ACTIONS.CREATE),
    EDIT: buildPermissionKey(PERMISSION_MODULES.PACKING_LIST, PERMISSION_ACTIONS.EDIT),
    EXPORT: buildPermissionKey(PERMISSION_MODULES.PACKING_LIST, PERMISSION_ACTIONS.EXPORT),
  },
  CUSTOMER_PO: {
    VIEW: buildPermissionKey(PERMISSION_MODULES.CUSTOMER_PO, PERMISSION_ACTIONS.VIEW),
    CREATE: buildPermissionKey(PERMISSION_MODULES.CUSTOMER_PO, PERMISSION_ACTIONS.CREATE),
    EXPORT: buildPermissionKey(PERMISSION_MODULES.CUSTOMER_PO, PERMISSION_ACTIONS.EXPORT),
  },
  SETTINGS: {
    VIEW: buildPermissionKey(PERMISSION_MODULES.SETTINGS, PERMISSION_ACTIONS.VIEW),
    EDIT: buildPermissionKey(PERMISSION_MODULES.SETTINGS, PERMISSION_ACTIONS.EDIT),
  },
  COMPANY: {
    VIEW: buildPermissionKey(PERMISSION_MODULES.COMPANY, PERMISSION_ACTIONS.VIEW),
    EDIT: buildPermissionKey(PERMISSION_MODULES.COMPANY, PERMISSION_ACTIONS.EDIT),
  },
  PROFILE: {
    VIEW: buildPermissionKey(PERMISSION_MODULES.PROFILE, PERMISSION_ACTIONS.VIEW),
    EDIT: buildPermissionKey(PERMISSION_MODULES.PROFILE, PERMISSION_ACTIONS.EDIT),
  },
  SECURITY: {
    VIEW: buildPermissionKey(PERMISSION_MODULES.SECURITY, PERMISSION_ACTIONS.VIEW),
    EDIT: buildPermissionKey(PERMISSION_MODULES.SECURITY, PERMISSION_ACTIONS.EDIT),
  },
  AUDIT_LOGS: {
    VIEW: buildPermissionKey(PERMISSION_MODULES.AUDIT_LOGS, PERMISSION_ACTIONS.VIEW),
  },
} as const;

type ValueOf<T> = T[keyof T];

type StaticPermissionKey = ValueOf<{
  [M in Exclude<keyof typeof PERMISSIONS, "MASTER">]: ValueOf<(typeof PERMISSIONS)[M]>;
}>;
type MasterPermissionKey = ValueOf<{
  [S in MasterPermissionSlug]: ValueOf<MasterPermissionMap[S]>;
}>;

export type PermissionKey = StaticPermissionKey | MasterPermissionKey;

/**
 * The permission that guards `action` on a master. The Branch master follows the Branches
 * permission; Company Profile uses the Settings company permission; every other master has its own.
 * Actions a master does not have (e.g. creating a company) resolve to a key nobody holds except Super Admin.
 */
export function masterPermission(
  slug: MasterSlug,
  action: "view" | "create" | "edit" | "delete",
): PermissionKey {
  if (slug === "branches") return buildPermissionKey(PERMISSION_MODULES.BRANCHES, action);
  if (slug === "companies") {
    return (
      action === "view" || action === "edit"
        ? buildPermissionKey(PERMISSION_MODULES.COMPANY, action)
        : `${PERMISSION_MODULES.COMPANY}${PERMISSION_KEY_SEPARATOR}${action}`
    ) as PermissionKey;
  }
  return `${masterModule(slug)}${PERMISSION_KEY_SEPARATOR}${action}` as PermissionKey;
}

export interface PermissionModuleDefinition {
  /** Stable database key. Never rename without a migration. */
  readonly module: PermissionModule;
  /** Parent group in the Role Permissions matrix, matching the sidebar. */
  readonly group: PermissionGroupId;
  /** Human label shown in the permission matrix. */
  readonly label: string;
  readonly description: string;
  /** Order the module appears in the matrix within its group. */
  readonly order: number;
  readonly actions: readonly PermissionAction[];
}

function actionsFromGroup(group: object): readonly PermissionAction[] {
  const allowed = new Set<string>(Object.values(PERMISSION_ACTIONS));
  return Object.values(group as Record<string, string>).map((key) => {
    const parsed = parsePermissionKey(key);
    if (!parsed || !allowed.has(parsed.action)) {
      throw new Error(`PERMISSIONS contains an invalid key "${key}".`);
    }
    return parsed.action as PermissionAction;
  });
}

export const PERMISSION_CATALOG: readonly PermissionModuleDefinition[] = [
  {
    module: PERMISSION_MODULES.DASHBOARD,
    group: PERMISSION_GROUPS.DASHBOARD,
    label: "Dashboard",
    description: "Access the dashboard and its summary metrics",
    order: 1,
    actions: actionsFromGroup(PERMISSIONS.DASHBOARD),
  },
  {
    module: PERMISSION_MODULES.BRANCHES,
    group: PERMISSION_GROUPS.ADMINISTRATION,
    label: "Branches",
    description: "Manage branch records and their operating status",
    order: 1,
    actions: actionsFromGroup(PERMISSIONS.BRANCHES),
  },
  {
    module: PERMISSION_MODULES.USERS,
    group: PERMISSION_GROUPS.ADMINISTRATION,
    label: "Users",
    description: "Manage user accounts, their branch and role assignments",
    order: 2,
    actions: actionsFromGroup(PERMISSIONS.USERS),
  },
  {
    module: PERMISSION_MODULES.ROLES,
    group: PERMISSION_GROUPS.ADMINISTRATION,
    label: "Roles",
    description: "Manage the role master",
    order: 3,
    actions: actionsFromGroup(PERMISSIONS.ROLES),
  },
  {
    module: PERMISSION_MODULES.ROLE_PERMISSIONS,
    group: PERMISSION_GROUPS.ADMINISTRATION,
    label: "Role Permissions",
    description: "Grant or revoke module permissions for a role",
    order: 4,
    actions: actionsFromGroup(PERMISSIONS.ROLE_PERMISSIONS),
  },
  // Customers permission module temporarily hidden
  // {
  //   module: PERMISSION_MODULES.CUSTOMERS,
  //   group: PERMISSION_GROUPS.CUSTOMER_MANAGEMENT,
  //   label: "Customers",
  //   description: "Manage customer records and their operating status",
  //   order: 1,
  //   actions: actionsFromGroup(PERMISSIONS.CUSTOMERS),
  // },
  {
    module: PERMISSION_MODULES.CUSTOMER_INDENT,
    group: PERMISSION_GROUPS.CUSTOMER_INDENT,
    label: "Customer Indent",
    description:
      "Enter, review, edit and delete draft customer indents (monthly demand and weekly supply)",
    order: 1,
    actions: actionsFromGroup(PERMISSIONS.CUSTOMER_INDENT),
  },
  {
    module: PERMISSION_MODULES.PURCHASE_ORDER,
    group: PERMISSION_GROUPS.PURCHASE,
    label: "Purchase Order",
    description: "Raise, approve, issue and cancel purchase orders on suppliers",
    order: 1,
    actions: actionsFromGroup(PERMISSIONS.PURCHASE_ORDER),
  },
  {
    module: PERMISSION_MODULES.GOODS_RECEIPT,
    group: PERMISSION_GROUPS.PURCHASE,
    label: "Goods Receipt Note",
    description: "Record, edit and print goods receipts against issued purchase orders",
    order: 2,
    actions: actionsFromGroup(PERMISSIONS.GOODS_RECEIPT),
  },
  {
    module: PERMISSION_MODULES.GRN_QC,
    group: PERMISSION_GROUPS.PURCHASE,
    label: "GRN QC",
    description: "Inspect received material and approve or reject it into stock",
    order: 3,
    actions: actionsFromGroup(PERMISSIONS.GRN_QC),
  },
  {
    module: PERMISSION_MODULES.STOCK_REGISTER,
    group: PERMISSION_GROUPS.PURCHASE,
    label: "Stock Register",
    description: "See QC-accepted stock and record material issues",
    order: 4,
    actions: actionsFromGroup(PERMISSIONS.STOCK_REGISTER),
  },
  {
    module: PERMISSION_MODULES.SALES_DC,
    group: PERMISSION_GROUPS.DELIVERY_CHALLAN,
    label: "Sales DC",
    description: "Create delivery challans from packing lists and record delivery",
    order: 1,
    actions: actionsFromGroup(PERMISSIONS.SALES_DC),
  },
  {
    module: PERMISSION_MODULES.PURCHASE_RETURN,
    group: PERMISSION_GROUPS.DELIVERY_CHALLAN,
    label: "Purchase Return DC",
    description: "Return material to suppliers against goods receipts",
    order: 2,
    actions: actionsFromGroup(PERMISSIONS.PURCHASE_RETURN),
  },
  {
    module: PERMISSION_MODULES.CONTRACTOR_DC,
    group: PERMISSION_GROUPS.DELIVERY_CHALLAN,
    label: "Contractor Returnable DC",
    description: "Send raw material to contractors for job work",
    order: 3,
    actions: actionsFromGroup(PERMISSIONS.CONTRACTOR_DC),
  },
  {
    module: PERMISSION_MODULES.CONTRACTOR_INWARD,
    group: PERMISSION_GROUPS.DELIVERY_CHALLAN,
    label: "Contractor Material Inward",
    description: "Receive job work, reconcile material and record QC",
    order: 4,
    actions: actionsFromGroup(PERMISSIONS.CONTRACTOR_INWARD),
  },
  {
    module: PERMISSION_MODULES.PACKING_LIST,
    group: PERMISSION_GROUPS.DELIVERY_CHALLAN,
    label: "Packing List",
    description: "Prepare packing lists and maintain invoice numbers",
    order: 5,
    actions: actionsFromGroup(PERMISSIONS.PACKING_LIST),
  },
  {
    module: PERMISSION_MODULES.CUSTOMER_PO,
    group: PERMISSION_GROUPS.DELIVERY_CHALLAN,
    label: "Customer Purchase Order",
    description: "Maintain customer unit rates by effective date",
    order: 6,
    actions: actionsFromGroup(PERMISSIONS.CUSTOMER_PO),
  },
  {
    module: PERMISSION_MODULES.SETTINGS,
    group: PERMISSION_GROUPS.SETTINGS,
    label: "General Settings",
    description: "Theme and accent colour preferences",
    order: 1,
    actions: actionsFromGroup(PERMISSIONS.SETTINGS),
  },
  {
    module: PERMISSION_MODULES.COMPANY,
    group: PERMISSION_GROUPS.SETTINGS,
    label: "Company Profile",
    description: "Company name, registered address and document-numbering year",
    order: 2,
    actions: actionsFromGroup(PERMISSIONS.COMPANY),
  },
  {
    module: PERMISSION_MODULES.PROFILE,
    group: PERMISSION_GROUPS.SETTINGS,
    label: "Profile",
    description: "Personal profile and account details",
    order: 3,
    actions: actionsFromGroup(PERMISSIONS.PROFILE),
  },
  {
    module: PERMISSION_MODULES.SECURITY,
    group: PERMISSION_GROUPS.SETTINGS,
    label: "Security",
    description: "Organization password policy and inactive accounts (Admin only)",
    order: 4,
    actions: actionsFromGroup(PERMISSIONS.SECURITY),
  },
  {
    module: PERMISSION_MODULES.AUDIT_LOGS,
    group: PERMISSION_GROUPS.SETTINGS,
    label: "Audit Logs",
    description: "Review the audit trail of administrative activity",
    order: 5,
    actions: actionsFromGroup(PERMISSIONS.AUDIT_LOGS),
  },
  // One row per master, so each can be granted on its own.
  ...MASTER_PERMISSION_SLUGS.map((slug, index): PermissionModuleDefinition => ({
    module: masterModule(slug),
    group: PERMISSION_GROUPS.MASTERS,
    label: MASTER_DEFS[slug].title,
    description: `Open and manage the ${MASTER_DEFS[slug].title}`,
    order: index + 1,
    actions: actionsFromGroup(MASTER_PERMISSIONS[slug]),
  })),
];

export interface PermissionCatalogGroup {
  readonly groupId: PermissionGroupId;
  readonly label: string;
  readonly modules: readonly PermissionModuleDefinition[];
}

/** Catalog nested as module → sub-module, in sidebar order. */
export function groupedPermissionCatalog(): readonly PermissionCatalogGroup[] {
  return PERMISSION_GROUP_ORDER.map((groupId) => ({
    groupId,
    label: PERMISSION_GROUP_LABELS[groupId],
    modules: PERMISSION_CATALOG.filter((definition) => definition.group === groupId).sort(
      (left, right) => left.order - right.order,
    ),
  })).filter((group) => group.modules.length > 0);
}

export const PERMISSION_ACTION_LABELS: Readonly<Record<PermissionAction, string>> = {
  view: "View",
  create: "Create",
  edit: "Edit",
  delete: "Delete",
  approve: "Approve",
  export: "Export",
  print: "Print",
};

/** Flattened catalog used by the database seed. */
export const ALL_PERMISSION_KEYS: readonly string[] = PERMISSION_CATALOG.flatMap((definition) =>
  definition.actions.map((action) => buildPermissionKey(definition.module, action)),
);

const PERMISSION_KEY_SET: ReadonlySet<string> = new Set(ALL_PERMISSION_KEYS);

/** True when `value` is a key the catalog (and therefore any guard) recognizes. */
export function isPermissionKey(value: string): value is PermissionKey {
  return PERMISSION_KEY_SET.has(value);
}

/**
 * Guards reference `PERMISSIONS.*` while the matrix and seed render
 * `PERMISSION_CATALOG`. A missing catalog row would mean a typed key no role
 * can be granted — fail at import, not in production.
 */
function typedPermissionKeys(): readonly string[] {
  return Object.entries(PERMISSIONS).flatMap(([name, group]) =>
    name === "MASTER"
      ? Object.values(group).flatMap((perMaster) => Object.values(perMaster as object) as string[])
      : (Object.values(group) as string[]),
  );
}

function assertCatalogMatchesTypedPermissions(): void {
  const typed = new Set(typedPermissionKeys());
  const groups = new Set<string>(PERMISSION_GROUP_ORDER);

  for (const key of typed) {
    if (!PERMISSION_KEY_SET.has(key)) {
      throw new Error(`PERMISSIONS includes "${key}" but PERMISSION_CATALOG does not.`);
    }
  }

  for (const key of ALL_PERMISSION_KEYS) {
    if (!typed.has(key)) {
      throw new Error(`PERMISSION_CATALOG includes "${key}" but PERMISSIONS does not.`);
    }
  }

  for (const definition of PERMISSION_CATALOG) {
    if (!groups.has(definition.group)) {
      throw new Error(
        `PERMISSION_CATALOG module "${definition.module}" uses unknown group "${definition.group}".`,
      );
    }
  }
}

assertCatalogMatchesTypedPermissions();
