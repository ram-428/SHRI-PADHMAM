"use client";

import {
  BuildingIcon,
  CalendarIcon,
  FileTextIcon,
  HashIcon,
  PlusIcon,
  UploadIcon,
  XIcon,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition, type ReactNode } from "react";
import { toast } from "sonner";

import { ViewFields } from "@/components/forms/view-fields";
import { Field, MiniTable, Notice, PageTitle, ReadValue, SelectBox } from "@/components/mfg/kit";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DateInput } from "@/components/ui/date-input";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ROUTES } from "@/constants/routes";
import { grnQty } from "@/features/goods-receipts/definitions";
import { cleanNumber, poDate } from "@/features/purchase-orders/definitions";

import { saveGrnQcAction, uploadQcCertificateAction } from "../actions";
import {
  QC_REJECT_REASONS,
  QC_RESULTS,
  QC_TEST_SOURCES,
  blankTest,
  lineDecision,
  qcRejected,
  testsOutcome,
  type QcAction,
  type QcRights,
  type QcSheet,
  type QcSheetLine,
  type QcTest,
} from "../definitions";
import { QcStatusBadge } from "./qc-status-badge";

interface LineState {
  testingDate: string;
  samplesChecked: string;
  tests: QcTest[];
  remarks: string;
  testedBy: string;
  approvedBy: string;
  accepted: string;
  reason: string;
  certificateId: string;
  certificateName: string;
}

const fromSheet = (l: QcSheetLine, today: string): LineState => ({
  testingDate: l.testingDate || today,
  samplesChecked: l.samplesChecked,
  tests: l.tests.map((t) => ({ ...t })),
  remarks: l.remarks,
  testedBy: l.testedBy,
  approvedBy: l.approvedBy,
  accepted: l.accepted === null ? "" : String(l.accepted),
  reason: l.reason,
  certificateId: l.certificateId,
  certificateName: l.certificateName,
});

/** Accepted quantity as a number, or null when blank or outside 0…received. */
const acceptedOf = (l: QcSheetLine, s: LineState): number | null => {
  if (s.accepted.trim() === "") return null;
  const n = Number(s.accepted);
  return Number.isFinite(n) && n >= 0 && n <= l.received ? n : null;
};

/** First thing wrong with a line for the chosen action, or "". The server checks the same rules. */
function lineProblem(l: QcSheetLine, s: LineState, action: QcAction, grnDate: string, today: string): string {
  const who = l.name;
  if (!s.testingDate || s.testingDate < grnDate || s.testingDate > today)
    return `${who}: the testing date must be on or after the receipt date and not in the future.`;
  if (!s.samplesChecked.trim()) return `${who}: enter the number of samples checked.`;
  if (!s.tests.length) return `${who}: add at least one test.`;
  for (const t of s.tests) {
    if (!t.name.trim()) return `${who}: every test needs a name.`;
    if (!t.method.trim() || !t.observation.trim() || !t.result)
      return `${who}: complete the method, observation and result of "${t.name}".`;
  }
  if (l.coaRequired && !s.certificateId) return `${who}: attach the COI/COA report.`;
  if (!s.remarks.trim()) return `${who}: enter the inspection remarks.`;
  if (!s.testedBy.trim() || !s.approvedBy.trim()) return `${who}: enter the QC tester and the QA approver.`;
  const accepted = acceptedOf(l, s);
  if (accepted === null) return `${who}: the accepted quantity must be between 0 and ${grnQty(l.received)} ${l.uom}.`;
  const rejected = qcRejected(l.received, accepted);
  if (rejected > 0 && !s.reason) return `${who}: select the reason for the rejected quantity.`;
  if (accepted > 0 && testsOutcome(s.tests) !== "Pass")
    return `${who}: every test must pass for material that is accepted. Accept 0 and reject the full quantity for a failed material.`;
  if (action === "Reject" && accepted !== 0)
    return `${who}: Reject needs accepted quantity 0 and the full quantity rejected.`;
  return "";
}

interface QcInspectionProps {
  sheet: QcSheet;
  rights: QcRights;
  today: string;
}

/** The incoming inspection report of a receipt: entry while pending, read-only once decided. */
export function QcInspection({ sheet, rights, today }: QcInspectionProps) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const editable = sheet.status === "Pending" && rights.enter;
  const [lines, setLines] = useState<LineState[]>(() => sheet.lines.map((l) => fromSheet(l, today)));
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const setLine = (i: number, next: Partial<LineState>) => {
    setLines((all) => all.map((s, n) => (n === i ? { ...s, ...next } : s)));
    setDirty(true);
  };
  const setTest = (i: number, j: number, next: Partial<QcTest>) =>
    setLine(i, { tests: lines[i]!.tests.map((t, n) => (n === j ? { ...t, ...next } : t)) });

  const [uploading, setUploading] = useState<number | null>(null);
  const fileInputs = useRef<Record<number, HTMLInputElement | null>>({});
  async function attach(i: number, file: File | undefined) {
    if (!file) return;
    setUploading(i);
    const body = new FormData();
    body.set("file", file);
    const result = await uploadQcCertificateAction(body);
    setUploading(null);
    if (!result.success) {
      const message = result.errors[0]?.message ?? result.message;
      toast.error(message);
      return;
    }
    setLine(i, { certificateId: result.data.id, certificateName: result.data.name });
  }

  function setAccepted(i: number, raw: string) {
    const l = sheet.lines[i]!;
    const accepted = cleanNumber(raw, l.decimals);
    const n = Number(accepted);
    // Nothing is rejected, so no reason is wanted.
    setLine(i, { accepted, ...(accepted !== "" && Number.isFinite(n) && n >= l.received ? { reason: "" } : {}) });
  }

  function decide(action: QcAction) {
    for (const [i, l] of sheet.lines.entries()) {
      const problem = lineProblem(l, lines[i]!, action, sheet.date, today);
      if (problem) {
        setError(problem);
        toast.error(problem);
        return;
      }
    }
    const prompt =
      action === "Approve"
        ? "Approve the entered disposition? Accepted quantities will be released to stock."
        : "Reject the entered material? No quantity will be released to stock.";
    if (!window.confirm(prompt)) return;
    setError(null);
    startTransition(async () => {
      const result = await saveGrnQcAction({
        grnPublicId: sheet.publicId,
        action,
        lines: sheet.lines.map((l, i) => {
          const s = lines[i]!;
          return {
            poLine: l.poLine,
            testingDate: s.testingDate,
            samplesChecked: s.samplesChecked,
            tests: s.tests,
            remarks: s.remarks,
            testedBy: s.testedBy,
            approvedBy: s.approvedBy,
            accepted: Number(s.accepted) || 0,
            reason: Number(s.accepted) >= l.received ? "" : s.reason,
            certificateId: s.certificateId,
            certificateName: s.certificateName,
          };
        }),
      });
      if (!result.success) {
        const message =
          result.errors.find((e) => e.field === "root")?.message ?? result.errors[0]?.message ?? result.message;
        setError(message);
        toast.error(message);
        return;
      }
      toast.success("Inspection saved.");
      setDirty(false);
      router.push(ROUTES.GRN_QC);
      router.refresh();
    });
  }

  function leave() {
    if (dirty && !window.confirm("Discard the entered inspection results?")) return;
    router.push(ROUTES.GRN_QC);
  }

  const decided = sheet.status !== "Pending";

  return (
    <div className="space-y-5">
      <PageTitle
        title={editable ? "GRN QC — Enter Inspection Results" : "GRN QC — Incoming Inspection Report"}
        description={`${sheet.no} · ${poDate(sheet.date)}`}
        back={{ href: ROUTES.GRN_QC, label: "GRN QC" }}
      />
      {error ? <Notice tone="destructive">{error}</Notice> : null}
      {editable ? (
        <Notice tone="info">
          Receipt details are filled in from the GRN. Enter the tests, remarks, tester and approver of each
          item, then how much is accepted.
        </Notice>
      ) : decided ? (
        <Notice tone="info">
          Inspection {sheet.status.toLowerCase()} on {poDate(sheet.completedOn)} by {sheet.completedBy}. The
          saved results cannot be changed.
        </Notice>
      ) : (
        <Notice tone="warning">This receipt has not been inspected yet.</Notice>
      )}

      <Card className="space-y-4 p-4 sm:p-5">
        <ViewFields
          columns={3}
          items={[
            { label: "GRN No.", value: sheet.no, icon: HashIcon },
            { label: "PO No.", value: sheet.poNo, icon: HashIcon },
            { label: "Supplier", value: sheet.supplierName, icon: BuildingIcon },
            { label: "DC / Invoice No.", value: sheet.documentNo, icon: FileTextIcon },
            { label: "DC / Invoice Date", value: poDate(sheet.documentDate), icon: CalendarIcon },
          ]}
        />
        <div className="flex items-center gap-2 text-sm">
          <span className="text-muted-foreground">QC status</span>
          <QcStatusBadge status={sheet.status} />
        </div>
      </Card>

      {sheet.lines.map((l, i) => {
        const s = lines[i]!;
        const accepted = acceptedOf(l, s);
        const outcome = testsOutcome(s.tests);
        return (
          <Card key={l.poLine} className="space-y-4 p-4 sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="text-muted-foreground text-[11px] font-semibold tracking-wide uppercase">
                  Incoming Inspection Report
                </p>
                <h2 className="text-base font-semibold">
                  {l.name} <span className="text-muted-foreground text-sm font-normal">({l.item})</span>
                </h2>
              </div>
              <div className="text-right text-sm">
                <span className="text-muted-foreground text-xs">IR No. </span>
                <span className="font-semibold tabular-nums">{l.irNo}</span>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <ReadValue label="Received Date" value={poDate(sheet.date)} />
              <ReadValue label="Received Qty" value={grnQty(l.received)} unit={l.uom} />
              <ReadValue label="Lot No. / GRN No." value={sheet.no} />
              <ReadValue label="Batch No." value={l.batch || "—"} />
              <ReadValue label="Manufacturing Date" value={poDate(l.mfg) || "—"} />
              <ReadValue label="Expiry Date" value={poDate(l.expiry) || "—"} />
              {editable ? (
                <>
                  <Field label="Testing Date" required>
                    <DateInput
                      value={s.testingDate}
                      aria-label={`Testing date ${i + 1}`}
                      onChange={(iso) => setLine(i, { testingDate: iso })}
                    />
                  </Field>
                  <Field label="No. of Samples Checked" required>
                    <Input
                      aria-label={`Samples checked ${i + 1}`}
                      maxLength={80}
                      placeholder="e.g. 5 pcs / 100 ml"
                      value={s.samplesChecked}
                      onChange={(e) => setLine(i, { samplesChecked: e.target.value })}
                    />
                  </Field>
                </>
              ) : (
                <>
                  <ReadValue label="Testing Date" value={poDate(s.testingDate) || "Not recorded"} />
                  <ReadValue label="No. of Samples Checked" value={s.samplesChecked || "Not recorded"} />
                </>
              )}
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold">Tests</h3>
                {editable ? (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setLine(i, { tests: [...s.tests, blankTest()] })}
                  >
                    <PlusIcon className="size-4" aria-hidden="true" />
                    Add Test
                  </Button>
                ) : null}
              </div>
              <MiniTable
                head={[
                  { label: "S.No." },
                  { label: "Name of Test *" },
                  { label: "Specification" },
                  { label: "Test Method No. *" },
                  { label: "Observation *" },
                  { label: "Result *" },
                ]}
              >
                {s.tests.map((t, j) => (
                  <tr key={j} className="align-top">
                    <td className="tabular-nums">{j + 1}</td>
                    {editable ? (
                      <>
                        <td className="min-w-44">
                          {l.specs.length ? (
                            <SelectBox
                              aria-label={`Test name ${i + 1}.${j + 1}`}
                              className="h-8 text-xs"
                              value={t.name}
                              onChange={(e) =>
                                setTest(i, j, {
                                  name: e.target.value,
                                  specification: l.specs.find((x) => x.characteristic === e.target.value)?.standard ?? "",
                                })
                              }
                            >
                              <option value="">Select characteristic</option>
                              {t.name && !l.specs.some((x) => x.characteristic === t.name) ? (
                                <option value={t.name}>{t.name}</option>
                              ) : null}
                              {l.specs
                                .filter(
                                  (x) =>
                                    x.characteristic === t.name ||
                                    !s.tests.some((o, n) => n !== j && o.name === x.characteristic),
                                )
                                .map((x) => (
                                  <option key={x.characteristicId} value={x.characteristic}>
                                    {x.characteristic}
                                  </option>
                                ))}
                            </SelectBox>
                          ) : (
                            <Input
                              aria-label={`Test name ${i + 1}.${j + 1}`}
                              maxLength={120}
                              value={t.name}
                              onChange={(e) => setTest(i, j, { name: e.target.value })}
                            />
                          )}
                        </td>
                        <td className="min-w-52">
                          {l.specs.length ? (
                            <SelectBox
                              aria-label={`Test specification ${i + 1}.${j + 1}`}
                              className="h-8 text-xs"
                              disabled={!t.name}
                              value={t.specification}
                              onChange={(e) => setTest(i, j, { specification: e.target.value })}
                            >
                              <option value="">Select specification</option>
                              {t.specification &&
                              l.specs.find((x) => x.characteristic === t.name)?.standard !== t.specification ? (
                                <option value={t.specification}>{t.specification}</option>
                              ) : null}
                              {l.specs
                                .filter((x) => x.characteristic === t.name)
                                .map((x) => (
                                  <option key={x.characteristicId} value={x.standard}>
                                    {x.standard}
                                  </option>
                                ))}
                            </SelectBox>
                          ) : (
                            <Input
                              aria-label={`Test specification ${i + 1}.${j + 1}`}
                              maxLength={300}
                              value={t.specification}
                              onChange={(e) => setTest(i, j, { specification: e.target.value })}
                            />
                          )}
                        </td>
                        <td>
                          <div className="flex items-start gap-1.5">
                            <Input
                              className="h-8 w-36 text-xs"
                              aria-label={`Test method ${i + 1}.${j + 1}`}
                              maxLength={150}
                              placeholder="Test method no."
                              value={t.method}
                              onChange={(e) => setTest(i, j, { method: e.target.value })}
                            />
                            <SelectBox
                              aria-label={`Test source ${i + 1}.${j + 1}`}
                              className="h-8 w-44 text-xs"
                              value={t.source}
                              onChange={(e) => setTest(i, j, { source: e.target.value })}
                            >
                              {QC_TEST_SOURCES.map((o) => (
                                <option key={o}>{o}</option>
                              ))}
                            </SelectBox>
                          </div>
                        </td>
                        <td className="min-w-52">
                          <Textarea
                            aria-label={`Observation ${i + 1}.${j + 1}`}
                            rows={2}
                            maxLength={500}
                            placeholder="Enter the actual observation"
                            value={t.observation}
                            onChange={(e) => setTest(i, j, { observation: e.target.value })}
                          />
                        </td>
                        <td className="min-w-32">
                          <SelectBox
                            aria-label={`Test result ${i + 1}.${j + 1}`}
                            value={t.result}
                            onChange={(e) => setTest(i, j, { result: e.target.value as QcTest["result"] })}
                          >
                            <option value="">Select</option>
                            {QC_RESULTS.map((o) => (
                              <option key={o}>{o}</option>
                            ))}
                          </SelectBox>
                        </td>
                      </>
                    ) : (
                      <>
                        <td className="font-medium">{t.name}</td>
                        <td>{t.specification || "—"}</td>
                        <td>
                          {t.method || "Not recorded"}
                          <span className="text-muted-foreground block text-xs">{t.source}</span>
                        </td>
                        <td>{t.observation || "Not recorded"}</td>
                        <td>
                          {t.result ? (
                            <QcResultBadge result={t.result} />
                          ) : (
                            <span className="text-muted-foreground">Pending</span>
                          )}
                        </td>
                      </>
                    )}
                  </tr>
                ))}
              </MiniTable>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {editable ? (
                <>
                  <Field label="COI/COA Report" required={l.coaRequired}>
                    <input
                      ref={(el) => {
                        fileInputs.current[i] = el;
                      }}
                      type="file"
                      className="hidden"
                      accept="application/pdf,image/png,image/jpeg"
                      aria-label={`COI/COA report ${i + 1}`}
                      onChange={(e) => {
                        void attach(i, e.target.files?.[0]);
                        e.target.value = "";
                      }}
                    />
                    {s.certificateId ? (
                      <div className="border-input bg-surface flex h-10 items-center gap-1 rounded-sm border pr-1 pl-3 text-sm">
                        <a
                          href={`/api/files/${s.certificateId}`}
                          target="_blank"
                          rel="noreferrer"
                          className="text-primary min-w-0 flex-1 truncate underline-offset-2 hover:underline"
                          title={s.certificateName}
                        >
                          {s.certificateName || "Report"}
                        </a>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="size-7 shrink-0"
                          aria-label={`Remove COI/COA report ${i + 1}`}
                          title="Remove"
                          onClick={() => setLine(i, { certificateId: "", certificateName: "" })}
                        >
                          <XIcon className="size-4" />
                        </Button>
                      </div>
                    ) : (
                      <Button
                        variant="outline"
                        className="h-10 w-full justify-start"
                        disabled={uploading === i}
                        onClick={() => fileInputs.current[i]?.click()}
                      >
                        <UploadIcon className="size-4" aria-hidden="true" />
                        {uploading === i ? "Uploading…" : "Attach file"}
                      </Button>
                    )}
                  </Field>
                  <Field label="Tested By: QC" required>
                    <Input
                      aria-label={`Tested by ${i + 1}`}
                      maxLength={120}
                      placeholder="QC inspector name"
                      value={s.testedBy}
                      onChange={(e) => setLine(i, { testedBy: e.target.value })}
                    />
                  </Field>
                  <Field label="Approved By: QA" required>
                    <Input
                      aria-label={`Approved by ${i + 1}`}
                      maxLength={120}
                      placeholder="QA approver name"
                      value={s.approvedBy}
                      onChange={(e) => setLine(i, { approvedBy: e.target.value })}
                    />
                  </Field>
                  <Field label="Inspection Remarks" required>
                    <Input
                      aria-label={`Inspection remarks ${i + 1}`}
                      maxLength={500}
                      placeholder="e.g. Meets specification"
                      value={s.remarks}
                      onChange={(e) => setLine(i, { remarks: e.target.value })}
                    />
                  </Field>
                </>
              ) : (
                <>
                  <ReadValue
                    label="COI/COA Report"
                    value={
                      s.certificateId ? (
                        <a
                          href={`/api/files/${s.certificateId}`}
                          target="_blank"
                          rel="noreferrer"
                          className="text-primary underline-offset-2 hover:underline"
                        >
                          {s.certificateName || "Report"}
                        </a>
                      ) : (
                        "Not attached"
                      )
                    }
                  />
                  <ReadValue label="Tested By: QC" value={s.testedBy || "Not recorded"} />
                  <ReadValue label="Approved By: QA" value={s.approvedBy || "Not recorded"} />
                  <ReadValue label="Inspection Remarks" value={s.remarks || "Not recorded"} />
                </>
              )}
            </div>

            <div className="border-border flex flex-wrap items-center gap-3 border-t pt-3">
              <span className="text-muted-foreground text-xs">Tests:</span>
              <TestsBadge outcome={outcome} />
              {accepted !== null ? (
                <>
                  <span className="text-muted-foreground text-xs">Result:</span>
                  <QcStatusBadge status={lineDecision(l.received, accepted)} />
                </>
              ) : null}
            </div>
          </Card>
        );
      })}

      <Card className="space-y-3 p-4 sm:p-5">
        <h2 className="text-sm font-semibold">Item Details &amp; Quantity Disposition</h2>
        <MiniTable
          head={[
            { label: "Item" },
            { label: "Delivery Date" },
            { label: "PO Qty", align: "right" },
            { label: "Received Qty", align: "right" },
            { label: "Batch No." },
            { label: editable ? "Accepted Qty *" : "Accepted Qty", align: "right" },
            { label: "Rejected Qty", align: "right" },
            { label: "Remarks" },
          ]}
        >
          {sheet.lines.map((l, i) => {
            const s = lines[i]!;
            const accepted = acceptedOf(l, s);
            const rejected = accepted === null ? null : qcRejected(l.received, accepted);
            return (
              <tr key={l.poLine} className="align-top">
                <td className="min-w-48">
                  <b className="font-semibold">{l.name}</b>
                  <span className="text-muted-foreground block text-xs">{l.item}</span>
                </td>
                <td className="whitespace-nowrap">{poDate(l.delivery)}</td>
                <td className="text-right tabular-nums whitespace-nowrap">
                  {grnQty(l.ordered)} {l.uom}
                </td>
                <td className="text-right tabular-nums whitespace-nowrap">
                  {grnQty(l.received)} {l.uom}
                </td>
                <td>{l.batch || "—"}</td>
                <td className="text-right tabular-nums">
                  {editable ? (
                    <Input
                      className="h-8 w-28 px-2 text-right text-xs tabular-nums"
                      inputMode={l.decimals === 0 ? "numeric" : "decimal"}
                      maxLength={12}
                      placeholder="Enter qty"
                      aria-label={`Accepted quantity ${i + 1}`}
                      value={s.accepted}
                      onChange={(e) => setAccepted(i, e.target.value)}
                    />
                  ) : l.accepted === null ? (
                    "—"
                  ) : (
                    grnQty(l.accepted)
                  )}
                </td>
                <td className="text-right tabular-nums">
                  {(editable ? rejected : l.rejected) === null ? "—" : grnQty((editable ? rejected : l.rejected) as number)}
                </td>
                <td className="min-w-40">
                  {editable ? (
                    <SelectBox
                      className="h-8 text-xs"
                      aria-label={`Rejection reason ${i + 1}`}
                      disabled={!rejected || rejected <= 0}
                      value={s.reason}
                      onChange={(e) => setLine(i, { reason: e.target.value })}
                    >
                      <option value="">Select reason</option>
                      {QC_REJECT_REASONS.map((o) => (
                        <option key={o}>{o}</option>
                      ))}
                    </SelectBox>
                  ) : (
                    s.reason || "—"
                  )}
                </td>
              </tr>
            );
          })}
        </MiniTable>
      </Card>

      {editable ? (
        <p className="text-muted-foreground text-xs">
          Rejected Qty is Received Qty − Accepted Qty. Failed material cannot be released to stock.
        </p>
      ) : null}
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="outline" onClick={leave} disabled={pending}>
          {editable ? "Cancel" : "Back to GRN QC"}
        </Button>
        {editable ? (
          <>
            <Button
              variant="outline"
              className="border-destructive/50 text-destructive hover:bg-destructive/10 hover:text-destructive"
              onClick={() => decide("Reject")}
              disabled={pending}
            >
              Reject
            </Button>
            <Button onClick={() => decide("Approve")} disabled={pending}>
              Approve
            </Button>
          </>
        ) : null}
      </div>
    </div>
  );
}

function QcResultBadge({ result }: { result: string }) {
  return <ToneBadge tone={result === "Pass" ? "success" : "destructive"}>{result}</ToneBadge>;
}

function TestsBadge({ outcome }: { outcome: "Pending" | "Pass" | "Fail" }) {
  return (
    <ToneBadge tone={outcome === "Pass" ? "success" : outcome === "Fail" ? "destructive" : "warning"}>
      {outcome}
    </ToneBadge>
  );
}

function ToneBadge({
  tone,
  children,
}: {
  tone: "success" | "destructive" | "warning";
  children: ReactNode;
}) {
  return (
    <Badge variant={tone}>
      <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
      {children}
    </Badge>
  );
}
