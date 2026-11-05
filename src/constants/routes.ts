export const ROUTES = {
  HOME: "/",

  LOGIN: "/login",
  FORGOT_PASSWORD: "/forgot-password",
  RESET_PASSWORD: "/reset-password",
  VERIFY_TWO_FACTOR: "/verify-2fa",

  DASHBOARD: "/dashboard",

  ADMINISTRATION: "/administration",
  USERS: "/administration/users",
  BRANCHES: "/administration/branches",
  ROLES: "/administration/roles",
  ROLE_PERMISSIONS: "/administration/role-permissions",

  COSTING: "/costing",
  COSTING_NEW: "/costing/new",

  REENGINEERING: "/re-engineering",
  REENGINEERING_NEW: "/re-engineering/new",

  PURCHASE_PLANNING: "/purchase-planning",
  PURCHASE_PLANNING_NEW: "/purchase-planning/new",
  INDENTS: "/purchase-planning/indents",
  STOCK_DATA: "/purchase-planning/stock-data",

  CUSTOMERS: "/masters/customers",
  PRODUCTS: "/masters/products",
  RAW_MATERIALS: "/masters/raw-materials",
  SUPPLIERS: "/masters/suppliers",
  PARAMETERS: "/masters/parameters",
  RATE_HISTORY: "/masters/rate-history",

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
  costing: "Costing",
  "re-engineering": "Quality Re-Engineering",
  "purchase-planning": "Purchase Planning & Indent",
  "stock-data": "Stock Data",
  indents: "Purchase Indents",
  "rate-history": "Paper Rate History",
  masters: "Masters Database",
  customers: "Customer Master",
  products: "Customer SKU Master",
  "raw-materials": "Paper Master & BOM",
  suppliers: "Suppliers & Paper Rates",
  parameters: "Calculation Parameters",
  settings: "Settings",
  general: "General Settings",
  company: "Company Details",
  security: "Security",
  profile: "Profile",
  "change-password": "Change Password",
  new: "New",
};
