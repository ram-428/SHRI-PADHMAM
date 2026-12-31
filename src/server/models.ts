import type { PasswordPolicyId } from "@/constants/password-policy";
import type { PackingRow, Recon, SalesLine } from "@/features/delivery-challan/definitions";
import type { StockType } from "@/features/stock-register/definitions";
import type { AuditAction, BranchType, RecordStatus } from "@/constants/status";
import type { NotificationType } from "@/constants/notifications";
import type { GrnLine, GrnTotals } from "@/features/goods-receipts/definitions";
import type { QcAction, QcDecision, QcLine } from "@/features/grn-qc/definitions";
import type {
  PoLine,
  PoContact,
  PoParty,
  PoStatus,
  PoTerm,
  ShipCategory,
} from "@/features/purchase-orders/definitions";

/**
 * MongoDB document shapes. Records reference each other by `publicId` (a random
 * string), so ObjectIds never leave the server and never reach a URL.
 */

export interface OrganizationDoc {
  publicId: string;
  name: string;
  legalName: string | null;
  code: string;
  email: string | null;
  phone: string | null;
  taxId: string | null;
  addressLine: string | null;
  city: string | null;
  state: string | null;
  postalCode: string | null;
  country: string | null;
  logoFileId: string | null;
  status: RecordStatus;
  passwordPolicy: PasswordPolicyId;
  inactivityDeactivateAfterDays: number | null;
  /** Company Profile extras (Indian address + document-numbering year). */
  addressLine2?: string | null;
  district?: string | null;
  yearType?: string;
  startMonth?: string;
  startDay?: string;
  yearLabel?: string;
  /** Set once the prototype master data has been loaded. */
  mastersSeeded?: boolean;
  /** Set once the Equipment Category Master has been filled from the starting list / existing machines. */
  equipmentCategoriesSeeded?: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface BranchDoc {
  publicId: string;
  code: string;
  name: string;
  type: BranchType;
  isHeadOffice: boolean;
  gst: string | null;
  address: string | null;
  email: string | null;
  phone: string | null;
  city: string | null;
  state: string | null;
  /** Branch Master extras: `address` is Address Line 1. */
  address2?: string | null;
  district?: string | null;
  pincode?: string | null;
  country?: string | null;
  bankName?: string | null;
  bankBranch?: string | null;
  holder?: string | null;
  account?: string | null;
  ifsc?: string | null;
  accountType?: string | null;
  status: RecordStatus;
  createdAt: Date;
  updatedAt: Date;
}

export interface RoleDoc {
  publicId: string;
  slug: string;
  name: string;
  description: string | null;
  isSystem: boolean;
  isSuperAdmin: boolean;
  status: RecordStatus;
  permissions: string[];
  createdAt: Date;
  updatedAt: Date;
}

export interface UserDoc {
  publicId: string;
  employeeCode: string;
  firstName: string;
  lastName: string;
  /** Always stored lower-case. */
  email: string;
  phone: string | null;
  joinDate: string | null;
  passwordHash: string;
  mustChangePassword: boolean;
  /** Set while the password is the emailed one-time password. Absent on older accounts. */
  temporaryPasswordExpiresAt?: Date | null;
  status: RecordStatus;
  rolePublicId: string;
  branchPublicId: string;
  /** Other branches the user may switch to in the header. Absent on older accounts. */
  extraBranchPublicIds?: string[];
  avatarFileId: string | null;
  lastLoginAt: Date | null;
  failedLoginCount: number;
  lockedUntil: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface SessionDoc {
  /** SHA-256 of the cookie token; the token itself is never stored. */
  tokenHash: string;
  userPublicId: string;
  ipAddress: string | null;
  createdAt: Date;
  expiresAt: Date;
}

export interface PasswordResetDoc {
  tokenHash: string;
  userPublicId: string;
  createdAt: Date;
  expiresAt: Date;
  usedAt: Date | null;
}

export interface AuditLogDoc {
  action: AuditAction;
  actorPublicId: string | null;
  actorName: string | null;
  actorEmail: string | null;
  entityType: string;
  entityPublicId: string | null;
  summary: string | null;
  ipAddress: string | null;
  /** Branch the action was done in. Absent on entries written before this was kept. */
  branchCode?: string;
  createdAt: Date;
}

export interface NotificationDoc {
  publicId: string;
  userPublicId: string;
  type: NotificationType;
  title: string;
  body: string;
  href: string | null;
  readAt: Date | null;
  createdAt: Date;
}

export type ErpCell = string | number;

/** One ERP screen table (e.g. "monthly-plan:0"): its rows and per-record change log. */
export interface ErpTableDoc {
  key: string;
  /** Branch code the table was saved in; two branches may save the same screen table. */
  branch: string;
  rows: Record<string, ErpCell>[];
  history: Record<string, string[]>;
  /** Incremented on every save; a save based on an older version is rejected. */
  version: number;
  updatedAt: Date;
  updatedBy: string | null;
}

/** Uploaded image (company logo, avatar). Served by /api/files/[id]. */
export interface FileDoc {
  publicId: string;
  contentType: string;
  data: Buffer;
  size: number;
  createdAt: Date;
}

/** A customer indent: monthly demand per SKU and the firm month's weekly supply. */
export interface CustomerIndentDoc {
  publicId: string;
  /** Document number, e.g. HO-CI-26-00001 (branch · CI · numbering year · sequence). */
  no: string;
  branchCode: string;
  year: string;
  seq: number;
  date: string;
  /** Customer Master code. */
  customer: string;
  /** Firm month, "YYYY-MM". */
  month: string;
  status: "Draft" | "Submitted";
  remarks: string;
  rows: { sku: string; past: number; firm: number; f1: number; f2: number; w: number[] }[];
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
  submittedAt: Date | null;
}

/**
 * A purchase order. Names, addresses and prices are copied in when it is saved, so a
 * later change to a master does not rewrite an order already raised.
 */
export interface PurchaseOrderDoc {
  publicId: string;
  /** Document number, e.g. HO-PO-26-00001 (branch · PO · numbering year · sequence). */
  no: string;
  branchCode: string;
  year: string;
  seq: number;
  date: string;
  requisition: string;
  status: PoStatus;
  /** Supplier Master code. */
  supplierId: string;
  shipCategory: ShipCategory;
  issuer: PoParty;
  supplier: PoParty;
  billTo: PoParty;
  shipTo: PoParty;
  lines: PoLine[];
  total: number;
  terms: PoTerm[];
  specification: string;
  despatchMode: string;
  deliveryNote: string;
  /** Name, e-mail and phone of the user who created the order, as they were then. */
  creator?: PoContact;
  history: { action: string; by: string; at: Date; reason: string }[];
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
}

/**
 * A Goods Receipt Note: material received against an issued purchase order. Names and prices are
 * copied from the order, so a later change to a master does not rewrite a receipt already made.
 */
export interface GoodsReceiptDoc {
  publicId: string;
  /** Document number, e.g. HO-GRN-26-00001 (branch · GRN · numbering year · sequence). */
  no: string;
  branchCode: string;
  year: string;
  seq: number;
  date: string;
  supplierId: string;
  supplierName: string;
  poPublicId: string;
  poNo: string;
  poDate: string;
  documentNo: string;
  documentDate: string;
  gateNo: string;
  gateDate: string;
  boxCount: string;
  transporter: string;
  freight: string;
  freightBilled: string;
  freightAmount: number;
  delivery: string;
  collection: number;
  handling: number;
  lrNo: string;
  lrDate: string;
  lrDetails: string;
  purchaseType: string;
  lines: GrnLine[];
  totals: GrnTotals;
  history: { action: string; by: string; at: Date }[];
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
}

/**
 * The incoming inspection of a goods receipt: one document per receipt, written when the QC
 * executive approves or rejects it. A receipt without one is still waiting for inspection.
 */
export interface GrnQcDoc {
  publicId: string;
  branchCode: string;
  /** Public id of the receipt that was inspected (unique: a receipt is inspected once). */
  grnPublicId: string;
  grnNo: string;
  grnDate: string;
  poNo: string;
  supplierName: string;
  action: QcAction;
  decision: QcDecision;
  lines: QcLine[];
  /** Date the inspection was completed (the stock-in date). */
  completedOn: string;
  completedBy: string;
  history: { action: string; by: string; at: Date }[];
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
}

/** Material issued out of stock, taken from one accepted lot. */
export interface StockIssueDoc {
  publicId: string;
  /** Set when a delivery challan made the movement; absent for a manual material issue. */
  source?: StockType;
  /** Document number, e.g. HO-ISS-26-00001. */
  no: string;
  branchCode: string;
  year: string;
  seq: number;
  /** The accepted lot: receipt public id and the line on the order. */
  grnPublicId: string;
  grnNo: string;
  poLine: number;
  item: string;
  name: string;
  uom: string;
  batch: string;
  date: string;
  qty: number;
  value: number;
  /** Production order or other issue reference. */
  ref: string;
  createdBy: string;
  createdByName: string;
  createdAt: Date;
}

/** A record in one of the generic master collections (`master_<slug>`). `id` is the master code. */
export interface MasterDoc {
  id: string;
  active: boolean;
  /** Soft-delete flag. True means the record is hidden everywhere; the document stays in MongoDB. */
  isDeleted?: boolean;
  createdAt: Date;
  updatedAt: Date;
  [field: string]: unknown;
}

/** Fields every delivery challan record has. */
interface ChallanBase {
  publicId: string;
  no: string;
  branchCode: string;
  year: string;
  seq: number;
  createdByName: string;
  createdAt: Date;
}

/** Customer Purchase Order: unit rates from a date. Never changed once saved. */
export interface CustomerPoDoc extends ChallanBase {
  customerId: string;
  customerName: string;
  address: string;
  reference: string;
  effectiveFrom: string;
  revisionOf: string;
  items: { item: string; name: string; uom: string; rate: number }[];
}

export interface PackingListDoc extends Omit<ChallanBase, "createdByName"> {
  date: string;
  customerId: string;
  customerName: string;
  warehouse: string;
  address: string;
  gst: string;
  indentNo: string;
  invoiceNo: string;
  invoiceDate: string;
  /** Transporter Master code; absent on lists made before the master was linked. */
  transporterId?: string;
  transporter: string;
  truck: string;
  driver: string;
  mobile: string;
  rows: PackingRow[];
  updatedAt: Date;
}

export interface SalesDcDoc extends ChallanBase {
  kind: "sales" | "historical";
  date: string;
  customerId: string;
  customerName: string;
  warehouse: string;
  address: string;
  gst: string;
  indentNo: string;
  /** Absent on historical entries (the unique index covers only challans made from a list). */
  packingId?: string;
  packingNo: string;
  transporter: string;
  truck: string;
  invoiceNo: string;
  invoiceDate: string;
  purpose: string;
  lines: SalesLine[];
  status: "Dispatched" | "Delivered" | "Historical";
  deliveredOn: string;
  receiver: string;
  updatedAt: Date;
}

export interface PurchaseReturnDoc extends ChallanBase {
  date: string;
  supplierId: string;
  supplierName: string;
  address: string;
  grnPublicId: string;
  grnNo: string;
  documentNo: string;
  documentDate: string;
  transporter: string;
  truck: string;
  purpose: string;
  remarks: string;
  lines: {
    poLine: number;
    item: string;
    name: string;
    uom: string;
    qty: number;
    fromRejected: number;
    fromStock: number;
  }[];
  status: "Draft" | "Released";
  updatedAt: Date;
}

export interface ContractorDcDoc extends ChallanBase {
  date: string;
  dueDate: string;
  contractorId: string;
  contractorName: string;
  address: string;
  indentNo: string;
  /** Product code and name chosen from the Customer Indent; absent on older challans. */
  productItem?: string;
  productName?: string;
  workOrder: string;
  purpose: string;
  operation: string;
  wastage: number;
  /** Transporter Master code; absent when none was chosen or on older challans. */
  transporterId?: string;
  transporter: string;
  truck: string;
  remarks: string;
  instructions: string;
  lines: { lotId: string; grnNo: string; item: string; name: string; uom: string; qty: number }[];
  output: { item: string; name: string; uom: string; expected: number };
  status: "Draft" | "Dispatched" | "Closed";
  closeNote: string;
  updatedAt: Date;
}

export interface ContractorInwardDoc extends ChallanBase {
  date: string;
  dcPublicId: string;
  dcNo: string;
  contractorName: string;
  contractorDocNo: string;
  contractorDocDate: string;
  receivedQty: number;
  lines: ({ lotId: string } & Recon)[];
  remarks: string;
  status: "Draft" | "QC Pending" | "Completed";
  qc: { accepted: number; scrap: number; note: string; by: string } | null;
  updatedAt: Date;
}
