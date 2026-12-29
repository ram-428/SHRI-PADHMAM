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
  GOODS_RECEIPTS: "/goods-receipts",
  /** One receipt: create, view, edit or print. */
  GOODS_RECEIPT: "/goods-receipts/receipt",
  GRN_QC: "/grn-qc",
  /** The inspection report of one receipt: enter results or view them. */
  GRN_QC_INSPECTION: "/grn-qc/inspection",
  STOCK_REGISTER: "/stock-register",
  ROLES: "/administration/roles",
  AUDIT_TRAIL: "/administration/audit-trail",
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
  "goods-receipts": "Goods Receipt Notes",
  receipt: "Goods Receipt Note",
  "grn-qc": "GRN QC",
  inspection: "Incoming Inspection",
  "stock-register": "Stock Register",
  "delivery-challan": "Delivery Challan",
  sales: "Sales DC",
  "purchase-returns": "Purchase Return DC",
  returnable: "Contractor Returnable DC",
  inward: "Contractor Material Inward",
  "packing-lists": "Packing List",
  "customer-po": "Customer Purchase Order",
  record: "Record",
  settings: "Settings",
  general: "General Settings",
  company: "Company Profile",
  security: "Security",
  profile: "Profile",
  "change-password": "Change Password",
  new: "New",
};
