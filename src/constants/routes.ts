export const ROUTES = {
  HOME: "/",

  LOGIN: "/login",
  FORGOT_PASSWORD: "/forgot-password",
  RESET_PASSWORD: "/reset-password",
  VERIFY_TWO_FACTOR: "/verify-2fa",

  DASHBOARD: "/dashboard",

  ADMINISTRATION: "/administration",
  USERS: "/administration/users",
  /** Branch Master (Masters › Branch Master). */
  BRANCHES: "/master/branches",
  CUSTOMER_INDENT: "/customer-indent",
  CUSTOMER_INDENT_ENTRY: "/customer-indent/entry",
  PURCHASE_ORDERS: "/purchase-orders",
  /** One order: create, view or edit. */
  PURCHASE_ORDER: "/purchase-orders/order",
  ROLES: "/administration/roles",
  ROLE_PERMISSIONS: "/administration/role-permissions",


  SETTINGS_GENERAL: "/settings/general",
  SETTINGS_COMPANY: "/settings/company",
  SETTINGS_SECURITY: "/settings/security",

  PROFILE: "/profile",
  CHANGE_PASSWORD: "/profile/change-password",
} as const;

export type AppRoute = (typeof ROUTES)[keyof typeof ROUTES];

export const DEFAULT_AUTHENTICATED_ROUTE = ROUTES.DASHBOARD;

export const PUBLIC_ROUTES: readonly string[] = [
  ROUTES.LOGIN,
  ROUTES.FORGOT_PASSWORD,
  ROUTES.RESET_PASSWORD,
  ROUTES.VERIFY_TWO_FACTOR,
];

/** Breadcrumb labels keyed by path segment. */
export const SEGMENT_LABELS: Readonly<Record<string, string>> = {
  dashboard: "Dashboard",
  administration: "Administration",
  users: "Users",
  branches: "Branches",
  roles: "Roles",
  "role-permissions": "Role Permissions",
  master: "Masters",
  "customer-indent": "Customer Indent",
  entry: "Indent Entry",
  "purchase-orders": "Purchase Orders",
  order: "Purchase Order",
  settings: "Settings",
  general: "General Settings",
  company: "Company Profile",
  security: "Security",
  profile: "Profile",
  "change-password": "Change Password",
  new: "New",
};
