import { PERMISSIONS } from "@/constants/permissions";
import { DATE_PATTERN } from "@/features/customer-indent/definitions";
import { CERTIFICATE_OPTIONS, COA_OPTIONS, roundQty } from "@/features/goods-receipts/definitions";
import {
  QC_ACTIONS,
  QC_REJECT_REASONS,
  acceptedValue,
  blankTest,
  defaultTests,
  qcIrNo,
  qcRejected,
  receiptDecision,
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

/** The characteristics and standards mapped to each item (Item Characteristics Mapping). */
async function mappedSpecs(branchCode: string, items: string[]) {
  const mappings = await (await db())
    .master("item-characteristics")
    .find({ branch: branchCode, item: { $in: items }, isDeleted: { $ne: true } })
    .toArray();
  return new Map(
    mappings.map((m) => [
      String(m.item),
      ((m.specifications ?? []) as { characteristicId: string; characteristic: string; standard: string }[]).map(
        (r) => ({ characteristicId: r.characteristicId, characteristic: r.characteristic, standard: r.standard }),
      ),
    ]),
  );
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
  const specsOf = await mappedSpecs(
    branch.code,
    grn.lines.map((l) => l.item),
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
        // The tests of a mapped item are its mapped characteristics and standards, nothing else.
        tests: done
          ? done.tests.map((t) => ({ ...t }))
          : specsOf.get(l.item)?.length
            ? specsOf.get(l.item)!.map((s) => blankTest(s.characteristic, s.standard))
            : defaultTests(),
        remarks: done?.remarks ?? "",
        testedBy: done?.testedBy ?? "",
        approvedBy: done?.approvedBy ?? "",
        accepted: done ? done.accepted : null,
        rejected: done ? done.rejected : null,
        reason: done?.reason ?? "",
        certificateId: done?.certificateId ?? "",
        certificateName: done?.certificateName ?? "",
        coaEnclosed: done?.coaEnclosed ?? "",
        certificate: done?.certificate ?? "",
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
  coaEnclosed: string;
  certificate: string;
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
  const specsOf = await mappedSpecs(
    branch.code,
    grn.lines.map((l) => l.item),
  );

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
    // A mapped item is tested on exactly its mapped characteristics; name and standard come from
    // the master, never from what was sent.
    const mapped = specsOf.get(g.item) ?? [];
    if (mapped.length && l.tests.length !== mapped.length)
      fail(`${who}: enter the observation of every mapped characteristic.`);
    const tests: QcTest[] = l.tests.map((t, n) => {
      const spec = mapped.length ? mapped.find((s) => s.characteristic === text(t.name)) : undefined;
      if (mapped.length && !spec) return fail(`${who}: "${text(t.name)}" is not mapped to this item.`);
      const test = {
        name: spec ? spec.characteristic : text(t.name),
        specification: spec ? spec.standard : text(t.specification),
        method: text(t.method),
        observation: text(t.observation),
      };
      if (!test.name) fail(`${who}: test ${n + 1} needs a name.`);
      if (!test.method || !test.observation)
        fail(`${who}: complete the test method and observation of "${test.name}".`);
      if (test.name.length > 120 || test.specification.length > 300 || test.method.length > 150 || test.observation.length > 500)
        fail(`${who}: a test entry is too long.`);
      return test;
    });
    if (mapped.length && new Set(tests.map((t) => t.name)).size !== tests.length)
      fail(`${who}: each mapped characteristic can be entered once.`);

    const certificateId = text(l.certificateId);
    const coaEnclosed = text(l.coaEnclosed);
    const certificate = text(l.certificate);
    if (coaEnclosed && !(COA_OPTIONS as readonly string[]).includes(coaEnclosed))
      fail(`${who}: choose a valid COI/COA Enclosed option.`);
    if (certificate && !(CERTIFICATE_OPTIONS as readonly string[]).includes(certificate))
      fail(`${who}: choose a valid Test Certificate option.`);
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
      coaEnclosed,
      certificate,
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
