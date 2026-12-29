import { PERMISSIONS, masterPermission, type PermissionKey } from "@/constants/permissions";
import { ROUTES } from "@/constants/routes";
import { SECTION_TITLES, sectionHref } from "@/features/delivery-challan/definitions";
import { MENUS, erpHref, screensFor } from "@/features/erp";
import { MASTER_DEFS, MASTER_GROUPS, masterHref } from "@/features/masters/definitions";

/**
 * The sidebar is data, not markup. Icons are referenced by name and resolved by
 * the sidebar so this module stays free of React.
 */
export type NavIconName =
  | "dashboard"
  | "administration"
  | "customer-management"
  | "branches"
  | "audit-logs"
  | "users"
  | "roles"
  | "permissions"
  | "costing"
  | "costing-list"
  | "costing-new"
  | "reengineering"
  | "purchase"
  | "stock"
  | "delivery"
  | "purchase-return"
  | "returnable"
  | "inward"
  | "packing"
  | "masters"
  | "customers"
  | "products"
  | "materials"
  | "suppliers"
  | "parameters"
  | "settings"
  | "general-settings"
  | "company-details"
  | "security"
  | "profile";

export const NAV_GROUP_IDS = {
  ADMINISTRATION: "administration",
  MASTERS: "masters",
  SETTINGS: "settings",
} as const;

export type NavGroupId = string;

export interface NavLeaf {
  readonly kind: "link";
  readonly label: string;
  readonly href: string;
  readonly icon: NavIconName;
  /** Extra path prefixes that keep this item highlighted. */
  readonly matchHrefs?: readonly string[];
  /** Heading shown above this item when it starts a new section of a dropdown. */
  readonly section?: string;
  /** View permission required to show this item. Untagged items stay hidden. */
  readonly permission?: PermissionKey;
}

export interface NavGroup {
  readonly kind: "group";
  readonly id: NavGroupId;
  readonly label: string;
  readonly icon: NavIconName;
  readonly children: readonly NavLeaf[];
}

export type NavItem = NavLeaf | NavGroup;

const ERP_MENU_ICONS: Readonly<Record<string, NavIconName>> = {
  masters: "masters",
  mrp: "costing",
  purchase: "purchase",
  inventory: "stock",
  quality: "security",
  production: "general-settings",
  maintenance: "parameters",
  delivery: "suppliers",
  reports: "audit-logs",
};

const ERP_GROUPS: NavGroup[] = MENUS.map((menu) => ({
  kind: "group",
  id: `erp-${menu.id}`,
  label: menu.label,
  icon: ERP_MENU_ICONS[menu.id] ?? "masters",
  children:
    menu.id === "masters"
      ? // Masters follow the stakeholder prototype (Masters v13), grouped by section.
        MASTER_GROUPS.flatMap(([section, slugs]) =>
          slugs.map((slug, i): NavLeaf => ({
            kind: "link",
            label: MASTER_DEFS[slug].title,
            href: masterHref(slug),
            icon: "costing-list",
            permission: masterPermission(slug, "view"),
            ...(i === 0 ? { section } : {}),
          })),
        )
      : screensFor(menu.id).map((screen) => ({
          kind: "link",
          label: screen.title,
          href: erpHref(screen.slug),
          icon: "costing-list",
        })),
}));

/** Customer Indent menu: Manage Indents only. Indent Entry is reached from it (New Indent / opening an indent), not from the menu. */
const CUSTOMER_INDENT_GROUP: NavGroup = {
  kind: "group",
  id: "customer-indent",
  label: "Customer Indent",
  icon: "customer-management",
  children: [
    {
      kind: "link",
      label: "Manage Indents",
      href: ROUTES.CUSTOMER_INDENT,
      icon: "audit-logs",
      permission: PERMISSIONS.CUSTOMER_INDENT.VIEW,
      matchHrefs: [ROUTES.CUSTOMER_INDENT_ENTRY],
    },
  ],
};

const PURCHASE_GROUP: NavGroup = {
  kind: "group",
  id: "purchase",
  label: "Purchase",
  icon: "purchase",
  children: [
    {
      kind: "link",
      label: "Purchase Orders",
      href: ROUTES.PURCHASE_ORDERS,
      icon: "purchase",
      permission: PERMISSIONS.PURCHASE_ORDER.VIEW,
    },
    {
      kind: "link",
      label: "Goods Receipt Notes",
      href: ROUTES.GOODS_RECEIPTS,
      icon: "stock",
      permission: PERMISSIONS.GOODS_RECEIPT.VIEW,
    },
    {
      kind: "link",
      label: "GRN QC",
      href: ROUTES.GRN_QC,
      icon: "stock",
      permission: PERMISSIONS.GRN_QC.VIEW,
    },
    {
      kind: "link",
      label: "Stock Register",
      href: ROUTES.STOCK_REGISTER,
      icon: "stock",
      permission: PERMISSIONS.STOCK_REGISTER.VIEW,
    },
  ],
};

const DELIVERY_CHALLAN_GROUP: NavGroup = {
  kind: "group",
  id: "delivery-challan",
  label: "Delivery Challan",
  icon: "delivery",
  children: (
    [
      ["sales", "delivery", PERMISSIONS.SALES_DC.VIEW],
      ["purchase-returns", "purchase-return", PERMISSIONS.PURCHASE_RETURN.VIEW],
      ["returnable", "returnable", PERMISSIONS.CONTRACTOR_DC.VIEW],
      ["inward", "inward", PERMISSIONS.CONTRACTOR_INWARD.VIEW],
      ["packing-lists", "packing", PERMISSIONS.PACKING_LIST.VIEW],
      ["customer-po", "audit-logs", PERMISSIONS.CUSTOMER_PO.VIEW],
    ] as const
  ).map(([section, icon, permission]) => ({
    kind: "link",
    label: SECTION_TITLES[section],
    href: sectionHref(section),
    icon,
    permission,
  })),
};

// Masters first, then Customer Indent, Purchase and Delivery Challan, then the remaining ERP menus.
const [MASTERS_GROUP, ...OTHER_ERP_GROUPS] = ERP_GROUPS;

export const NAVIGATION: readonly NavItem[] = [
  {
    kind: "link",
    label: "Dashboard",
    href: ROUTES.DASHBOARD,
    icon: "dashboard",
    permission: PERMISSIONS.DASHBOARD.VIEW,
  },
  ...(MASTERS_GROUP ? [MASTERS_GROUP] : []),
  CUSTOMER_INDENT_GROUP,
  PURCHASE_GROUP,
  DELIVERY_CHALLAN_GROUP,
  ...OTHER_ERP_GROUPS,
  {
    kind: "group",
    id: NAV_GROUP_IDS.ADMINISTRATION,
    label: "Administration",
    icon: "administration",
    children: [
      {
        kind: "link",
        label: "Users",
        href: ROUTES.USERS,
        icon: "users",
        permission: PERMISSIONS.USERS.VIEW,
      },
      {
        kind: "link",
        label: "Roles",
        href: ROUTES.ROLES,
        icon: "roles",
        permission: PERMISSIONS.ROLES.VIEW,
      },
      {
        kind: "link",
        label: "Role Permissions",
        href: ROUTES.ROLE_PERMISSIONS,
        icon: "permissions",
        permission: PERMISSIONS.ROLE_PERMISSIONS.VIEW,
      },
      {
        kind: "link",
        label: "Audit Trail",
        href: ROUTES.AUDIT_TRAIL,
        icon: "audit-logs",
        permission: PERMISSIONS.AUDIT_LOGS.VIEW,
      },
    ],
  },
  {
    kind: "group",
    id: NAV_GROUP_IDS.SETTINGS,
    label: "Settings",
    icon: "settings",
    children: [
      {
        kind: "link",
        label: "General Settings",
        href: ROUTES.SETTINGS_GENERAL,
        icon: "settings",
        permission: PERMISSIONS.SETTINGS.VIEW,
      },
      {
        kind: "link",
        label: "Company Profile",
        href: ROUTES.SETTINGS_COMPANY,
        icon: "company-details",
        permission: PERMISSIONS.COMPANY.VIEW,
      },
      {
        kind: "link",
        label: "Profile",
        href: ROUTES.PROFILE,
        icon: "profile",
        permission: PERMISSIONS.PROFILE.VIEW,
      },
      {
        kind: "link",
        label: "Security",
        href: ROUTES.SETTINGS_SECURITY,
        icon: "security",
        permission: PERMISSIONS.SECURITY.VIEW,
      },
    ],
  },
];

/** Flattened links, including children of groups, in sidebar order. */
export function navigationLeaves(items: readonly NavItem[]): NavLeaf[] {
  const leaves: NavLeaf[] = [];
  for (const item of items) {
    if (item.kind === "link") {
      leaves.push(item);
    } else {
      leaves.push(...item.children);
    }
  }
  return leaves;
}

function leafAllowed(leaf: NavLeaf, can: (permission: PermissionKey) => boolean): boolean {
  return leaf.permission !== undefined && can(leaf.permission);
}

/** Keeps dropdown section headings when the first item of a section is hidden. */
function visibleChildren(
  children: readonly NavLeaf[],
  can: (permission: PermissionKey) => boolean,
): NavLeaf[] {
  const kept: NavLeaf[] = [];
  let section: string | undefined;
  let keptSection: string | undefined;

  for (const child of children) {
    if (child.section) {
      section = child.section;
    }
    if (!leafAllowed(child, can)) {
      continue;
    }
    if (section && section !== keptSection) {
      kept.push({ ...child, section });
      keptSection = section;
    } else if (child.section) {
      const { section: _section, ...rest } = child;
      kept.push(rest);
    } else {
      kept.push(child);
    }
  }

  return kept;
}

/**
 * Menu items the signed-in role may open. Groups with no remaining children
 * are dropped, so unauthorized modules never appear in the header.
 */
export function visibleNavigation(
  items: readonly NavItem[],
  can: (permission: PermissionKey) => boolean,
): NavItem[] {
  const visible: NavItem[] = [];
  for (const item of items) {
    if (item.kind === "link") {
      if (leafAllowed(item, can)) {
        visible.push(item);
      }
      continue;
    }
    const children = visibleChildren(item.children, can);
    if (children.length > 0) {
      visible.push({ ...item, children });
    }
  }
  return visible;
}
