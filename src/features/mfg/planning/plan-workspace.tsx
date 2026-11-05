"use client";

import { CalculatorIcon, CheckCircle2Icon, ChevronDownIcon, ChevronRightIcon, CopyIcon, DownloadIcon, FileTextIcon, PrinterIcon, RefreshCwIcon, SaveIcon, UploadIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { toast } from "sonner";

import { Field, Grid, MiniTable, Notice, NumberInput, PageTitle, ReadValue, Section, SelectBox, StatusPill, StickyBar, Tabs } from "@/components/mfg/kit";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ROUTES } from "@/constants/routes";
import { cn } from "@/lib/utils";

import { boxSpec } from "../calc";
import { boxQty, dmy, kg, todayIso } from "../format";
import { availabilityOf, indentLinesFrom, planSummary, requirements } from "../planning";
import { newId, nextNumber, useAppStore } from "../store";
import { listHref } from "../use-filters";
import type { Indent, PurchasePlan } from "../types";

const TABS = ["Product & BOM", "Material Requirements", "Stock Availability", "Shortage Comparison", "Purchase Indent"] as const;
type Tab = (typeof TABS)[number];
const FILTERS = ["All Materials", "Shortage Only", "Sufficient", "Data Issues"] as const;

export function PlanWorkspace({ id, mode, initialTab }: { id?: string; mode: "create" | "edit" | "view"; initialTab?: string }) {
  const store = useAppStore();
  const { plans, products, customers, boms, materials, snapshots } = store;
  const router = useRouter();

  const existing = id ? plans.find((p) => p.id === id) : undefined;
  const planLocked = existing?.status === "Completed" || mode === "view";

  const [plan, setPlan] = useState<PurchasePlan>(() =>
    existing
      ? structuredClone(existing)
      : { id: newId("pl"), no: nextNumber("PPL", plans.map((p) => p.no)), date: todayIso(), productId: "", customerId: "", qty: 0, status: "Draft", remarks: "", bomId: "", snapshotId: "", calculated: false, indent: null },
  );
  const [tab, setTab] = useState<Tab>((TABS.find((t) => t === initialTab) ?? "Product & BOM") as Tab);
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("All Materials");
  const [view, setView] = useState<"BOM Breakdown" | "Consolidated">("Consolidated");
  const [countPending, setCountPending] = useState(true);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [showBom, setShowBom] = useState(false);

  const product = products.find((p) => p.id === plan.productId);
  const bom = boms.find((b) => b.id === plan.bomId) ?? (product ? boms.find((b) => b.productId === product.id && b.status === "Active") : undefined);
  const snapshot = snapshots.find((s) => s.id === plan.snapshotId);
  const usableSnapshots = snapshots.filter((s) => s.status !== "Failed");
  const latestSnapshot = [...usableSnapshots].sort((a, b) => b.asOf.localeCompare(a.asOf))[0];
  const customer = customers.find((c) => c.id === plan.customerId);
  const mapping = customer?.products.find((m) => m.productId === plan.productId);

  const reqs = useMemo(() => (plan.calculated ? requirements(bom, plan.qty, snapshot, countPending) : []), [plan.calculated, bom, plan.qty, snapshot, countPending]);
  const baseReqs = useMemo(() => requirements(bom, plan.qty, undefined, countPending), [bom, plan.qty, countPending]);
  const summary = planSummary(reqs);
  const availability = availabilityOf(plan, reqs);
  const mat = (mid: string) => materials.find((m) => m.id === mid);
  const indent = plan.indent;
  const indentLocked = indent?.status === "Prepared";

  const patch = (c: Partial<PurchasePlan>) => {
    setPlan((p) => ({ ...p, ...c }));
    setErrors({});
  };
  /** Changing product, quantity or stock source invalidates the previous calculation. */
  const invalidating = (c: Partial<PurchasePlan>) => patch({ ...c, calculated: false, indent: plan.indent && plan.indent.status === "Prepared" ? plan.indent : null });

  const selectProduct = (productId: string) => {
    const b = boms.find((x) => x.productId === productId && x.status === "Active");
    invalidating({ productId, bomId: b?.id ?? "", customerId: "" });
  };

  const validate = (strict: boolean) => {
    const e: Record<string, string> = {};
    if (!plan.productId) e.product = "Select a product / SKU.";
    else if (!bom) e.product = "This product has no active BOM. Create or activate a BOM in Paper Master & BOM.";
    if (!Number.isInteger(plan.qty) || plan.qty <= 0) e.qty = "Planned quantity must be a positive whole number.";
    if (strict && !snapshot) e.snapshot = "Select a validated stock snapshot.";
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const calculate = () => {
    if (!validate(true)) {
      toast.error("Complete the highlighted fields before calculating.");
      return;
    }
    setPlan((p) => ({ ...p, calculated: true, bomId: bom?.id ?? p.bomId }));
    toast.success("Requirements, stock comparison and shortages calculated.");
    setTab("Shortage Comparison");
  };

  const saveDraft = () => {
    if (!plan.productId) {
      setErrors({ product: "Select a product to save the draft." });
      return;
    }
    store.save("plans", { ...plan, status: "Draft" });
    toast.success(`${plan.no} saved as draft.`);
    if (!existing) router.replace(`${ROUTES.PURCHASE_PLANNING}/${plan.id}?mode=edit`);
  };

  const complete = () => {
    if (!plan.calculated || !validate(true)) {
      toast.error("Calculate requirements with a valid stock snapshot before completing.");
      return;
    }
    if (reqs.some((r) => r.status === "Data Incomplete")) {
      toast.error("Required stock data is unresolved for one or more materials. A plan with missing stock data cannot be completed.");
      setTab("Shortage Comparison");
      return;
    }
    store.save("plans", { ...plan, status: "Completed" });
    toast.success(`${plan.no} completed. BOM version and stock snapshot are preserved.`);
    router.push(listHref(ROUTES.PURCHASE_PLANNING));
  };

  const copyAsDraft = () => {
    const copy: PurchasePlan = { ...plan, id: newId("pl"), no: nextNumber("PPL", plans.map((p) => p.no)), status: "Draft", calculated: false, indent: null, date: todayIso() };
    store.save("plans", copy);
    toast.success(`New draft ${copy.no} created. The completed plan is unchanged.`);
    router.push(`${ROUTES.PURCHASE_PLANNING}/${copy.id}?mode=edit`);
  };

  // ---- indent
  const prepareIndent = () => {
    const lines = indentLinesFrom(reqs);
    if (!plan.calculated || lines.length === 0) {
      toast.error("No additional raw material purchase is required for the selected plan.");
      return;
    }
    const next: Indent = { no: nextNumber("IND", plans.map((p) => p.indent?.no ?? ""), 4), date: todayIso(), requiredBy: "", remarks: "", status: "Not Prepared", lines };
    patch({ indent: next });
    setTab("Purchase Indent");
  };
  const setIndent = (c: Partial<Indent>) => indent && patch({ indent: { ...indent, ...c } });
  const confirmIndent = () => {
    if (!indent) return;
    if (indent.lines.length === 0 || indent.lines.some((l) => !(l.qty > 0))) {
      toast.error("Indent quantities must be positive.");
      return;
    }
    const confirmed = { ...indent, status: "Prepared" as const };
    store.save("plans", { ...plan, indent: confirmed });
    patch({ indent: confirmed });
    toast.success(`${confirmed.no} prepared and linked to ${plan.no}.`);
  };
  const exportIndent = () => {
    if (!indent) return;
    const csv = ["Material,Required,Available,Pending,Shortage,Indent Qty,UOM,Remarks", ...indent.lines.map((l) => `${mat(l.materialId)?.code},${l.required},${l.available},${l.pending},${l.shortage},${l.qty},kg,"${l.remarks}"`)].join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `${indent.no}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const shown = reqs.filter((r) => filter === "All Materials" || (filter === "Shortage Only" && r.status === "Shortage") || (filter === "Sufficient" && r.status === "Sufficient") || (filter === "Data Issues" && r.status === "Data Incomplete"));
  const num = (v: number | null) => (v === null ? <span title="Missing in stock data — not treated as zero" className="text-destructive">—</span> : boxQty(v));
  const stale = snapshot && latestSnapshot && snapshot.id !== latestSnapshot.id && latestSnapshot.asOf > snapshot.asOf;
  const dis = planLocked;

  return (
    <>
      <PageTitle
        back={{ href: listHref(ROUTES.PURCHASE_PLANNING), label: "Back to Planning List" }}
        title={existing ? existing.no : "New Purchase Plan"}
        description={product ? `${product.sku} – ${product.name} · ${boxSpec(product)}` : "Select a product and planned quantity to load the BOM."}
        actions={
          <>
            <StatusPill status={plan.status} />
            <StatusPill status={availability} />
            {planLocked && existing?.status === "Completed" ? <Button size="sm" variant="outline" onClick={copyAsDraft}><CopyIcon /> Revise as new draft</Button> : null}
          </>
        }
      />
      {existing?.status === "Completed" ? <Notice>Completed plans keep the BOM version, stock snapshot and quantities used. To recalculate with newer stock or quantity, create a controlled new draft instead of editing this plan.</Notice> : null}

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="min-w-0 space-y-4">
          <Section title="A · Purchase Planning Header" subtitle="Customer is optional — planning is driven by product BOM and quantity">
            <Grid cols={4}>
              <ReadValue label="Purchase Plan Number" value={plan.no} />
              <Field label="Planning Date" required><Input type="date" disabled={dis} value={plan.date} onChange={(e) => patch({ date: e.target.value })} /></Field>
              <Field label="Product / SKU" required error={errors.product}>
                <SelectBox disabled={dis} value={plan.productId} onChange={(e) => selectProduct(e.target.value)}>
                  <option value="">Select product…</option>
                  {products.filter((p) => p.status === "Active" || p.id === plan.productId).map((p) => <option key={p.id} value={p.id}>{p.sku} – {p.name}</option>)}
                </SelectBox>
              </Field>
              <ReadValue label="Product Name" value={product?.name ?? "—"} />
              <Field label="Customer (optional)" hint="Reference only">
                <SelectBox disabled={dis} value={plan.customerId} onChange={(e) => patch({ customerId: e.target.value })}>
                  <option value="">None</option>
                  {customers.filter((c) => c.status === "Active").map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </SelectBox>
              </Field>
              <ReadValue label="Customer Item Code" value={mapping?.customerItemCode ?? "—"} />
              <Field label="Planned Manufacturing Quantity" required error={errors.qty} hint="Number of finished boxes">
                <NumberInput disabled={dis} step="1" value={plan.qty} onChange={(qty) => invalidating({ qty })} />
              </Field>
              <ReadValue label="Quantity UOM" value="Boxes / Nos" />
              <ReadValue label="Plan Status" value={plan.status} />
              <ReadValue label="Prepared By" value="Ramesh Kumar" />
              <Field label="Planning Remarks" className="sm:col-span-2"><Textarea rows={2} disabled={dis} value={plan.remarks} onChange={(e) => patch({ remarks: e.target.value })} /></Field>
            </Grid>
          </Section>

          <Tabs tabs={TABS} value={tab} onChange={setTab} />

          {tab === "Product & BOM" ? (
            product ? (
              <Section title="B · Product & BOM Details" subtitle="Read-only — BOM is never edited inside purchase planning" collapsible={false}>
                {!bom ? <Notice tone="destructive">No active BOM exists for {product.sku}. Configure one in Masters → Paper Master & BOM.</Notice> : null}
                <Grid cols={4}>
                  <ReadValue label="Box Type" value={product.boxType} className="sm:col-span-2" />
                  <ReadValue label="Dimensions" value={`${product.length} × ${product.breadth} × ${product.height}`} unit={product.uom} />
                  <ReadValue label="Ply / Flute" value={`${product.ply}-Ply / ${product.flute}`} />
                  <ReadValue label="BOM Number" value={bom?.no ?? "—"} />
                  <ReadValue label="BOM Version" value={bom?.version ?? "—"} />
                  <ReadValue label="BOM Status" value={bom?.status ?? "—"} />
                  <ReadValue label="BOM Basis" value="One finished box" />
                  <ReadValue label="BOM Quantity Basis" value={bom?.basis ?? "—"} className="sm:col-span-2" />
                  <ReadValue label="Material Lines" value={bom?.lines.length ?? 0} align="right" />
                </Grid>
                <Button variant="outline" size="sm" onClick={() => setShowBom((s) => !s)}>{showBom ? "Hide" : "View"} BOM details</Button>
                {showBom && bom ? (
                  <MiniTable head={[{ label: "Layer / Component" }, { label: "Material" }, { label: "Paper / GSM / BF / Shade / Width" }, { label: "Qty / Box", align: "right" }]}>
                    {bom.lines.map((l, i) => {
                      const m = mat(l.materialId);
                      return <tr key={i}><td>{l.layer}</td><td>{m?.code}</td><td className="text-xs">{m?.paperType} · {m?.gsm} / {m?.bf} · {m?.shade} · {m?.width} cm</td><td className="text-right tabular-nums">{kg(l.qty)}</td></tr>;
                    })}
                  </MiniTable>
                ) : null}
              </Section>
            ) : <Card className="text-muted-foreground p-10 text-center text-sm">Select a product to load its active BOM.</Card>
          ) : null}

          {tab === "Material Requirements" ? (
            <Section title="C · Raw Material Requirements" subtitle="Required = BOM quantity per box × planned boxes" collapsible={false} right={
              <div className="flex gap-1">
                {(["Consolidated", "BOM Breakdown"] as const).map((v) => <Button key={v} size="sm" variant={view === v ? "primary" : "outline"} onClick={() => setView(v)}>{v}</Button>)}
              </div>
            }>
              {!bom || !(plan.qty > 0) ? <p className="text-muted-foreground text-sm">Choose a product with an active BOM and enter a planned quantity.</p> : view === "Consolidated" ? (
                <MiniTable head={[{ label: "Raw Material" }, { label: "Specification" }, { label: "Used In" }, { label: "Qty / Box", align: "right" }, { label: "Required Qty", align: "right" }]}
                  footer={<tr><td colSpan={3}>Total (kg)</td><td className="text-right tabular-nums">{kg(baseReqs.reduce((s, r) => s + r.perBox, 0))}</td><td className="text-right tabular-nums">{kg(baseReqs.reduce((s, r) => s + r.required, 0), 0)}</td></tr>}>
                  {baseReqs.map((r) => {
                    const m = mat(r.materialId);
                    return <tr key={r.materialId}><td className="font-medium">{m?.code}</td><td className="text-xs">{m?.paperType} · {m?.gsm}/{m?.bf} · {m?.shade} · {m?.width} cm</td><td>{r.layers.join(", ")}</td><td className="text-right tabular-nums">{kg(r.perBox)}</td><td className="text-right tabular-nums">{kg(r.required, 0)}</td></tr>;
                  })}
                </MiniTable>
              ) : (
                <MiniTable head={[{ label: "Layer" }, { label: "Raw Material" }, { label: "Qty / Box", align: "right" }, { label: `Required for ${boxQty(plan.qty)} boxes`, align: "right" }]}>
                  {bom.lines.map((l, i) => <tr key={i}><td>{l.layer}</td><td>{mat(l.materialId)?.code}</td><td className="text-right tabular-nums">{kg(l.qty)}</td><td className="text-right tabular-nums">{kg(l.qty * plan.qty, 0)}</td></tr>)}
                </MiniTable>
              )}
              <p className="text-muted-foreground text-xs">Identical raw-material codes are consolidated (e.g. RM-002 in Fluting 1 and Fluting 2). Materials are never merged on GSM/BF alone — width and shade identity matter.</p>
            </Section>
          ) : null}

          {tab === "Stock Availability" ? (
            <Section title="D · Stock Availability" subtitle="Stock comes from an upload or the ERP — this app keeps no stock ledger" collapsible={false}>
              <Grid cols={4}>
                <Field label="Stock Snapshot" required error={errors.snapshot} className="sm:col-span-2">
                  <SelectBox disabled={dis} value={plan.snapshotId} onChange={(e) => invalidating({ snapshotId: e.target.value })}>
                    <option value="">Select validated snapshot…</option>
                    {usableSnapshots.map((s) => <option key={s.id} value={s.id}>{s.ref} · {s.source} · as of {dmy(s.asOf)}{s.status === "Warnings" ? " (warnings)" : ""}</option>)}
                  </SelectBox>
                </Field>
                <ReadValue label="Stock Source" value={snapshot?.source ?? "—"} />
                <ReadValue label="Stock As-of Date" value={dmy(snapshot?.asOf)} />
                <ReadValue label="Last Imported / Retrieved" value={dmy(snapshot?.importedOn)} />
                <ReadValue label="Source Status" value={snapshot?.status ?? "—"} />
              </Grid>
              <div className="flex flex-wrap gap-2">
                <Button asChild variant="outline" size="sm"><Link href={`${ROUTES.STOCK_DATA}?plan=${plan.id}`}><UploadIcon /> Upload Stock File</Link></Button>
                <Button asChild variant="outline" size="sm"><Link href={`${ROUTES.STOCK_DATA}?plan=${plan.id}&tab=ERP+Retrieval`}><RefreshCwIcon /> Refresh Stock Data</Link></Button>
              </div>
              {stale ? <Notice tone="warning">A newer snapshot ({latestSnapshot?.ref}, as of {dmy(latestSnapshot?.asOf)}) is available. Quantities in a completed plan are never replaced silently.</Notice> : null}
              {snapshot && bom ? (
                <MiniTable head={[{ label: "Material" }, { label: "Specification" }, { label: "Required", align: "right" }, { label: "Available Stock", align: "right" }, { label: "Pending Mill Stock", align: "right" }, { label: "UOM" }, { label: "Data Status" }]}>
                  {requirements(bom, plan.qty, snapshot, countPending).map((r) => {
                    const m = mat(r.materialId);
                    return <tr key={r.materialId}><td className="font-medium">{m?.code}</td><td className="text-xs">{m?.gsm}/{m?.bf} · {m?.shade} · {m?.width} cm</td><td className="text-right tabular-nums">{boxQty(r.required)}</td><td className="text-right tabular-nums">{num(r.available)}</td><td className="text-right tabular-nums">{num(r.pending)}</td><td>kg</td><td>{r.available === null || r.pending === null ? <Badge variant="destructive">Missing</Badge> : <Badge variant="success">Valid</Badge>}</td></tr>;
                  })}
                </MiniTable>
              ) : null}
            </Section>
          ) : null}

          {tab === "Shortage Comparison" ? (
            <Section title="E · Material Shortage Calculation" subtitle="Calculated material by material — surplus in one grade never covers another" collapsible={false}>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" disabled={dis} checked={countPending} onChange={(e) => { setCountPending(e.target.checked); }} />
                Count pending mill stock as procurement coverage <Badge variant="outline" className="border-dashed">pending client confirmation</Badge>
              </label>
              <p className="text-muted-foreground text-xs">Net shortage = max(0, required − available − pending mill) {countPending ? "" : "(pending mill stock excluded)"}. Immediate shortage = max(0, required − available).</p>
              {!plan.calculated ? <Notice>Run <strong>Calculate Requirements</strong> to compare materials with the selected stock snapshot.</Notice> : (
                <>
                  <div className="flex flex-wrap gap-1.5">
                    {FILTERS.map((f) => <Button key={f} size="sm" variant={filter === f ? "primary" : "outline"} onClick={() => setFilter(f)}>{f}</Button>)}
                  </div>
                  <MiniTable head={[{ label: "" }, { label: "Material" }, { label: "Specification" }, { label: "Required", align: "right" }, { label: "Available", align: "right" }, { label: "Pending Mill", align: "right" }, { label: "Immediate Shortage", align: "right" }, { label: "Net Shortage", align: "right" }, { label: "Status" }]}
                    footer={<tr><td colSpan={3}>Total (kg)</td><td className="text-right tabular-nums">{boxQty(summary.required)}</td><td className="text-right tabular-nums">{summary.available === null ? "—" : boxQty(summary.available)}</td><td className="text-right tabular-nums">{summary.pending === null ? "—" : boxQty(summary.pending)}</td><td></td><td className="text-right tabular-nums">{summary.shortage === null ? "—" : boxQty(summary.shortage)}</td><td></td></tr>}>
                    {shown.length === 0 ? <tr><td colSpan={9} className="text-muted-foreground text-center">No materials in this view.</td></tr> : shown.flatMap((r) => {
                      const m = mat(r.materialId);
                      const open = expanded === r.materialId;
                      return [
                        <tr key={r.materialId} className={cn(r.status === "Shortage" && "bg-warning/10", r.status === "Data Incomplete" && "bg-destructive/5")}>
                          <td><Button size="icon" variant="ghost" aria-label="Show BOM layers" onClick={() => setExpanded(open ? null : r.materialId)}>{open ? <ChevronDownIcon /> : <ChevronRightIcon />}</Button></td>
                          <td className="font-medium">{m?.code}</td><td className="text-xs">{m?.gsm}/{m?.bf} · {m?.shade} · {m?.width} cm</td>
                          <td className="text-right tabular-nums">{boxQty(r.required)}</td><td className="text-right tabular-nums">{num(r.available)}</td><td className="text-right tabular-nums">{num(r.pending)}</td>
                          <td className="text-right tabular-nums">{r.immediateShortage === null ? "—" : boxQty(r.immediateShortage)}</td>
                          <td className="text-right font-semibold tabular-nums">{r.netShortage === null ? "—" : boxQty(r.netShortage)}</td>
                          <td><StatusPill status={r.status} /></td>
                        </tr>,
                        open ? <tr key={`${r.materialId}-x`}><td></td><td colSpan={8} className="text-muted-foreground text-xs">Used in: {r.layers.join(", ")} · {kg(r.perBox)} per box</td></tr> : null,
                      ];
                    })}
                  </MiniTable>
                  {summary.missing > 0 ? <Notice tone="destructive">{summary.missing} material(s) have missing stock data. They are shown as “Data Incomplete”, not as zero shortage, and the plan cannot be completed.</Notice> : null}
                </>
              )}
            </Section>
          ) : null}

          {tab === "Purchase Indent" ? (
            <Section title="F · Purchase Indent Preparation" subtitle="An indent is a request for material — not a purchase order or stock receipt" collapsible={false}>
              {!indent ? (
                summary.shortageCount === 0 && plan.calculated && availability !== "Data Incomplete" ? (
                  <Notice>No additional raw material purchase is required for the selected plan.</Notice>
                ) : (
                  <div className="space-y-3">
                    <p className="text-muted-foreground text-sm">Shortage materials and quantities are carried forward from the calculation — nothing is re-entered.</p>
                    <Button onClick={prepareIndent} disabled={!plan.calculated || summary.shortageCount === 0}><FileTextIcon /> Prepare Purchase Indent</Button>
                    {!plan.calculated ? <p className="text-xs">Calculate requirements first.</p> : null}
                  </div>
                )
              ) : (
                <>
                  <Grid cols={4}>
                    <ReadValue label="Indent Number" value={indent.no} />
                    <Field label="Indent Date"><Input type="date" disabled={indentLocked} value={indent.date} onChange={(e) => setIndent({ date: e.target.value })} /></Field>
                    <ReadValue label="Purchase Plan" value={plan.no} />
                    <ReadValue label="Indent Status" value={indent.status} />
                    <Field label="Required By Date" hint="Planning field only — no lead-time scheduling"><Input type="date" disabled={indentLocked} value={indent.requiredBy} onChange={(e) => setIndent({ requiredBy: e.target.value })} /></Field>
                    <Field label="Indent Remarks" className="sm:col-span-2"><Input disabled={indentLocked} value={indent.remarks} onChange={(e) => setIndent({ remarks: e.target.value })} /></Field>
                  </Grid>
                  <MiniTable head={[{ label: "Material" }, { label: "Specification" }, { label: "Required", align: "right" }, { label: "Available", align: "right" }, { label: "Pending", align: "right" }, { label: "Calculated Shortage", align: "right" }, { label: "Indent Qty (kg)", align: "right" }, { label: "Remarks" }, { label: "" }]}>
                    {indent.lines.map((l) => {
                      const m = mat(l.materialId);
                      const changed = l.qty !== l.shortage;
                      return (
                        <tr key={l.materialId} className={cn(changed && "bg-warning/10")}>
                          <td className="font-medium">{m?.code}</td><td className="text-xs">{m?.gsm}/{m?.bf} · {m?.shade} · {m?.width} cm</td>
                          <td className="text-right tabular-nums">{boxQty(l.required)}</td><td className="text-right tabular-nums">{boxQty(l.available)}</td><td className="text-right tabular-nums">{boxQty(l.pending)}</td>
                          <td className="text-right tabular-nums">{boxQty(l.shortage)}</td>
                          <td><NumberInput className="h-9 w-28" disabled={indentLocked} value={l.qty} onChange={(v) => setIndent({ lines: indent.lines.map((x) => (x.materialId === l.materialId ? { ...x, qty: v } : x)) })} />{changed ? <span className="text-warning block text-[10px]">Differs from calculated</span> : null}</td>
                          <td><Input className="h-9" disabled={indentLocked} value={l.remarks} placeholder={changed ? "Explain the change" : ""} onChange={(e) => setIndent({ lines: indent.lines.map((x) => (x.materialId === l.materialId ? { ...x, remarks: e.target.value } : x)) })} /></td>
                          <td>{!indentLocked ? <Button size="sm" variant="ghost" onClick={() => setIndent({ lines: indent.lines.filter((x) => x.materialId !== l.materialId) })}>Remove</Button> : null}</td>
                        </tr>
                      );
                    })}
                  </MiniTable>
                  <div className="flex flex-wrap gap-2">
                    {!indentLocked ? (
                      <>
                        <Button variant="outline" size="sm" onClick={() => setIndent({ lines: indentLinesFrom(reqs) })}>Reset Quantities</Button>
                        <Button size="sm" onClick={confirmIndent}><CheckCircle2Icon /> Save / Confirm Indent</Button>
                      </>
                    ) : null}
                    <Button variant="outline" size="sm" onClick={exportIndent}><DownloadIcon /> Export CSV</Button>
                    <Button variant="outline" size="sm" onClick={() => window.print()}><PrinterIcon /> Print</Button>
                  </div>
                  <p className="text-muted-foreground text-xs">Supplier assignment is not required on an indent; the purchase order remains in the existing ERP.</p>
                </>
              )}
            </Section>
          ) : null}
        </div>

        <aside className="xl:sticky xl:top-20" aria-label="Planning summary">
          <Card className="space-y-3 p-4">
            <p className="text-sm font-semibold">Planning Summary</p>
            <SRow k="Planned boxes" v={plan.qty > 0 ? boxQty(plan.qty) : "—"} />
            <SRow k="Unique raw materials" v={bom ? String(baseReqs.length) : "—"} />
            <SRow k="Required material" v={bom && plan.qty > 0 ? `${boxQty(baseReqs.reduce((s, r) => s + r.required, 0))} kg` : "—"} />
            <SRow k="Available stock" v={plan.calculated ? (summary.available === null ? "—" : `${boxQty(summary.available)} kg`) : "—"} />
            <SRow k="Pending mill stock" v={plan.calculated ? (summary.pending === null ? "—" : `${boxQty(summary.pending)} kg`) : "—"} />
            <SRow k="Materials with shortage" v={plan.calculated && availability !== "Data Incomplete" ? String(summary.shortageCount) : "—"} />
            <div className="border-border border-t pt-3">
              <p className="text-muted-foreground text-xs">Total net shortage</p>
              <p className={cn("text-3xl font-semibold tabular-nums", summary.shortage ? "text-warning" : "")}>{plan.calculated ? (summary.shortage === null ? "—" : `${boxQty(summary.shortage)} kg`) : "—"}</p>
              <div className="mt-2 flex flex-wrap gap-1.5"><StatusPill status={availability} /><StatusPill status={indent ? indent.status : "Not Prepared"} /></div>
            </div>
            <p className="text-muted-foreground text-[11px]">Stock: {snapshot ? `${snapshot.ref} · as of ${dmy(snapshot.asOf)}` : "no snapshot selected"}</p>
          </Card>
        </aside>
      </div>

      <StickyBar>
        {!planLocked ? (
          <>
            <Button variant="outline" onClick={saveDraft}><SaveIcon /> Save Draft</Button>
            <Button variant="secondary" onClick={calculate}><CalculatorIcon /> Calculate Requirements</Button>
            <ConfirmDialog trigger={<Button><CheckCircle2Icon /> Complete Planning</Button>} title="Complete this plan?" description="The calculated requirements, BOM version and stock snapshot will be preserved and the plan becomes read-only." confirmLabel="Complete" onConfirm={complete} />
          </>
        ) : null}
        {plan.calculated && summary.shortageCount > 0 && !indent ? <Button variant="secondary" onClick={prepareIndent}><FileTextIcon /> Prepare Indent</Button> : null}
        {indent ? <Button variant="secondary" onClick={() => setTab("Purchase Indent")}><FileTextIcon /> View Indent</Button> : null}
      </StickyBar>
    </>
  );
}

function SRow({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex items-center justify-between gap-3 text-sm">
      <span className="text-muted-foreground">{k}</span>
      <span className="font-medium tabular-nums">{v}</span>
    </div>
  );
}

