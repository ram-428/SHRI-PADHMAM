import { PERMISSIONS } from "@/constants/permissions";
import { DATE_PATTERN } from "@/features/customer-indent/definitions";
import { roundQty } from "@/features/goods-receipts/definitions";
import {
  QC_ACTIONS,
  QC_REJECT_REASONS,
  QC_RESULTS,
  QC_TEST_SOURCES,
  acceptedValue,
  blankTest,
  defaultTests,
  qcIrNo,
  qcRejected,
  receiptDecision,
  testsOutcome,
  type QcAction,
  type QcLine,
  type QcListItem,
  type QcRights,
  type QcSheet,
  type QcStatus,
  type QcTest,
} from "@/features/grn-qc/definitions";
import { decimalPlaces } from "@/features/masters/definitions";
import { assertPermission, hasPermission } from "@/lib/authorization";
import { NotFoundError, ValidationError } from "@/lib/errors";
import type { ActorContext } from "@/types/session";
import { DEFAULT_TIME_ZONE } from "@/utils/format";

import { audit } from "../audit";
import { getSelectedBranch } from "../branch-context";
import { newPublicId } from "../crypto";
import { db } from "../db";
import { saveFile } from "../files";
import type { GoodsReceiptDoc } from "../models";
import { decimalsOf } from "./goods-receipts";

const text = (v: unknown) => String(v ?? "").trim();
const fail = (message: string): never => {
  throw new ValidationError(message, { fieldErrors: [{ field: "root", message }] });
};
const todayIso = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: DEFAULT_TIME_ZONE }).format(new Date());
const actorName = (actor: ActorContext) => `${actor.user.firstName} ${actor.user.lastName}`.trim();
const validDate = (v: string) => DATE_PATTERN.test(v) && !Number.isNaN(Date.parse(v));
const MAX_QTY = 1e9;

export function qcRights(actor: ActorContext): QcRights {
  return {
    enter: hasPermission(actor, PERMISSIONS.GRN_QC.CREATE),
    export: hasPermission(actor, PERMISSIONS.GRN_QC.EXPORT),
  };
}

// ---------------------------------------------------------------- reads

/** Every receipt of the selected branch with its inspection status, newest first. */
export async function listGrnQc(actor: ActorContext): Promise<QcListItem[]> {
  assertPermission(actor, PERMISSIONS.GRN_QC.VIEW);
  const branch = await getSelectedBranch(actor);
  const col = await db();
  const [receipts, inspections] = await Promise.all([
    col.goodsReceipts.find({ branchCode: branch.code }).sort({ createdAt: -1, seq: -1 }).toArray(),
    col.grnQc
      .find({ branchCode: branch.code })
      .project<{ grnPublicId: string; decision: QcStatus }>({ grnPublicId: 1, decision: 1 })
      .toArray(),
  ]);
  const decided = new Map(inspections.map((q) => [q.grnPublicId, q.decision]));
  return receipts.map((r) => ({
    publicId: r.publicId,
    no: r.no,
    date: r.date,
    poNo: r.poNo,
    supplierName: r.supplierName,
    items: r.lines.map((l) => l.name),
    status: decided.get(r.publicId) ?? "Pending",
  }));
}

async function findReceipt(branchCode: string, publicId: string): Promise<GoodsReceiptDoc> {
  const doc = await (await db()).goodsReceipts.findOne({ publicId, branchCode });
  if (!doc) throw new NotFoundError();
  return doc;
}

/** The inspection report of a receipt: blank lines while pending, what was recorded afterwards. */
export async function getQcSheet(actor: ActorContext, grnPublicId: string): Promise<QcSheet> {
  assertPermission(actor, PERMISSIONS.GRN_QC.VIEW);
  const branch = await getSelectedBranch(actor);
  const [grn, qc, decimals] = await Promise.all([
    findReceipt(branch.code, grnPublicId),
    (await db()).grnQc.findOne({ grnPublicId }),
    decimalsOf(branch.code),
  ]);
  const saved = new Map((qc?.lines ?? []).map((l) => [l.poLine, l]));
  // Only the characteristics mapped to each item are offered as tests for that item.
  const mappings = await (await db())
    .master("item-characteristics")
    .find({ branch: branch.code, item: { $in: grn.lines.map((l) => l.item) }, isDeleted: { $ne: true } })
    .toArray();
  const specsOf = new Map(
    mappings.map((m) => [
      String(m.item),
      ((m.specifications ?? []) as { characteristicId: string; characteristic: string; standard: string }[]).map(
        (r) => ({ characteristicId: r.characteristicId, characteristic: r.characteristic, standard: r.standard }),
      ),
    ]),
  );
  return {
    publicId: grn.publicId,
    no: grn.no,
    date: grn.date,
    poNo: grn.poNo,
    supplierName: grn.supplierName,
    documentNo: grn.documentNo,
    documentDate: grn.documentDate,
    status: qc?.decision ?? "Pending",
    completedOn: qc?.completedOn ?? "",
    completedBy: qc?.completedBy ?? "",
    lines: grn.lines.map((l, i) => {
      const done = saved.get(l.poLine);
      return {
        poLine: l.poLine,
        item: l.item,
        name: l.name,
        uom: l.uom,
        delivery: l.delivery,
        ordered: l.ordered,
        received: l.received,
        batch: l.batch,
        mfg: l.mfg,
        expiry: l.expiry,
        decimals: decimals(l.uom),
        specs: specsOf.get(l.item) ?? [],
        irNo: done?.irNo ?? qcIrNo(grn.no, i),
        testingDate: done?.testingDate ?? "",
        samplesChecked: done?.samplesChecked ?? "",
        tests: done
          ? done.tests.map((t) => ({ ...t }))
          : specsOf.get(l.item)?.length
            ? [blankTest()]
            : defaultTests(),
        remarks: done?.remarks ?? "",
        testedBy: done?.testedBy ?? "",
        approvedBy: done?.approvedBy ?? "",
        accepted: done ? done.accepted : null,
        rejected: done ? done.rejected : null,
        reason: done?.reason ?? "",
        certificateId: done?.certificateId ?? "",
        certificateName: done?.certificateName ?? "",
        coaRequired: grn.coaEnclosed === "Yes",
        value: done?.value ?? 0,
      };
    }),
    history: (qc?.history ?? []).map((h) => ({ action: h.action, by: h.by, at: h.at.toISOString() })),
  };
}

// ---------------------------------------------------------------- save

export interface QcLineInput {
  poLine: number;
  testingDate: string;
  samplesChecked: string;
  tests: QcTest[];
  remarks: string;
  testedBy: string;
  approvedBy: string;
  accepted: number;
  reason: string;
  certificateId: string;
  certificateName: string;
}

const CERTIFICATE_TYPES = ["application/pdf", "image/png", "image/jpeg"];
const CERTIFICATE_MAX_BYTES = 5 * 1024 * 1024;

/** Stores an attached COI/COA report after checking its type and size. */
export async function uploadQcCertificate(actor: ActorContext, file: File): Promise<{ id: string; name: string }> {
  assertPermission(actor, PERMISSIONS.GRN_QC.CREATE);
  if (!CERTIFICATE_TYPES.includes(file.type)) fail("Attach a PDF, PNG or JPG file.");
  if (file.size === 0) fail("The file is empty.");
  if (file.size > CERTIFICATE_MAX_BYTES) fail("The file must be 5 MB or smaller.");
  return { id: await saveFile(file), name: file.name.slice(0, 200) };
}

export interface SaveQcInput {
  grnPublicId: string;
  action: QcAction;
  lines: QcLineInput[];
}

/**
 * Records the inspection of a receipt: the tests of every line and how much of it goes to stock.
 * A receipt is inspected once; its stock-in is the accepted quantity at landed cost.
 */
export async function saveGrnQc(actor: ActorContext, input: SaveQcInput): Promise<{ publicId: string }> {
  assertPermission(actor, PERMISSIONS.GRN_QC.CREATE);
  if (!QC_ACTIONS.includes(input.action)) fail("Choose Approve or Reject.");
  const branch = await getSelectedBranch(actor);
  const col = await db();
  const grn = await findReceipt(branch.code, input.grnPublicId);
  if (await col.grnQc.countDocuments({ grnPublicId: grn.publicId }))
    fail("This receipt has already been inspected.");
  const decimals = await decimalsOf(branch.code);

  if (input.lines.length !== grn.lines.length)
    fail("Enter the inspection of every item on the receipt.");
  const today = todayIso();

  const lines: QcLine[] = grn.lines.map((g, i) => {
    const l = input.lines.find((x) => x.poLine === g.poLine);
    const who = g.name;
    if (!l) return fail(`${who}: the inspection is missing.`);

    const testingDate = text(l.testingDate);
    if (!validDate(testingDate) || testingDate < grn.date || testingDate > today)
      fail(`${who}: the testing date must be on or after the receipt date and not in the future.`);
    const samplesChecked = text(l.samplesChecked);
    if (!samplesChecked) fail(`${who}: enter the number of samples checked.`);
    if (samplesChecked.length > 80) fail(`${who}: the number of samples is too long.`);

    if (!l.tests.length) fail(`${who}: add at least one test.`);
    const tests: QcTest[] = l.tests.map((t, n) => {
      const test = {
        name: text(t.name),
        specification: text(t.specification),
        method: text(t.method),
        observation: text(t.observation),
        source: t.source,
        result: t.result,
      };
      if (!test.name) fail(`${who}: test ${n + 1} needs a name.`);
      if (!test.method || !test.observation || !QC_RESULTS.includes(test.result as "Pass"))
        fail(`${who}: complete the method, observation and result of "${test.name}".`);
      if (!(QC_TEST_SOURCES as readonly string[]).includes(test.source))
        fail(`${who}: choose where the result of "${test.name}" comes from.`);
      if (test.name.length > 120 || test.specification.length > 300 || test.method.length > 150 || test.observation.length > 500)
        fail(`${who}: a test entry is too long.`);
      return test;
    });

    const certificateId = text(l.certificateId);
    if (grn.coaEnclosed === "Yes" && !certificateId) fail(`${who}: attach the COI/COA report.`);
    const certificateName = certificateId ? text(l.certificateName) : "";

    const remarks = text(l.remarks);
    const testedBy = text(l.testedBy);
    const approvedBy = text(l.approvedBy);
    if (!remarks) fail(`${who}: enter the inspection remarks.`);
    if (remarks.length > 500) fail(`${who}: the remarks are too long.`);
    if (!testedBy || !approvedBy) fail(`${who}: enter the QC tester and the QA approver.`);
    if (testedBy.length > 120 || approvedBy.length > 120) fail(`${who}: a name is too long.`);

    const accepted = l.accepted;
    if (!Number.isFinite(accepted) || accepted < 0 || accepted > g.received || accepted > MAX_QTY)
      fail(`${who}: the accepted quantity must be between 0 and ${g.received} ${g.uom}.`);
    const places = decimals(g.uom);
    if (decimalPlaces(accepted) > places)
      fail(places === 0 ? `${who}: ${g.uom} takes whole numbers only.` : `${who}: ${g.uom} allows up to ${places} decimal places.`);
    const rejected = qcRejected(g.received, accepted);
    if (rejected > 0 && !(QC_REJECT_REASONS as readonly string[]).includes(l.reason))
      fail(`${who}: select the reason for the rejected quantity.`);
    if (accepted > 0 && testsOutcome(tests) !== "Pass")
      fail(`${who}: every test must pass for material that is accepted. Accept 0 and reject the full quantity for a failed material.`);
    if (input.action === "Reject" && accepted !== 0)
      fail(`${who}: Reject needs accepted quantity 0 and the full quantity rejected.`);

    return {
      poLine: g.poLine,
      item: g.item,
      name: g.name,
      uom: g.uom,
      delivery: g.delivery,
      ordered: g.ordered,
      received: g.received,
      batch: g.batch,
      mfg: g.mfg,
      expiry: g.expiry,
      irNo: qcIrNo(grn.no, i),
      testingDate,
      samplesChecked,
      tests,
      remarks,
      testedBy,
      approvedBy,
      accepted: roundQty(accepted),
      rejected,
      reason: rejected > 0 ? l.reason : "",
      certificateId,
      certificateName,
      value: acceptedValue(g.landed.total, g.received, accepted),
    };
  });
  if (input.action === "Approve" && !lines.some((l) => l.accepted > 0))
    fail("No material is accepted. Use Reject for a fully rejected inspection.");

  const decision = receiptDecision(lines);
  const now = new Date();
  const publicId = newPublicId("qc");
  try {
    await col.grnQc.insertOne({
      publicId,
      branchCode: branch.code,
      grnPublicId: grn.publicId,
      grnNo: grn.no,
      grnDate: grn.date,
      poNo: grn.poNo,
      supplierName: grn.supplierName,
      action: input.action,
      decision,
      lines,
      completedOn: today,
      completedBy: actorName(actor),
      history: [{ action: `Inspection completed: ${decision}`, by: actorName(actor), at: now }],
      createdBy: actor.user.publicId,
      createdAt: now,
      updatedAt: now,
    });
  } catch (error) {
    // Two inspectors saved the same receipt at once.
    if ((error as { code?: number }).code === 11000) return fail("This receipt has already been inspected.");
    throw error;
  }
  await audit(actor, "UPDATE", "GRN QC", publicId, `Inspected ${grn.no}: ${decision.toLowerCase()}`);
  return { publicId: grn.publicId };
}
