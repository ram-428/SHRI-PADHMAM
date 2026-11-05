"use client";

import { CalculatorIcon, CheckCircle2Icon, RotateCcwIcon, SaveIcon, SearchIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { toast } from "sonner";

import { Drawer, Field, Grid, Illustrative, MiniTable, Notice, NumberInput, PageTitle, ReadValue, Section, SelectBox, StatCard, StatusPill, StickyBar, Tabs } from "@/components/mfg/kit";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ROUTES } from "@/constants/routes";
import { cn } from "@/lib/utils";

import { applicableRate, boxSpec, computeCosting, costingToInput, demoQuality, demoStrength, layerSpecs, normalizedPerKg } from "../calc";
import { dmy, inr, kg, pct, signedInr, todayIso } from "../format";
import { newId, nextNumber, useAppStore } from "../store";
import { listHref } from "../use-filters";
import type { CostingResult, QualityResult, Revision, RevisionLayer } from "../types";
import { CostDifference } from "./reeng-list";

const TABS = ["Paper Grades", "Alternatives", "Quality & Weight", "Supplier Costs", "Cost Comparison", "Revisions"] as const;
type Tab = (typeof TABS)[number];
const REASONS = ["Material Cost Reduction", "Quality Improvement", "Alternative Paper Grade", "Raw Material Availability", "Supplier Rate Change", "Customer Specification Review", "Other"];
const OBJECTIVES = ["Minimum Material Cost", "Minimum Box Weight", "Quality Improvement"] as const;

interface Candidate {
  key: string;
  layers: RevisionLayer[];
  result: CostingResult;
  strength: number;
  quality: QualityResult;
}

export function ReengWorkspace({ revisionId, costingId, mode, initialTab }: { revisionId?: string; costingId?: string; mode: "create" | "edit" | "view"; initialTab?: string }) {
  const store = useAppStore();
  const { revisions, costings, customers, products, materials, suppliers, rates, vehicles } = store;
  const router = useRouter();

  const existing = revisionId ? revisions.find((r) => r.id === revisionId) : undefined;
  const costing = costings.find((c) => c.id === (existing?.costingId ?? costingId));
  const customer = customers.find((c) => c.id === costing?.customerId);
  const product = products.find((p) => p.id === costing?.productId);
  const mapping = customer?.products.find((m) => m.productId === product?.id) ?? null;

  const effectiveMode = existing?.status === "Finalized" ? "view" : mode;
  const readOnly = effectiveMode === "view";

  const originalLayers = useMemo<RevisionLayer[]>(() => {
    if (!product || !costing) return [];
    return layerSpecs(product, materials).map((spec) => {
      const m = materials.find((x) => x.id === spec.materialId);
      return { seq: spec.seq, name: spec.name, materialId: spec.materialId, gsm: m?.gsm ?? 0, bf: m?.bf ?? 0, supplierId: costing.supplierByLayer[spec.seq] ?? "" };
    });
  }, [product, costing, materials]);

  const [draft, setDraft] = useState<Revision | null>(() => {
    if (existing) return structuredClone(existing);
    if (!costing) return null;
    const count = revisions.filter((r) => r.costingId === costing.id).length;
    return {
      id: newId("rev"), no: nextNumber("QRE", revisions.map((r) => r.no)), revNo: `REV-${String(count + 1).padStart(2, "0")}`,
      costingId: costing.id, date: todayIso(), status: "Draft", reason: "", remarks: "", layers: [],
      tests: { performed: false, date: "", type: "Bursting Strength Test", bursting: null, ect: null, bct: null, ref: "", remarks: "" },
      result: null, quality: "Not Evaluated", theoreticalStrength: null,
    };
  });
  const [tab, setTab] = useState<Tab>((TABS.find((t) => t === initialTab) ?? "Paper Grades") as Tab);
  const [compareSeq, setCompareSeq] = useState<number | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});

  // seed revised layers from the original once product data is available
  const layers = draft && draft.layers.length > 0 ? draft.layers : originalLayers;

  const ctx = useMemo(() => (product ? { product, materials, rates, vehicles, mapping } : null), [product, materials, rates, vehicles, mapping]);
  const original = useMemo(() => (costing && ctx ? (costing.result ?? computeCosting(costingToInput(costing), ctx)) : null), [costing, ctx]);
  const revised = useMemo(() => (costing && ctx ? computeCosting(costingToInput(costing), ctx, layers) : null), [costing, ctx, layers]);

  const specFlags = product?.layers ?? [];
  const strengthOf = (ls: RevisionLayer[]) => (product ? demoStrength(product, ls.map((l) => ({ gsm: l.gsm, bf: l.bf, isFluting: specFlags.find((s) => s.seq === l.seq)?.isFluting ?? false }))) : null);
  const origStrength = strengthOf(originalLayers);
  const revStrength = strengthOf(layers);
  const testRequired = product?.bct !== null && product?.bct !== undefined;

  if (!draft || !costing || !product || !original || !revised) {
    return <Card className="text-muted-foreground p-10 text-center text-sm">The selected costing or revision could not be found.</Card>;
  }

  const tests = draft.tests;
  const quality = demoQuality(revStrength, product.bursting, testRequired, tests.performed);
  const diff = revised.mfgCost - original.mfgCost;
  const unresolved = layers.filter((l) => !l.materialId);

  const update = (changes: Partial<Revision>) => setDraft((d) => (d ? { ...d, ...changes } : d));
  const setLayers = (next: RevisionLayer[]) => update({ layers: next });
  const patchLayer = (seq: number, changes: Partial<RevisionLayer>) => setLayers(layers.map((l) => (l.seq === seq ? { ...l, ...changes } : l)));

  const isFluting = (seq: number) => specFlags.find((s) => s.seq === seq)?.isFluting ?? false;
  const eligible = (seq: number, gsm: number, bf: number) =>
    materials.filter((m) => m.category === "Paper" && m.status === "Active" && m.gsm === gsm && m.bf === bf && m.paperType.includes("Fluting") === isFluting(seq));

  const cheapestSupplier = (materialId: string) =>
    suppliers.filter((s) => s.status === "Active").map((s) => ({ s, f: applicableRate(rates, s.id, materialId, costing.rateDate) })).filter((x) => x.f).sort((a, b) => a.f!.perKg - b.f!.perKg)[0]?.s.id ?? "";

  const setGsmBf = (seq: number, gsm: number, bf: number) => {
    const current = layers.find((l) => l.seq === seq);
    const matches = eligible(seq, gsm, bf);
    const keep = matches.find((m) => m.id === current?.materialId) ?? matches[0];
    patchLayer(seq, { gsm, bf, materialId: keep?.id ?? "", supplierId: keep ? (current?.supplierId && applicableRate(rates, current.supplierId, keep.id, costing.rateDate) ? current.supplierId : cheapestSupplier(keep.id)) : "" });
  };

  const chooseMaterial = (seq: number, materialId: string) => {
    const m = materials.find((x) => x.id === materialId);
    if (!m) return;
    patchLayer(seq, { materialId, gsm: m.gsm, bf: m.bf, supplierId: cheapestSupplier(materialId) });
  };

  const resetLayer = (seq: number) => {
    const o = originalLayers.find((l) => l.seq === seq);
    if (o) patchLayer(seq, { ...o });
  };

  const fullSave = (status: "Draft" | "Finalized"): Revision => ({
    ...draft,
    layers,
    status,
    result: revised,
    theoreticalStrength: revStrength,
    quality,
  });

  const saveDraft = () => {
    store.save("revisions", fullSave("Draft"));
    toast.success(`${draft.no} saved as draft. The original costing is unchanged.`);
    if (!existing) router.replace(`${ROUTES.REENGINEERING}/${draft.id}?mode=edit`);
  };

  const finalize = () => {
    const e: Record<string, string> = {};
    if (!draft.reason) e.reason = "Select a re-engineering reason.";
    if (unresolved.length) e.layers = "Resolve every paper layer to an actual raw material before finalizing.";
    if (revised.missingRates.length) e.rates = `Rate Not Available for: ${revised.missingRates.join(", ")}.`;
    setErrors(e);
    if (Object.keys(e).length) {
      toast.error(Object.values(e)[0]);
      if (e.layers || e.rates) setTab(e.layers ? "Paper Grades" : "Supplier Costs");
      return;
    }
    store.save("revisions", fullSave("Finalized"));
    toast.success(`${draft.no} finalized. Customer SKU Master, BOM and the original costing are unchanged.`);
    router.push(listHref(ROUTES.REENGINEERING));
  };

  // ---- alternatives
  return (
    <WorkspaceBody
      {...{ store, draft, costing, product, customer, mapping, original, revised, layers, originalLayers, quality, diff, unresolved, readOnly, existing, tab, setTab, errors, update, patchLayer, setGsmBf, chooseMaterial, resetLayer, eligible, saveDraft, finalize, compareSeq, setCompareSeq, origStrength, revStrength, testRequired, setLayers, setDraft }}
    />
  );
}

/* ------------------------------------------------------------------------- */

interface BodyProps {
  store: ReturnType<typeof useAppStore.getState>;
  draft: Revision;
  costing: NonNullable<ReturnType<typeof useAppStore.getState>["costings"][number]>;
  product: ReturnType<typeof useAppStore.getState>["products"][number];
  customer: ReturnType<typeof useAppStore.getState>["customers"][number] | undefined;
  mapping: ReturnType<typeof useAppStore.getState>["customers"][number]["products"][number] | null;
  original: CostingResult;
  revised: CostingResult;
  layers: RevisionLayer[];
  originalLayers: RevisionLayer[];
  quality: QualityResult;
  diff: number;
  unresolved: RevisionLayer[];
  readOnly: boolean;
  existing: Revision | undefined;
  tab: Tab;
  setTab: (t: Tab) => void;
  errors: Record<string, string>;
  update: (c: Partial<Revision>) => void;
  patchLayer: (seq: number, c: Partial<RevisionLayer>) => void;
  setGsmBf: (seq: number, gsm: number, bf: number) => void;
  chooseMaterial: (seq: number, id: string) => void;
  resetLayer: (seq: number) => void;
  eligible: (seq: number, gsm: number, bf: number) => ReturnType<typeof useAppStore.getState>["materials"];
  saveDraft: () => void;
  finalize: () => void;
  compareSeq: number | null;
  setCompareSeq: (n: number | null) => void;
  origStrength: number | null;
  revStrength: number | null;
  testRequired: boolean;
  setLayers: (l: RevisionLayer[]) => void;
  setDraft: (r: Revision) => void;
}

function WorkspaceBody(p: BodyProps) {
  const { store, draft, costing, product, customer, mapping, original, revised, layers, originalLayers, quality, diff, readOnly, existing, tab, setTab } = p;
  const { materials, suppliers, rates, revisions, vehicles } = store;
  const router = useRouter();
  const compareLayer = layers.find((l) => l.seq === p.compareSeq);
  const compareMaterial = materials.find((m) => m.id === compareLayer?.materialId);
  const pctDiff = original.mfgCost ? (diff / original.mfgCost) * 100 : 0;
  const tests = draft.tests;
  const modified = (l: RevisionLayer) => {
    const o = originalLayers.find((x) => x.seq === l.seq);
    return !o || o.gsm !== l.gsm || o.bf !== l.bf || o.materialId !== l.materialId || o.supplierId !== l.supplierId;
  };
  const siblings = revisions.filter((r) => r.costingId === costing.id);

  // alternatives search
  const [filters, setFilters] = useState({ minGsm: 100, maxGsm: 220, minBf: 14, maxBf: 30, objective: OBJECTIVES[0] as (typeof OBJECTIVES)[number], types: ["Kraft Liner", "Test Liner", "White Top Kraft", "Kraft Fluting"] });
  const [candidates, setCandidates] = useState<Candidate[] | null>(null);

  const findAlternatives = () => {
    const paper = materials.filter((m) => m.category === "Paper" && m.status === "Active" && m.gsm >= filters.minGsm && m.gsm <= filters.maxGsm && m.bf >= filters.minBf && m.bf <= filters.maxBf && filters.types.includes(m.paperType));
    const specs = product.layers;
    const pool = (isFl: boolean) => paper.filter((m) => m.paperType.includes("Fluting") === isFl);
    const cheapest = (mid: string) =>
      suppliers.filter((s) => s.status === "Active").map((s) => ({ s, f: applicableRate(rates, s.id, mid, costing.rateDate) })).filter((x) => x.f).sort((a, b) => a.f!.perKg - b.f!.perKg)[0]?.s.id ?? "";
    const out: Candidate[] = [];
    const ctx = { product, materials, rates, vehicles, mapping };
    const walk = (i: number, chosen: RevisionLayer[]) => {
      if (out.length > 4000) return;
      if (i === specs.length) {
        const result = computeCosting(costingToInput(costing), ctx, chosen);
        if (result.missingRates.length) return;
        const strength = demoStrength(product, chosen.map((l) => ({ gsm: l.gsm, bf: l.bf, isFluting: specs.find((s) => s.seq === l.seq)?.isFluting ?? false })));
        out.push({ key: chosen.map((c) => c.materialId).join("|"), layers: chosen, result, strength, quality: demoQuality(strength, product.bursting, p.testRequired, false) });
        return;
      }
      const spec = specs[i]!;
      for (const m of pool(spec.isFluting)) {
        const sid = cheapest(m.id);
        if (!sid) continue;
        walk(i + 1, [...chosen, { seq: spec.seq, name: spec.name, materialId: m.id, gsm: m.gsm, bf: m.bf, supplierId: sid }]);
      }
    };
    walk(0, []);
    const sorted = out
      .filter((c) => c.quality !== "Below Target")
      .sort((a, b) => (filters.objective === "Minimum Box Weight" ? a.result.boardWeight - b.result.boardWeight : filters.objective === "Quality Improvement" ? b.strength - a.strength : a.result.mfgCost - b.result.mfgCost))
      .slice(0, 8);
    setCandidates(sorted);
  };

  const resultTone = quality === "Meets Target" ? "success" : quality === "Below Target" ? "destructive" : "warning";

  const compareRows = compareMaterial ? suppliers.map((s) => ({ s, found: applicableRate(rates, s.id, compareMaterial.id, costing.rateDate) })).sort((a, b) => (a.found?.perKg ?? Infinity) - (b.found?.perKg ?? Infinity)) : [];
  const lowest = compareRows.find((c) => c.found)?.found?.perKg;

  const rowCmp = (label: string, o: string, r: string, changed: boolean, d?: string) => (
    <tr key={label} className={cn(changed && "bg-warning/10")}>
      <td>{label}</td><td className="text-right tabular-nums">{o}</td><td className="text-right tabular-nums font-medium">{r}</td><td className="text-right tabular-nums">{d ?? ""}</td>
    </tr>
  );

  const costRows: [string, number, number][] = [
    ["Paper Material Cost", original.paperCost, revised.paperCost], ["Wastage Cost", original.wastageCost, revised.wastageCost], ["Accessories", original.accessoriesCost, revised.accessoriesCost],
    ["Conversion", original.conversionCost, revised.conversionCost], ["Printing", original.printingCost, revised.printingCost], ["Other Charges", original.otherCost, revised.otherCost], ["Freight", original.freightCost, revised.freightCost],
  ];

  return (
    <>
      <PageTitle
        back={{ href: listHref(ROUTES.REENGINEERING), label: "Back to Re-Engineering List" }}
        title={`${draft.no} · ${draft.revNo}`}
        description={`${customer?.name} · ${product.sku} – ${product.name} · original costing ${costing.no}`}
        actions={
          <>
            <StatusPill status={existing?.status ?? "Draft"} />
            <Button asChild variant="outline" size="sm"><Link href={`${ROUTES.COSTING}/${costing.id}`}>View Original Costing</Link></Button>
          </>
        }
      />

      {readOnly ? <Notice>Finalized revisions are read-only. Create a new scenario to evaluate another paper combination.</Notice> : null}
      <Notice tone="warning">Weight, cost and strength figures are <strong>illustrative placeholders</strong>. A revision is marked “Meets Target” only for demo purposes — the validated strength formula is still pending.</Notice>

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="min-w-0 space-y-4">
          <Section title="A · Re-Engineering Header" subtitle="Inherited from the original costing — read-only except reason and remarks">
            <Grid cols={4}>
              <ReadValue label="Re-Engineering Number" value={draft.no} />
              <ReadValue label="Revision Number" value={draft.revNo} />
              <ReadValue label="Re-Engineering Date" value={dmy(draft.date)} />
              <ReadValue label="Original Costing" value={`${costing.no} · ${dmy(costing.date)}`} />
              <ReadValue label="Customer" value={customer?.name} />
              <ReadValue label="Customer Item Code" value={mapping?.customerItemCode ?? "—"} />
              <ReadValue label="Product / SKU" value={`${product.sku} – ${product.name}`} className="sm:col-span-2" />
              <ReadValue label="Costing Quantity" value={costing.qty.toLocaleString("en-IN")} unit="boxes" align="right" />
              <ReadValue label="Required Bursting Strength" value={product.bursting} unit="kg/cm²" align="right" />
              <ReadValue label="Prepared By" value={costing.preparedBy} />
              <Field label="Re-Engineering Reason" required error={p.errors.reason}>
                <SelectBox disabled={readOnly} value={draft.reason} onChange={(e) => p.update({ reason: e.target.value })}>
                  <option value="">Select reason…</option>
                  {REASONS.map((r) => <option key={r}>{r}</option>)}
                </SelectBox>
              </Field>
              <Field label="Revision Remarks" className="sm:col-span-2 lg:col-span-4">
                <Textarea rows={2} disabled={readOnly} value={draft.remarks} onChange={(e) => p.update({ remarks: e.target.value })} placeholder="Describe the proposed change" />
              </Field>
            </Grid>
          </Section>

          <Section title="B · Original Product Specifications" subtitle={boxSpec(product)} defaultOpen={false}>
            <Grid cols={4}>
              <ReadValue label="Box Type" value={product.boxType} className="sm:col-span-2" />
              <ReadValue label="Dimensions" value={`${product.length} × ${product.breadth} × ${product.height}`} unit={product.uom} />
              <ReadValue label="Ply / Flute" value={`${product.ply}-Ply / ${product.flute}`} />
              <ReadValue label="Printing" value={product.printing.type} />
              <ReadValue label="Required Bursting" value={product.bursting} unit="kg/cm²" align="right" />
              <ReadValue label="Required ECT" value={product.ect ?? "Not specified"} />
              <ReadValue label="Required BCT" value={product.bct ?? "Not specified"} />
            </Grid>
            <p className="text-muted-foreground text-xs">GSM, BF, bursting strength, ECT and BCT are separate parameters and are never treated as interchangeable. Box size, ply and flute stay unchanged in a paper-grade revision.</p>
          </Section>

          <Tabs tabs={TABS} value={tab} onChange={setTab} />

          {tab === "Paper Grades" ? (
            <Section title="C · Paper Grade Re-Engineering" subtitle="Original values are permanent; edit the revised columns" collapsible={false}>
              {p.errors.layers ? <Notice tone="destructive">{p.errors.layers}</Notice> : null}
              <MiniTable head={[{ label: "Layer" }, { label: "Original" }, { label: "Revised GSM", align: "right" }, { label: "Revised BF", align: "right" }, { label: "Revised Material" }, { label: "Revised Supplier" }, { label: "Indicator" }, { label: "" }]}>
                {layers.map((l) => {
                  const o = originalLayers.find((x) => x.seq === l.seq)!;
                  const om = materials.find((m) => m.id === o.materialId);
                  const matches = p.eligible(l.seq, l.gsm, l.bf);
                  const m = materials.find((x) => x.id === l.materialId);
                  const choices = materials.filter((x) => x.category === "Paper" && x.status === "Active" && x.paperType.includes("Fluting") === (product.layers.find((s) => s.seq === l.seq)?.isFluting ?? false));
                  return (
                    <tr key={l.seq} className={cn(modified(l) && "bg-warning/10")}>
                      <td className="font-medium">{l.name}</td>
                      <td className="text-xs"><span className="font-medium">{om?.code}</span><br />{o.gsm} GSM / {o.bf} BF / {om?.shade}</td>
                      <td><NumberInput className="h-9 w-24" disabled={readOnly} min={1} value={l.gsm} onChange={(v) => p.setGsmBf(l.seq, v, l.bf)} /></td>
                      <td><NumberInput className="h-9 w-20" disabled={readOnly} min={1} value={l.bf} onChange={(v) => p.setGsmBf(l.seq, l.gsm, v)} /></td>
                      <td className="min-w-52">
                        <SelectBox className="h-9" disabled={readOnly} value={l.materialId} onChange={(e) => p.chooseMaterial(l.seq, e.target.value)}>
                          <option value="">— unresolved —</option>
                          {choices.map((x) => <option key={x.id} value={x.id}>{x.code} · {x.gsm}/{x.bf} · {x.shade} · {x.width} cm</option>)}
                        </SelectBox>
                        {!l.materialId ? <p className="text-destructive mt-1 text-xs">No matching raw material is available for the selected paper specification.</p> : matches.length > 1 ? <p className="text-muted-foreground mt-1 text-xs">{matches.length} materials match this GSM/BF</p> : null}
                        {m ? <p className="text-muted-foreground mt-1 text-xs">{m.paperType} · {m.shade} · {m.width} cm</p> : null}
                      </td>
                      <td className="min-w-44">
                        <SelectBox className="h-9" disabled={readOnly || !l.materialId} value={l.supplierId} onChange={(e) => p.patchLayer(l.seq, { supplierId: e.target.value })}>
                          <option value="">Select supplier…</option>
                          {suppliers.filter((s) => s.status === "Active").map((s) => (
                            <option key={s.id} value={s.id}>{s.name}{l.materialId && !applicableRate(rates, s.id, l.materialId, costing.rateDate) ? " – Rate Not Available" : ""}</option>
                          ))}
                        </SelectBox>
                      </td>
                      <td>{modified(l) ? <Badge variant="warning">Modified</Badge> : <Badge variant="neutral">Original</Badge>}</td>
                      <td>{!readOnly ? <Button size="sm" variant="ghost" onClick={() => p.resetLayer(l.seq)}><RotateCcwIcon /> Reset</Button> : null}</td>
                    </tr>
                  );
                })}
              </MiniTable>
              <p className="text-muted-foreground text-xs">Changing GSM/BF resolves a matching Raw Material Master record, then refreshes supplier rates, weights, strength, cost and selling price. Customer SKU Master GSM/BF are never overwritten.</p>
            </Section>
          ) : null}

          {tab === "Alternatives" ? (
            <Section title="D · Alternative Paper Combinations" subtitle="Candidates are suggestions only — nothing is applied or finalized automatically" collapsible={false} right={<Illustrative />}>
              <Grid cols={4}>
                <ReadValue label="Required Strength" value={product.bursting} unit="kg/cm²" align="right" />
                <Field label="Minimum GSM"><NumberInput value={filters.minGsm} onChange={(v) => setFilters((f) => ({ ...f, minGsm: v }))} /></Field>
                <Field label="Maximum GSM"><NumberInput value={filters.maxGsm} onChange={(v) => setFilters((f) => ({ ...f, maxGsm: v }))} /></Field>
                <Field label="Optimization Objective">
                  <SelectBox value={filters.objective} onChange={(e) => setFilters((f) => ({ ...f, objective: e.target.value as (typeof OBJECTIVES)[number] }))}>
                    {OBJECTIVES.map((o) => <option key={o}>{o}</option>)}
                  </SelectBox>
                </Field>
                <Field label="Minimum BF"><NumberInput value={filters.minBf} onChange={(v) => setFilters((f) => ({ ...f, minBf: v }))} /></Field>
                <Field label="Maximum BF"><NumberInput value={filters.maxBf} onChange={(v) => setFilters((f) => ({ ...f, maxBf: v }))} /></Field>
                <div className="sm:col-span-2">
                  <p className="text-muted-foreground mb-1.5 text-xs font-medium">Allowed paper grades</p>
                  <div className="flex flex-wrap gap-3 text-sm">
                    {["Kraft Liner", "Test Liner", "White Top Kraft", "Kraft Fluting"].map((t) => (
                      <label key={t} className="flex items-center gap-1.5">
                        <input type="checkbox" checked={filters.types.includes(t)} onChange={(e) => setFilters((f) => ({ ...f, types: e.target.checked ? [...f.types, t] : f.types.filter((x) => x !== t) }))} /> {t}
                      </label>
                    ))}
                  </div>
                </div>
              </Grid>
              <Button onClick={findAlternatives} disabled={readOnly}><SearchIcon /> Find Alternatives</Button>
              {candidates === null ? null : candidates.length === 0 ? (
                <Notice>No alternative paper combination meets the selected requirements. You can still modify the paper layers manually in the Paper Grades tab.</Notice>
              ) : (
                <MiniTable head={[{ label: "Ref" }, { label: "GSM combination" }, { label: "BF combination" }, { label: "Board weight", align: "right" }, { label: "Est. strength", align: "right" }, { label: "Quality" }, { label: "Mfg cost / box", align: "right" }, { label: "Savings / box", align: "right" }, { label: "" }]}>
                  {candidates.map((c, i) => (
                    <tr key={c.key}>
                      <td>ALT-{String(i + 1).padStart(2, "0")}</td>
                      <td className="text-xs">{c.layers.map((l) => l.gsm).join(" / ")}</td>
                      <td className="text-xs">{c.layers.map((l) => l.bf).join(" / ")}</td>
                      <td className="text-right tabular-nums">{kg(c.result.boardWeight)}</td>
                      <td className="text-right tabular-nums">{c.strength}</td>
                      <td><StatusPill status={c.quality} /></td>
                      <td className="text-right tabular-nums">{inr(c.result.mfgCost)}</td>
                      <td className="text-right tabular-nums">{signedInr(original.mfgCost - c.result.mfgCost)}</td>
                      <td><Button size="sm" variant="outline" disabled={readOnly} onClick={() => { p.setLayers(c.layers); setTab("Paper Grades"); toast.success("Combination applied. Review and recalculate before saving."); }}>Apply Combination</Button></td>
                    </tr>
                  ))}
                </MiniTable>
              )}
            </Section>
          ) : null}

          {tab === "Quality & Weight" ? (
            <>
              <Section title="E · Strength & Quality Evaluation" subtitle="Theoretical and practical results are kept separate" collapsible={false} right={<Illustrative>Demo estimate</Illustrative>}>
                <MiniTable head={[{ label: "Parameter" }, { label: "Original", align: "right" }, { label: "Revised", align: "right" }, { label: "Result", align: "right" }]}>
                  {rowCmp("Required Bursting Strength", `${product.bursting}`, `${product.bursting}`, false, "Same target")}
                  {rowCmp("Theoretical Bursting (kg/cm²)", `${p.origStrength ?? "—"}`, `${p.revStrength ?? "—"}`, p.origStrength !== p.revStrength, quality === "Not Evaluated" ? "Not Evaluated" : p.revStrength !== null && p.revStrength >= product.bursting ? "Meets target" : "Below target")}
                  {rowCmp("Theoretical ECT", product.ect ? "If available" : "N/A", "Not Evaluated", false)}
                  {rowCmp("Theoretical BCT", product.bct ? "If available" : "N/A", "Not Evaluated", false)}
                </MiniTable>
                <Grid cols={3}>
                  <StatCard label="Theoretical Result" value={p.revStrength !== null && p.revStrength >= product.bursting ? "Meets Target" : "Below Target"} tone={p.revStrength !== null && p.revStrength >= product.bursting ? "success" : "destructive"} />
                  <StatCard label="Practical Result" value={tests.performed ? "Recorded" : p.testRequired ? "Pending Test" : "Not required"} tone={tests.performed ? "success" : p.testRequired ? "warning" : "neutral"} />
                  <StatCard label="Overall Evaluation" value={quality} tone={resultTone} hint="Estimated strength is never equal to laboratory strength" />
                </Grid>
                <p className="text-sm font-medium">Practical test details</p>
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" disabled={readOnly} checked={tests.performed} onChange={(e) => p.update({ tests: { ...tests, performed: e.target.checked } })} /> Practical test performed
                </label>
                {tests.performed ? (
                  <Grid cols={4}>
                    <Field label="Test Date"><Input type="date" disabled={readOnly} value={tests.date} onChange={(e) => p.update({ tests: { ...tests, date: e.target.value } })} /></Field>
                    <Field label="Test Type">
                      <SelectBox disabled={readOnly} value={tests.type} onChange={(e) => p.update({ tests: { ...tests, type: e.target.value } })}>
                        {["Bursting Strength Test", "Edge Crush Test (ECT)", "Box Compression Test (BCT)", "Other Applicable Test"].map((t) => <option key={t}>{t}</option>)}
                      </SelectBox>
                    </Field>
                    <Field label="Tested Bursting Strength"><NumberInput disabled={readOnly} value={tests.bursting ?? Number.NaN} onChange={(v) => p.update({ tests: { ...tests, bursting: v } })} /></Field>
                    {product.ect !== null ? <Field label="Tested ECT"><NumberInput disabled={readOnly} value={tests.ect ?? Number.NaN} onChange={(v) => p.update({ tests: { ...tests, ect: v } })} /></Field> : null}
                    {product.bct !== null ? <Field label="Tested BCT"><NumberInput disabled={readOnly} value={tests.bct ?? Number.NaN} onChange={(v) => p.update({ tests: { ...tests, bct: v } })} /></Field> : null}
                    <Field label="Sample Reference"><Input disabled={readOnly} value={tests.ref} onChange={(e) => p.update({ tests: { ...tests, ref: e.target.value } })} /></Field>
                    <Field label="Test Remarks" className="sm:col-span-2"><Input disabled={readOnly} value={tests.remarks} onChange={(e) => p.update({ tests: { ...tests, remarks: e.target.value } })} /></Field>
                  </Grid>
                ) : null}
              </Section>

              <Section title="F · Weight & Paper Consumption" subtitle="Layer-wise consumption and overall comparison" collapsible={false}>
                <MiniTable head={[{ label: "Layer" }, { label: "Original GSM", align: "right" }, { label: "Revised GSM", align: "right" }, { label: "Original kg/box", align: "right" }, { label: "Revised kg/box", align: "right" }, { label: "Original total kg", align: "right" }, { label: "Revised total kg", align: "right" }, { label: "Difference", align: "right" }]}>
                  {layers.map((l) => {
                    const o = original.layerWeights.find((x) => x.seq === l.seq);
                    const r = revised.layerWeights.find((x) => x.seq === l.seq);
                    const ol = originalLayers.find((x) => x.seq === l.seq);
                    return (
                      <tr key={l.seq} className={cn(ol && ol.gsm !== l.gsm && "bg-warning/10")}>
                        <td className="font-medium">{l.name}</td><td className="text-right">{ol?.gsm}</td><td className="text-right">{l.gsm}</td>
                        <td className="text-right tabular-nums">{kg(o?.kgPerBox)}</td><td className="text-right tabular-nums">{kg(r?.kgPerBox)}</td>
                        <td className="text-right tabular-nums">{kg((o?.kgPerBox ?? 0) * costing.qty, 1)}</td><td className="text-right tabular-nums">{kg((r?.kgPerBox ?? 0) * costing.qty, 1)}</td>
                        <td className="text-right tabular-nums">{kg((r?.kgPerBox ?? 0) - (o?.kgPerBox ?? 0))}</td>
                      </tr>
                    );
                  })}
                </MiniTable>
                <MiniTable head={[{ label: "Parameter" }, { label: "Original", align: "right" }, { label: "Revised", align: "right" }, { label: "Difference", align: "right" }]}>
                  {([["Board Weight / Box", original.boardWeight, revised.boardWeight], ["Finished Box Weight", original.finishedBoxWeight, revised.finishedBoxWeight], ["Wastage Weight / Box", original.wastageWeight, revised.wastageWeight], ["Total Material / Box", original.materialWeightPerBox, revised.materialWeightPerBox], ["Total Material Requirement", original.totalMaterialKg, revised.totalMaterialKg]] as const).map(([label, o, r]) =>
                    rowCmp(label, kg(o, label.startsWith("Total Material Req") ? 1 : 3), kg(r, label.startsWith("Total Material Req") ? 1 : 3), o !== r, `${r - o >= 0 ? "+" : "−"}${kg(Math.abs(r - o), label.startsWith("Total Material Req") ? 1 : 3)} (${o ? pct(((r - o) / o) * 100) : "—"})`),
                  )}
                </MiniTable>
              </Section>
            </>
          ) : null}

          {tab === "Supplier Costs" ? (
            <Section title="G · Supplier Rate Comparison" subtitle="Revised materials are costed with explicitly selected supplier rates" collapsible={false}>
              {p.errors.rates ? <Notice tone="destructive">{p.errors.rates}</Notice> : null}
              <MiniTable head={[{ label: "Layer" }, { label: "Revised Material" }, { label: "Spec" }, { label: "Consumption / Box", align: "right" }, { label: "Supplier" }, { label: "Rate (₹/kg)", align: "right" }, { label: "Effective" }, { label: "Paper Cost / Box", align: "right" }, { label: "Original Rate", align: "right" }, { label: "" }]}>
                {layers.map((l) => {
                  const m = materials.find((x) => x.id === l.materialId);
                  const found = l.supplierId && l.materialId ? applicableRate(rates, l.supplierId, l.materialId, costing.rateDate) : null;
                  const rw = revised.layerWeights.find((x) => x.seq === l.seq);
                  const ow = original.layerWeights.find((x) => x.seq === l.seq);
                  return (
                    <tr key={l.seq}>
                      <td className="font-medium">{l.name}</td><td>{m?.code ?? "—"}</td>
                      <td className="text-xs">{l.gsm} GSM / {l.bf} BF{m ? ` / ${m.shade} / ${m.width} cm` : ""}</td>
                      <td className="text-right tabular-nums">{kg(rw?.kgPerBox)}</td>
                      <td>{suppliers.find((s) => s.id === l.supplierId)?.name ?? "—"}</td>
                      <td className="text-right tabular-nums">{found ? inr(found.perKg) : <Badge variant="destructive">Rate Not Available</Badge>}</td>
                      <td>{found ? dmy(found.rate.from) : "—"}</td>
                      <td className="text-right tabular-nums">{rw?.cost !== null && rw?.cost !== undefined ? inr(rw.cost, 3) : "—"}</td>
                      <td className="text-right tabular-nums">{ow?.rate ? inr(ow.rate) : "—"}</td>
                      <td><Button size="sm" variant="outline" disabled={!l.materialId} onClick={() => p.setCompareSeq(l.seq)}>Compare Rates</Button></td>
                    </tr>
                  );
                })}
              </MiniTable>
              <p className="text-muted-foreground text-xs">Original rates stay visible for comparison. Changing the revised supplier never changes the original costing.</p>
            </Section>
          ) : null}

          {tab === "Cost Comparison" ? (
            <>
              <Section title="H · Manufacturing Cost Recalculation" subtitle="Only affected charges are recalculated" collapsible={false}>
                <MiniTable head={[{ label: "Cost Component" }, { label: "Original / Box", align: "right" }, { label: "Revised / Box", align: "right" }, { label: "Difference", align: "right" }]}>
                  {costRows.map(([label, o, r]) => rowCmp(label, inr(o, 3), inr(r, 3), Math.abs(o - r) > 1e-9, signedInr(r - o, 3)))}
                  <tr className="font-semibold"><td>Manufacturing Cost</td><td className="text-right tabular-nums">{inr(original.mfgCost, 3)}</td><td className="text-right tabular-nums">{inr(revised.mfgCost, 3)}</td><td className="text-right"><CostDifference diff={diff} /></td></tr>
                  {rowCmp("Customer Profit", inr(original.profitPerBox, 3), inr(revised.profitPerBox, 3), Math.abs(original.profitPerBox - revised.profitPerBox) > 1e-9, signedInr(revised.profitPerBox - original.profitPerBox, 3))}
                  <tr className="font-semibold"><td>Selling Price</td><td className="text-right tabular-nums">{inr(original.sellingPrice, 3)}</td><td className="text-right tabular-nums">{inr(revised.sellingPrice, 3)}</td><td className="text-right tabular-nums">{signedInr(revised.sellingPrice - original.sellingPrice, 3)}</td></tr>
                </MiniTable>
              </Section>

              <Section title="I · Customer Profit & Revised Selling Price" subtitle="Profit configuration is carried forward from the original costing" collapsible={false}>
                <Grid cols={4}>
                  <ReadValue label="Original Profit Type" value={costing.snapshot?.profitType ?? mapping?.profitType ?? "—"} />
                  <ReadValue label="Configured Profit Value" value={costing.snapshot?.profitValue ?? mapping?.profitValue ?? "—"} align="right" />
                  <ReadValue label="Revised Profit / Box" value={inr(revised.profitPerBox, 3)} align="right" />
                  <ReadValue label="Suggested Selling Price / Box" value={inr(revised.sellingPrice)} align="right" strong />
                </Grid>
                <Grid cols={4}>
                  <Field label="Manual Final Selling Price / Box (₹)" hint="Optional — leave blank to use the suggested price">
                    <NumberInput value={draft.finalPriceOverride ?? 0} disabled={readOnly} step="0.01" onChange={(v) => p.update({ finalPriceOverride: v > 0 ? v : null })} />
                  </Field>
                  <Field label="Override Reason" className="sm:col-span-2">
                    <Input value={draft.overrideReason ?? ""} disabled={readOnly || !draft.finalPriceOverride} placeholder="Why the price differs from the suggestion" onChange={(e) => p.update({ overrideReason: e.target.value })} />
                  </Field>
                  <ReadValue label="Final Selling Price / Box" value={inr(draft.finalPriceOverride && draft.finalPriceOverride > 0 ? draft.finalPriceOverride : revised.sellingPrice)} align="right" strong />
                </Grid>
                {draft.finalPriceOverride && draft.finalPriceOverride > 0 ? (
                  <Notice tone={draft.finalPriceOverride < revised.mfgCost ? "warning" : "info"}>
                    {draft.finalPriceOverride < revised.mfgCost
                      ? "The final price is below the manufacturing cost per box — this sells at a loss."
                      : `Margin over manufacturing cost: ${inr(draft.finalPriceOverride - revised.mfgCost, 3)} / box (suggested: ${inr(revised.sellingPrice - revised.mfgCost, 3)}).`}
                  </Notice>
                ) : null}
              </Section>

              <Section title="J · Original vs Revised Comparison" subtitle="Technical and financial results side by side" collapsible={false}>
                {diff < 0 && quality !== "Meets Target" ? <Notice tone="warning">This scenario saves cost, but its quality result is <strong>{quality}</strong> — it should not be treated as a successful saving.</Notice> : null}
                <Grid cols={4}>
                  <StatCard label="Original Mfg Cost / Box" value={inr(original.mfgCost)} />
                  <StatCard label="Revised Mfg Cost / Box" value={inr(revised.mfgCost)} />
                  <StatCard label="Cost Difference / Box" value={<CostDifference diff={diff} />} hint={`${pctDiff >= 0 ? "+" : "−"}${Math.abs(pctDiff).toFixed(2)}%`} />
                  <StatCard label="Revised Quality Result" value={quality} tone={resultTone} />
                  <StatCard label="Original Selling Price" value={inr(original.sellingPrice)} />
                  <StatCard label="Revised Selling Price" value={inr(revised.sellingPrice)} />
                  <StatCard label="Selling Price Difference" value={signedInr(revised.sellingPrice - original.sellingPrice)} />
                  <StatCard label="Total Cost Difference" value={signedInr(diff * costing.qty, 0)} hint={`for ${costing.qty.toLocaleString("en-IN")} boxes`} />
                </Grid>
                <p className="text-sm font-medium">J1 · Paper specification comparison</p>
                <MiniTable head={[{ label: "Layer" }, { label: "Original GSM / BF" }, { label: "Revised GSM / BF" }, { label: "Original material" }, { label: "Revised material" }]}>
                  {layers.map((l) => {
                    const o = originalLayers.find((x) => x.seq === l.seq)!;
                    return (
                      <tr key={l.seq} className={cn(modified(l) && "bg-warning/10")}>
                        <td>{l.name}</td><td>{o.gsm} / {o.bf}</td><td className={modified(l) ? "font-semibold" : ""}>{l.gsm} / {l.bf}</td>
                        <td>{materials.find((m) => m.id === o.materialId)?.code}</td><td>{materials.find((m) => m.id === l.materialId)?.code ?? "Unresolved"}</td>
                      </tr>
                    );
                  })}
                </MiniTable>
              </Section>
            </>
          ) : null}

          {tab === "Revisions" ? (
            <Section title="K · Revision History" subtitle={`All scenarios for ${costing.no}`} collapsible={false}>
              <MiniTable head={[{ label: "Revision" }, { label: "Re-Engineering No." }, { label: "Date" }, { label: "Revised combination (GSM)" }, { label: "Quality" }, { label: "Revised cost / box", align: "right" }, { label: "Difference", align: "right" }, { label: "Selling price", align: "right" }, { label: "Status" }, { label: "" }]}>
                {siblings.map((r) => (
                  <tr key={r.id} className={cn(r.id === draft.id && "bg-primary/5")}>
                    <td>{r.revNo}</td><td>{r.no}</td><td>{dmy(r.date)}</td><td className="text-xs">{r.layers.map((l) => l.gsm).join(" / ")}</td>
                    <td><StatusPill status={r.quality} /></td><td className="text-right tabular-nums">{inr(r.result?.mfgCost)}</td>
                    <td className="text-right"><CostDifference diff={(r.result?.mfgCost ?? 0) - original.mfgCost} /></td><td className="text-right tabular-nums">{inr(r.result?.sellingPrice)}</td>
                    <td><StatusPill status={r.status} /></td>
                    <td className="space-x-1 whitespace-nowrap">
                      <Button size="sm" variant="outline" onClick={() => router.push(`${ROUTES.REENGINEERING}/${r.id}`)}>View</Button>
                      <Button size="sm" variant="ghost" onClick={() => router.push(`${ROUTES.REENGINEERING}/${r.id}?tab=Cost+Comparison`)}>Compare</Button>
                    </td>
                  </tr>
                ))}
              </MiniTable>
              <p className="text-muted-foreground text-xs">Each revision keeps its own paper layers, supplier rates, quality results, weight, cost and selling price. Earlier revisions are never overwritten.</p>
            </Section>
          ) : null}
        </div>

        <aside className="xl:sticky xl:top-20" aria-label="Re-engineering summary">
          <Card className="space-y-3 p-4">
            <p className="text-sm font-semibold">Revision Summary</p>
            <SumRow k="Original mfg cost / box" v={inr(original.mfgCost, 3)} />
            <SumRow k="Revised mfg cost / box" v={inr(revised.mfgCost, 3)} />
            <div className="border-border border-t pt-3">
              <p className="text-muted-foreground mb-1 text-xs">Cost difference / box</p>
              <CostDifference diff={diff} />
            </div>
            <div className="border-border space-y-1 border-t pt-3">
              <p className="text-muted-foreground text-xs">Quality result (kept separate from cost)</p>
              <StatusPill status={quality} />
            </div>
            <div className="border-border border-t pt-3">
              <p className="text-muted-foreground text-xs">{draft.finalPriceOverride ? "Final selling price / box (manual)" : "Suggested selling price / box"}</p>
              <p className="text-primary text-3xl font-semibold tabular-nums">{inr(draft.finalPriceOverride && draft.finalPriceOverride > 0 ? draft.finalPriceOverride : revised.sellingPrice)}</p>
              <p className="text-muted-foreground text-xs">Original {inr(original.sellingPrice)}</p>
            </div>
          </Card>
        </aside>
      </div>

      {!readOnly ? (
        <StickyBar>
          <Button variant="ghost" onClick={() => p.setLayers(originalLayers)}><RotateCcwIcon /> Reset Changes</Button>
          <Button variant="secondary" onClick={() => toast.success("Quality, weight, cost and selling price recalculated.")}><CalculatorIcon /> Recalculate</Button>
          <Button variant="outline" onClick={p.saveDraft}><SaveIcon /> Save Draft</Button>
          <ConfirmDialog
            trigger={<Button><CheckCircle2Icon /> Finalize Revision</Button>}
            title="Finalize this revision?"
            description="The revision becomes read-only. Finalizing never changes the Customer SKU Master, BOM or the original costing."
            confirmLabel="Finalize"
            onConfirm={p.finalize}
          />
        </StickyBar>
      ) : null}

      <Drawer open={p.compareSeq !== null} onOpenChange={(o) => !o && p.setCompareSeq(null)} title={compareMaterial ? `Compare rates · ${compareMaterial.code}` : "Compare rates"} description={compareMaterial ? `${compareMaterial.gsm} GSM / ${compareMaterial.bf} BF / ${compareMaterial.shade} / ${compareMaterial.width} cm · as of ${dmy(costing.rateDate)}` : ""}>
        <div className="space-y-2">
          {compareRows.map(({ s, found }) => (
            <div key={s.id} className={cn("border-border flex items-center justify-between gap-3 rounded-lg border p-3", found && found.perKg === lowest && "border-success bg-success/5")}>
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{s.name}</p>
                <p className="text-muted-foreground text-xs">{found ? `${found.rate.rate} ${found.rate.uom} · ${inr(normalizedPerKg(found.rate))}/kg · from ${dmy(found.rate.from)}` : "Rate Not Available"}</p>
                {found && found.perKg === lowest ? <Badge variant="success" className="mt-1">Lowest comparable rate</Badge> : null}
              </div>
              <Button size="sm" variant="outline" disabled={!found || readOnly} onClick={() => { if (p.compareSeq !== null) p.patchLayer(p.compareSeq, { supplierId: s.id }); p.setCompareSeq(null); }}>Select</Button>
            </div>
          ))}
        </div>
      </Drawer>
    </>
  );
}

function SumRow({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex items-center justify-between gap-3 text-sm">
      <span className="text-muted-foreground">{k}</span>
      <span className="font-medium tabular-nums">{v}</span>
    </div>
  );
}
