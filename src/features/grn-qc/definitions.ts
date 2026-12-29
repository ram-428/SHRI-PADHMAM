/**
 * GRN QC: the incoming inspection of a goods receipt. Every received line gets an inspection
 * report (tests, remarks, who tested and approved) and a quantity disposition: how much is
 * accepted into stock and how much is rejected. Shared by the server and the screens.
 */

import { roundQty } from "@/features/goods-receipts/definitions";
import { round2 } from "@/features/purchase-orders/definitions";

export const QC_DECISIONS = ["Approved", "Partially Approved", "Rejected"] as const;
export type QcDecision = (typeof QC_DECISIONS)[number];
/** "Pending" until the receipt has been inspected. */
export type QcStatus = "Pending" | QcDecision;
export const QC_STATUSES: readonly QcStatus[] = ["Pending", ...QC_DECISIONS];

export const QC_ACTIONS = ["Approve", "Reject"] as const;
export type QcAction = (typeof QC_ACTIONS)[number];

export const QC_REJECT_REASONS = ["Supplier Wastage", "Scrap Wastage", "Others"] as const;
/**
 * One characteristic checked on an item. For an item with Item Characteristics Mapping the name
 * and the specification come from that master and cannot be changed; only the test method and the
 * observation are entered.
 */
export interface QcTest {
  /** Characteristic (name of the test). */
  name: string;
  /** The item-specific standard of the characteristic. */
  specification: string;
  /** Test method number. */
  method: string;
  /** What was actually observed. */
  observation: string;
}

export const blankTest = (name = "", specification = ""): QcTest => ({
  name,
  specification,
  method: "",
  observation: "",
});
/** The single test of an item that has no characteristics mapped yet. */
export const defaultTests = (): QcTest[] => [
  blankTest("Visual appearance", "As per approved specification"),
];

/** One inspected line of a receipt. */
export interface QcLine {
  /** Position of the schedule line on the order (identifies the receipt line). */
  poLine: number;
  item: string;
  name: string;
  uom: string;
  delivery: string;
  /** Quantity ordered on the line. */
  ordered: number;
  received: number;
  batch: string;
  mfg: string;
  expiry: string;
  /** Inspection report number, e.g. IR-HO-GRN-26-00001-01. */
  irNo: string;
  testingDate: string;
  samplesChecked: string;
  tests: QcTest[];
  remarks: string;
  /** Tested by (QC) and approved by (QA). */
  testedBy: string;
  approvedBy: string;
  /** COI/COA Enclosed and Test Certificate (options as on the receipt); both optional. */
  coaEnclosed: string;
  certificate: string;
  accepted: number;
  rejected: number;
  reason: string;
  /** COI/COA report attached for this item (stored file id and the original file name). */
  certificateId: string;
  certificateName: string;
  /** Landed cost (excl. GST) of the accepted quantity: what goes into the stock value. */
  value: number;
}

export interface QcListItem {
  /** Public id of the receipt the inspection belongs to. */
  publicId: string;
  no: string;
  date: string;
  poNo: string;
  supplierName: string;
  items: string[];
  status: QcStatus;
}

export interface QcRights {
  /** Enter inspection results (approve / reject). */
  enter: boolean;
  export: boolean;
}

/** An inspection line as the screen needs it: the receipt line plus what was entered. */
export interface QcSheetLine extends Omit<QcLine, "accepted" | "rejected" | "value"> {
  /** Characteristics and standards mapped to this item in Item Characteristics Mapping. */
  specs: { characteristicId: string; characteristic: string; standard: string }[];
  /** Decimal places the UOM allows. */
  decimals: number;
  /** null until entered. */
  accepted: number | null;
  rejected: number | null;
  value: number;
}

export interface QcSheet {
  publicId: string;
  no: string;
  date: string;
  poNo: string;
  supplierName: string;
  documentNo: string;
  documentDate: string;
  status: QcStatus;
  completedOn: string;
  completedBy: string;
  lines: QcSheetLine[];
  history: { action: string; by: string; at: string }[];
}

// ---------------------------------------------------------------- rules

/** Rejected quantity is whatever was received and not accepted. */
export const qcRejected = (received: number, accepted: number) => roundQty(received - accepted);

/** What the accepted / rejected split of one line amounts to. */
export function lineDecision(received: number, accepted: number): QcDecision {
  if (accepted >= received) return "Approved";
  return accepted <= 0 ? "Rejected" : "Partially Approved";
}

/** The overall result of a receipt: accepted anywhere → approved (or partly); otherwise rejected. */
export function receiptDecision(lines: readonly Pick<QcLine, "accepted" | "rejected">[]): QcDecision {
  const accepted = lines.some((l) => l.accepted > 0);
  const rejected = lines.some((l) => l.rejected > 0);
  return accepted ? (rejected ? "Partially Approved" : "Approved") : "Rejected";
}

/** Landed cost of the accepted quantity; the whole line cost when everything is accepted. */
export function acceptedValue(lineTotal: number, received: number, accepted: number): number {
  if (accepted <= 0 || received <= 0) return 0;
  return accepted >= received ? lineTotal : round2((lineTotal * accepted) / received);
}

export const qcIrNo = (grnNo: string, index: number) => `IR-${grnNo}-${String(index + 1).padStart(2, "0")}`;

export const QC_TONE: Readonly<Record<QcStatus, "warning" | "success" | "info" | "destructive">> = {
  Pending: "warning",
  Approved: "success",
  "Partially Approved": "info",
  Rejected: "destructive",
};
