import { ROUTES } from "@/constants/routes";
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
    },
  ],
};

// Masters first, then Customer Indent and Purchase, then the remaining ERP menus.
const [MASTERS_GROUP, ...OTHER_ERP_GROUPS] = ERP_GROUPS;

export const NAVIGATION: readonly NavItem[] = [
  { kind: "link", label: "Dashboard", href: ROUTES.DASHBOARD, icon: "dashboard" },
  ...(MASTERS_GROUP ? [MASTERS_GROUP] : []),
  CUSTOMER_INDENT_GROUP,
  PURCHASE_GROUP,
  ...OTHER_ERP_GROUPS,
  {
    kind: "group",
    id: NAV_GROUP_IDS.ADMINISTRATION,
    label: "Administration",
    icon: "administration",
    children: [
      { kind: "link", label: "Users", href: ROUTES.USERS, icon: "users" },
      { kind: "link", label: "Roles", href: ROUTES.ROLES, icon: "roles" },
      {
        kind: "link",
        label: "Role Permissions",
        href: ROUTES.ROLE_PERMISSIONS,
        icon: "permissions",
      },
    ],
  },
  {
    kind: "group",
    id: NAV_GROUP_IDS.SETTINGS,
    label: "Settings",
    icon: "settings",
    children: [
      { kind: "link", label: "General Settings", href: ROUTES.SETTINGS_GENERAL, icon: "settings" },
      { kind: "link", label: "Profile", href: ROUTES.PROFILE, icon: "profile" },
      { kind: "link", label: "Security", href: ROUTES.SETTINGS_SECURITY, icon: "security" },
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
