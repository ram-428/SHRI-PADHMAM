"use client";

import { CalculatorIcon, CheckCircle2Icon, FlaskConicalIcon, HistoryIcon, PlusIcon, SaveIcon, Trash2Icon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { toast } from "sonner";

import {
  Drawer,
  Field,
  Grid,
  Illustrative,
  MiniTable,
  Notice,
  NumberInput,
  PageTitle,
  ReadValue,
  Section,
  SelectBox,
  StatCard,
  StatusPill,
  StickyBar,
} from "@/components/mfg/kit";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ROUTES } from "@/constants/routes";
import { cn } from "@/lib/utils";

import {
  applicableRate,
  boxSpec,
  computeCosting,
  costingToInput,
  ILLUSTRATIVE_TAKEUP,
  JOINT_ALLOWANCE_MM,
  normalizedPerKg,
  TRIM_ALLOWANCE_MM,
} from "../calc";
import { newCostingDefaults, pickSuppliers } from "../data";
import { boxQty, dmy, inr, kg, num, pct, todayIso } from "../format";
import { newId, nextNumber, useAppStore } from "../store";
import { listHref } from "../use-filters";
import type { AccessoryRow, Costing } from "../types";

const SECTIONS = [
  ["A", "Header"], ["B", "Box Specs"], ["C", "Paper Layers"], ["D", "Size & Weight"], ["E", "Supplier Costing"],
  ["F", "Accessories"], ["G", "Conversion"], ["H", "Freight"], ["I", "Profit"], ["J", "Summary"], ["K", "Reverse Costing"],
] as const;

const ACCESSORY_TYPES = ["Inner Partition", "Separator / Divider", "Corrugated Pad", "Corrugated Insert", "Other"];

export function CostingWorkspace({ id, mode }: { id?: string; mode: "create" | "edit" | "view" }) {
  const store = useAppStore();
  const { customers, products, materials, suppliers, rates, vehicles, costings, revisions } = store;
  const router = useRouter();

  const existing = id ? costings.find((c) => c.id === id) : undefined;
  const effectiveMode = existing?.status === "Finalized" ? "view" : mode;
  const readOnly = effectiveMode === "view";

  const [draft, setDraft] = useState<Costing>(() =>
    existing
      ? structuredClone(existing)
      : {
          id: newId("cst"),
          no: nextNumber("CST", costings.map((c) => c.no)),
          date: todayIso(),
          customerId: "", productId: "", qty: 0, status: "Draft", remarks: "", preparedBy: "Ramesh Kumar",
          supplierByLayer: {}, rateDate: todayIso(), accessories: [], conversion: [], printingRate: 0,
          freight: { applicable: true, deliveryLocation: "", dispatchLocation: "Shri Padhmam Manufacturing – Main Plant", mode: "Hired Vehicle", vehicleId: "v2", tripRate: 7500 },
          wastagePct: 5, result: null, snapshot: null, costingType: "Standard", targetPrice: null,
        },
  );
  const [stale, setStale] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pendingChange, setPendingChange] = useState<null | (() => void)>(null);
  const [compareSeq, setCompareSeq] = useState<number | null>(null);
  const [formulaOpen, setFormulaOpen] = useState(false);

  const customer = customers.find((c) => c.id === draft.customerId);
  const product = products.find((p) => p.id === draft.productId);
  const mapping = customer?.products.find((m) => m.productId === draft.productId) ?? null;
  const productOptions = customer ? customer.products.filter((m) => m.status === "Active").map((m) => products.find((p) => p.id === m.productId)).filter((p) => p && p.status === "Active") : [];
  const result = draft.result;
  const noProducts = customer && productOptions.length === 0;
  const vehicle = vehicles.find((v) => v.id === draft.freight.vehicleId);

  const patch = (changes: Partial<Costing>) => {
    setDraft((d) => ({ ...d, ...changes }));
    setStale(true);
    setErrors({});
  };

  const guard = (apply: () => void) => {
    if (draft.result) setPendingChange(() => apply);
    else apply();
  };

  const selectCustomer = (customerId: string) =>
    guard(() => {
      const loc = customers.find((c) => c.id === customerId)?.deliveryLocations.find((l) => l.isDefault)?.name ?? "";
      setDraft((d) => ({ ...d, customerId, productId: "", result: null, supplierByLayer: {}, conversion: [], accessories: [], freight: { ...d.freight, deliveryLocation: loc } }));
      setStale(false);
    });

  const selectProduct = (productId: string) =>
    guard(() => {
      const p = products.find((x) => x.id === productId);
      if (!p) return;
      const defaults = newCostingDefaults(p);
      const veh = vehicles.find((v) => v.id === defaults.freight.vehicleId);
      setDraft((d) => ({
        ...d, productId, result: null, ...defaults,
        freight: { ...defaults.freight, tripRate: veh?.tripRate ?? 0, deliveryLocation: d.freight.deliveryLocation },
        supplierByLayer: pickSuppliers(p, rates, materials, d.rateDate),
      }));
      setStale(false);
    });

  const ctxFor = (d: Costing) => ({ product: products.find((p) => p.id === d.productId)!, materials, rates, vehicles, mapping });

  const calculate = (silent = false): Costing | null => {
    const e: Record<string, string> = {};
    if (!draft.customerId) e.customer = "Select a customer.";
    if (!draft.productId) e.product = "Select a product associated with the customer.";
    if (!Number.isInteger(draft.qty) || draft.qty <= 0) e.qty = "Quantity must be a positive whole number.";
    if (draft.costingType === "Reverse" && (!draft.targetPrice || draft.targetPrice <= 0)) e.target = "Enter a positive target selling price.";
    if (Object.keys(e).length) {
      setErrors(e);
      if (!silent) toast.error("Complete the mandatory header fields first.");
      return null;
    }
    const withResult = { ...draft, result: computeCosting(costingToInput(draft), ctxFor(draft)) };
    setDraft(withResult);
    setStale(false);
    if (!silent) toast.success("Costing calculated (illustrative formulas).");
    return withResult;
  };

  const persist = (next: Costing) => {
    store.save("costings", next);
  };

  const saveDraft = () => {
    const e: Record<string, string> = {};
    if (!draft.customerId) e.customer = "Select a customer.";
    if (!draft.productId) e.product = "Select a product.";
    if (Object.keys(e).length) {
      setErrors(e);
      toast.error("Customer and product are required to save.");
      return;
    }
    persist({ ...draft, status: "Draft" });
    toast.success(`${draft.no} saved as draft.`);
    if (!existing) router.replace(`${ROUTES.COSTING}/${draft.id}?mode=edit`);
  };

  const finalize = () => {
    const calculated = stale || !draft.result ? calculate(true) : draft;
    if (!calculated?.result) {
      toast.error("Complete the highlighted fields before finalizing.");
      return;
    }
    if (calculated.result.missingRates.length) {
      toast.error(`Rate Not Available for: ${calculated.result.missingRates.join(", ")}. Select a supplier with a valid rate.`);
      return;
    }
    persist({
      ...calculated,
      status: "Finalized",
      snapshot: mapping ? { profitType: mapping.profitType, profitValue: mapping.profitValue, customerItemCode: mapping.customerItemCode, paramVersion: "CFG-2026-V1" } : null,
    });
    toast.success(`${calculated.no} finalized. It is now read-only.`);
    router.push(listHref(ROUTES.COSTING));
  };

  const updateAccessory = (rowId: string, changes: Partial<AccessoryRow>) =>
    patch({ accessories: draft.accessories.map((a) => (a.id === rowId ? { ...a, ...changes } : a)) });

  const paperMaterials = materials.filter((m) => m.category === "Paper" && m.status === "Active");
  const revCount = revisions.filter((r) => r.costingId === draft.id).length;
  const compareLayer = product?.layers.find((l) => l.seq === compareSeq);
  const compareMaterial = compareLayer ? materials.find((m) => m.id === compareLayer.materialId) : null;

  const comparison = useMemo(() => {
    if (!compareMaterial) return [];
    return suppliers
      .map((s) => ({ s, found: applicableRate(rates, s.id, compareMaterial.id, draft.rateDate) }))
      .sort((a, b) => (a.found?.perKg ?? Infinity) - (b.found?.perKg ?? Infinity));
  }, [compareMaterial, suppliers, rates, draft.rateDate]);
  const lowest = comparison.find((c) => c.found)?.found?.perKg;

  const title = existing ? existing.no : "New Costing";

  return (
    <>
      <PageTitle
        back={{ href: listHref(ROUTES.COSTING), label: "Back to Costing List" }}
        title={`${title}${customer ? ` · ${customer.name}` : ""}`}
        description={product ? `${product.sku} – ${product.name} · ${boxSpec(product)}` : "Select a customer and product to load the specification."}
        actions={
          <>
            <StatusPill status={draft.status} />
            {readOnly ? <Badge variant="info">Read-only</Badge> : <Badge variant="outline">{effectiveMode === "create" ? "Create" : "Edit"} mode</Badge>}
            {existing ? (
              <>
                <Button variant="outline" size="sm" onClick={() => router.push(`${ROUTES.REENGINEERING_NEW}?costing=${draft.id}`)}>
                  <FlaskConicalIcon /> Re-Engineer
                </Button>
                {revCount > 0 ? (
                  <Button variant="outline" size="sm" onClick={() => router.push(`${ROUTES.REENGINEERING}?costing=${draft.id}`)}>
                    <HistoryIcon /> Revision History ({revCount})
                  </Button>
                ) : null}
              </>
            ) : null}
          </>
        }
      />

      {readOnly ? (
        <Notice>
          Finalized costings are historical records. Product specifications, supplier rates and profit captured at finalization stay unchanged even if the masters are updated later.
          {existing?.snapshot ? ` Snapshot: ${existing.snapshot.profitType} ${existing.snapshot.profitValue}, configuration ${existing.snapshot.paramVersion}.` : ""}
        </Notice>
      ) : null}
      <Notice tone="warning">All calculations on this screen use <strong>illustrative placeholder formulas</strong> — the client’s verified engineering formulas are pending.</Notice>

      <nav aria-label="Workspace sections" className="flex flex-wrap gap-1.5">
        {SECTIONS.filter(([k]) => k !== "K" || draft.costingType === "Reverse").map(([k, label]) => (
          <a key={k} href={`#sec-${k}`} className="border-border bg-card hover:border-primary hover:text-primary rounded-full border px-3 py-1 text-xs font-medium">
            {k} · {label}
          </a>
        ))}
      </nav>

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="min-w-0 space-y-4">
          {/* A */}
          <Section id="sec-A" title="A · Costing Header" subtitle="Customer, product and costing quantity">
            <Grid cols={4}>
              <ReadValue label="Costing Number" value={draft.no} />
              <Field label="Costing Date" required>
                <Input type="date" value={draft.date} disabled={readOnly} onChange={(e) => patch({ date: e.target.value, rateDate: e.target.value })} />
              </Field>
              <Field label="Customer" required error={errors.customer}>
                <SelectBox value={draft.customerId} disabled={readOnly} onChange={(e) => selectCustomer(e.target.value)}>
                  <option value="">Select customer…</option>
                  {customers.filter((c) => c.status === "Active" || c.id === draft.customerId).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </SelectBox>
              </Field>
              <Field label="Product / SKU" required error={errors.product}>
                <SelectBox value={draft.productId} disabled={readOnly || !customer || Boolean(noProducts)} onChange={(e) => selectProduct(e.target.value)}>
                  <option value="">{customer ? "Select product…" : "Select a customer first"}</option>
                  {productOptions.map((p) => p && <option key={p.id} value={p.id}>{p.sku} – {p.name}</option>)}
                </SelectBox>
              </Field>
              <ReadValue label="Customer Item Code" value={mapping?.customerItemCode ?? "—"} />
              <ReadValue label="Product Description" value={product?.name ?? "—"} className="sm:col-span-2" />
              <Field label="Costing Quantity" required error={errors.qty} hint="Number of finished boxes">
                <NumberInput value={draft.qty} disabled={readOnly} step="1" onChange={(qty) => patch({ qty })} />
              </Field>
              <ReadValue label="Quantity UOM" value="Boxes / Nos" />
              <Field label="Costing Type" hint="Reverse works back from the customer target price">
                <SelectBox value={draft.costingType ?? "Standard"} disabled={readOnly} onChange={(e) => patch({ costingType: e.target.value as "Standard" | "Reverse" })}>
                  <option>Standard</option>
                  <option>Reverse</option>
                </SelectBox>
              </Field>
              <ReadValue label="Costing Status" value={draft.status} />
              <ReadValue label="Prepared By" value={draft.preparedBy} />
              <Field label="Costing Remarks" className="sm:col-span-2 lg:col-span-4">
                <Textarea rows={2} value={draft.remarks} disabled={readOnly} onChange={(e) => patch({ remarks: e.target.value })} placeholder="Internal notes" />
              </Field>
            </Grid>
            {noProducts ? <Notice tone="warning">No products are associated with this customer. Please configure the product association in Customer Master.</Notice> : null}
          </Section>

          {product ? (
            <>
              {/* B */}
              <Section id="sec-B" title="B · Box Specifications" subtitle="Loaded from Product Master — read-only during costing">
                <Grid cols={4}>
                  <ReadValue label="Product Code / SKU" value={product.sku} />
                  <ReadValue label="Box Type" value={product.boxType} className="sm:col-span-2" />
                  <ReadValue label="Dimension Type" value={product.dimType} />
                  <ReadValue label="Length" value={product.length} unit={product.uom} align="right" />
                  <ReadValue label="Breadth / Width" value={product.breadth} unit={product.uom} align="right" />
                  <ReadValue label="Height" value={product.height} unit={product.uom} align="right" />
                  <ReadValue label="Number of Ply" value={`${product.ply}-Ply`} />
                  <ReadValue label="Flute Type" value={product.flute} />
                  <ReadValue label="Bursting Strength Req." value={product.bursting} unit="kg/cm²" align="right" />
                  <ReadValue label="Feasibility Status" value={product.feasibility} />
                </Grid>
                <p className="text-sm font-medium">Printing specifications</p>
                <Grid cols={4}>
                  <ReadValue label="Print Type" value={product.printing.type} />
                  <ReadValue label="Number of Print Colours" value={product.printing.required ? product.printing.colours : "—"} align="right" />
                  <ReadValue label="Print Ink Colour" value={product.printing.ink} />
                  <ReadValue label="Printing Method" value={product.printing.method} />
                </Grid>
              </Section>

              {/* C */}
              <Section id="sec-C" title="C · Paper Layer Configuration" subtitle={`${product.ply}-ply structure from the Customer SKU Master, in master order`}>
                <MiniTable head={[{ label: "Seq" }, { label: "Layer" }, { label: "Material Code" }, { label: "Paper Type" }, { label: "GSM", align: "right" }, { label: "BF", align: "right" }, { label: "Shade" }, { label: "Flute Take-up", align: "right" }, { label: "Width (cm)", align: "right" }, { label: "Consumption / Box", align: "right" }]}>
                  {product.layers.map((l) => {
                    const m = materials.find((x) => x.id === l.materialId);
                    const lw = result?.layerWeights.find((x) => x.seq === l.seq);
                    return (
                      <tr key={l.seq}>
                        <td>{l.seq}</td><td className="font-medium">{l.name}</td><td>{m?.code}</td><td>{m?.paperType}</td>
                        <td className="text-right tabular-nums">{m?.gsm}</td><td className="text-right tabular-nums">{m?.bf}</td><td>{m?.shade}</td>
                        <td className="text-right tabular-nums">{l.isFluting ? <>{ILLUSTRATIVE_TAKEUP[l.flute ?? "B"]} <Illustrative /></> : "—"}</td>
                        <td className="text-right tabular-nums">{m?.width}</td>
                        <td className="text-right tabular-nums">{lw ? kg(lw.kgPerBox) : "—"}</td>
                      </tr>
                    );
                  })}
                </MiniTable>
                <p className="text-muted-foreground text-xs">Each layer is costed from its own GSM — GSM values are never averaged. The same material (e.g. RM-002) may appear in more than one layer.</p>
              </Section>

              {/* D */}
              <Section id="sec-D" title="D · Manufacturing Dimensions & Weight" subtitle="Inputs and calculated outputs are visually distinct" right={<Illustrative />}>
                <Grid cols={4}>
                  <ReadValue label="Box Style" value={product.boxType.split(" /")[0]} />
                  <ReadValue label="Joint / Stitching Allowance" value={JOINT_ALLOWANCE_MM} unit="mm" align="right" />
                  <ReadValue label="Trimming Allowance" value={TRIM_ALLOWANCE_MM} unit="mm" align="right" />
                  <ReadValue label="Wastage Percentage" value={pct(draft.wastagePct)} align="right" />
                  <ReadValue label="Manufacturing Sheet Length" value={result ? num(result.sheetLength, 0) : "—"} unit="mm" align="right" />
                  <ReadValue label="Manufacturing Sheet Width" value={result ? num(result.sheetWidth, 0) : "—"} unit="mm" align="right" />
                  <ReadValue label="Sheet Area" value={result ? num(result.sheetArea, 4) : "—"} unit="m²" align="right" />
                  <ReadValue label="Wastage Weight / Box" value={result ? kg(result.wastageWeight) : "—"} align="right" />
                </Grid>
                <Grid cols={3}>
                  <StatCard label="Board Weight / Box" value={result ? kg(result.boardWeight) : "—"} />
                  <StatCard label="Finished Box Weight" value={result ? kg(result.finishedBoxWeight) : "—"} />
                  <StatCard label="Material Consumption incl. Wastage" value={result ? kg(result.materialWeightPerBox) : "—"} hint={result ? `Total for run: ${kg(result.totalMaterialKg, 1)}` : undefined} />
                </Grid>
                <button type="button" className="text-primary text-xs font-medium hover:underline" onClick={() => setFormulaOpen((o) => !o)}>
                  {formulaOpen ? "Hide" : "View"} calculation basis
                </button>
                {formulaOpen ? (
                  <pre className="bg-muted overflow-x-auto rounded-lg p-3 text-xs leading-relaxed">{`Sheet length = 2 × (L + B) + ${JOINT_ALLOWANCE_MM} mm (placeholder)
Sheet width  = H + B + ${TRIM_ALLOWANCE_MM} mm (placeholder)
Layer weight = Sheet area (m²) × GSM × take-up ÷ 1000   (take-up = 1 for liners)
Board weight = Σ layer weights;  Finished box = board × 1.01 (glue, placeholder)
Wastage = ${draft.wastagePct}% of board weight (applied once — not double-counted in paper cost)`}</pre>
                ) : null}
              </Section>

              {/* E */}
              <Section id="sec-E" title="E · Supplier Paper Costing" subtitle="Rates come from the Supplier Paper Rate Master for the costing date">
                <Grid cols={4}>
                  <Field label="Rate pricing date" hint="Rate effective on this date applies">
                    <Input type="date" value={draft.rateDate} disabled={readOnly} onChange={(e) => patch({ rateDate: e.target.value })} />
                  </Field>
                </Grid>
                <MiniTable head={[{ label: "Layer" }, { label: "Material" }, { label: "Specification" }, { label: "Req. kg / Box", align: "right" }, { label: "Req. kg total", align: "right" }, { label: "Supplier / Mill" }, { label: "Effective" }, { label: "Rate (₹/kg)", align: "right" }, { label: "Paper Cost / Box", align: "right" }, { label: "" }]}>
                  {product.layers.map((l) => {
                    const m = materials.find((x) => x.id === l.materialId)!;
                    const sid = draft.supplierByLayer[l.seq] ?? "";
                    const found = sid ? applicableRate(rates, sid, m.id, draft.rateDate) : null;
                    const lw = result?.layerWeights.find((x) => x.seq === l.seq);
                    return (
                      <tr key={l.seq}>
                        <td className="font-medium">{l.name}</td>
                        <td>{m.code}</td>
                        <td className="text-xs">{m.gsm} GSM / {m.bf} BF / {m.shade} / {m.width} cm</td>
                        <td className="text-right tabular-nums">{lw ? kg(lw.kgPerBox) : "—"}</td>
                        <td className="text-right tabular-nums">{lw ? kg(lw.kgPerBox * draft.qty, 1) : "—"}</td>
                        <td className="min-w-44">
                          <SelectBox disabled={readOnly} value={sid} className="h-9" onChange={(e) => patch({ supplierByLayer: { ...draft.supplierByLayer, [l.seq]: e.target.value } })}>
                            <option value="">Select supplier…</option>
                            {suppliers.filter((s) => s.status === "Active").map((s) => (
                              <option key={s.id} value={s.id}>{s.name}{applicableRate(rates, s.id, m.id, draft.rateDate) ? "" : " – Rate Not Available"}</option>
                            ))}
                          </SelectBox>
                        </td>
                        <td>{found ? dmy(found.rate.from) : "—"}</td>
                        <td className="text-right tabular-nums">{found ? inr(found.perKg) : <Badge variant="destructive">Rate Not Available</Badge>}</td>
                        <td className="text-right tabular-nums">{lw?.cost !== null && lw?.cost !== undefined ? inr(lw.cost, 3) : "—"}</td>
                        <td><Button variant="outline" size="sm" onClick={() => setCompareSeq(l.seq)}>Compare</Button></td>
                      </tr>
                    );
                  })}
                </MiniTable>
                {result?.missingRates.length ? <Notice tone="destructive">Missing supplier rate for: {result.missingRates.join(", ")}. Finalization is blocked until a valid rate is selected.</Notice> : null}
              </Section>

              {/* F */}
              <Section
                id="sec-F" title="F · Accessories & Inner Partitions" subtitle="Optional — add as many rows as the box needs" defaultOpen={draft.accessories.length > 0}
                right={!readOnly ? (
                  <Button size="sm" variant="outline" onClick={() => patch({ accessories: [...draft.accessories, { id: newId("acc"), type: "Inner Partition", description: "", materialId: paperMaterials[0]?.id ?? "", length: 300, width: 200, ply: 3, qtyPerBox: 1 }] })}>
                    <PlusIcon /> Add accessory
                  </Button>
                ) : null}
              >
                {draft.accessories.length === 0 ? <p className="text-muted-foreground text-sm">No accessories included.</p> : (
                  <MiniTable head={[{ label: "Type" }, { label: "Description" }, { label: "Material" }, { label: "Length (mm)", align: "right" }, { label: "Width (mm)", align: "right" }, { label: "Ply", align: "right" }, { label: "Qty / Box", align: "right" }, { label: "GSM / BF" }, { label: "" }]}>
                    {draft.accessories.map((a) => {
                      const m = materials.find((x) => x.id === a.materialId);
                      return (
                        <tr key={a.id}>
                          <td><SelectBox disabled={readOnly} className="h-9" value={a.type} onChange={(e) => updateAccessory(a.id, { type: e.target.value })}>{ACCESSORY_TYPES.map((t) => <option key={t}>{t}</option>)}</SelectBox></td>
                          <td><Input disabled={readOnly} className="h-9" value={a.description} onChange={(e) => updateAccessory(a.id, { description: e.target.value })} /></td>
                          <td><SelectBox disabled={readOnly} className="h-9" value={a.materialId} onChange={(e) => updateAccessory(a.id, { materialId: e.target.value })}>{paperMaterials.map((x) => <option key={x.id} value={x.id}>{x.code}</option>)}</SelectBox></td>
                          <td><NumberInput className="h-9 w-24" disabled={readOnly} value={a.length} onChange={(v) => updateAccessory(a.id, { length: v })} /></td>
                          <td><NumberInput className="h-9 w-24" disabled={readOnly} value={a.width} onChange={(v) => updateAccessory(a.id, { width: v })} /></td>
                          <td><NumberInput className="h-9 w-16" disabled={readOnly} value={a.ply} onChange={(v) => updateAccessory(a.id, { ply: v })} /></td>
                          <td><NumberInput className="h-9 w-20" disabled={readOnly} value={a.qtyPerBox} onChange={(v) => updateAccessory(a.id, { qtyPerBox: v })} /></td>
                          <td className="text-xs">{m ? `${m.gsm} / ${m.bf}` : "—"}</td>
                          <td>{!readOnly ? <Button variant="ghost" size="icon" aria-label="Remove accessory" onClick={() => patch({ accessories: draft.accessories.filter((x) => x.id !== a.id) })}><Trash2Icon /></Button> : null}</td>
                        </tr>
                      );
                    })}
                  </MiniTable>
                )}
                <p className="text-muted-foreground text-xs">Accessory paper is costed from its own specification, not assumed from the main carton. Total accessory cost / box: <strong>{result ? inr(result.accessoriesCost, 3) : "—"}</strong></p>
              </Section>

              {/* G */}
              <Section id="sec-G" title="G · Conversion & Manufacturing Charges" subtitle="Only charges applicable to this box construction are included" right={<Illustrative>Configured rates</Illustrative>}>
                <MiniTable head={[{ label: "Charge" }, { label: "Applicability" }, { label: "Rate / Box", align: "right" }]}>
                  {draft.conversion.map((row) => (
                    <tr key={row.key} className={cn(!row.applicable && "text-muted-foreground")}>
                      <td>{row.label}</td>
                      <td>{row.applicable ? <Badge variant="success">Included</Badge> : <Badge variant="neutral">Excluded – not applicable</Badge>}</td>
                      <td className="text-right tabular-nums">{row.applicable ? inr(row.rate) : "—"}</td>
                    </tr>
                  ))}
                  <tr>
                    <td>Printing Cost</td>
                    <td>{product.printing.required ? <Badge variant="success">Included · {product.printing.method}</Badge> : <Badge variant="neutral">Excluded – unprinted</Badge>}</td>
                    <td className="text-right tabular-nums">{product.printing.required ? inr(draft.printingRate) : "—"}</td>
                  </tr>
                </MiniTable>
                <p className="text-muted-foreground text-xs">Rates are maintained in Manufacturing & Costing Parameters; they cannot be edited while costing.</p>
              </Section>

              {/* H */}
              <Section id="sec-H" title="H · Freight & Transportation" subtitle="Weight-based and volume-based loading are checked separately" right={<Illustrative />}>
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={draft.freight.applicable} disabled={readOnly} onChange={(e) => patch({ freight: { ...draft.freight, applicable: e.target.checked } })} /> Freight applicable
                </label>
                {draft.freight.applicable ? (
                  <>
                    <Grid cols={4}>
                      <Field label="Delivery Location">
                        <SelectBox disabled={readOnly} value={draft.freight.deliveryLocation} onChange={(e) => patch({ freight: { ...draft.freight, deliveryLocation: e.target.value } })}>
                          <option value="">Select location…</option>
                          {customer?.deliveryLocations.map((l) => <option key={l.code}>{l.name}</option>)}
                        </SelectBox>
                      </Field>
                      <ReadValue label="Dispatch / Pickup Location" value={draft.freight.dispatchLocation} className="sm:col-span-2" />
                      <Field label="Transport Mode">
                        <SelectBox disabled={readOnly} value={draft.freight.mode} onChange={(e) => patch({ freight: { ...draft.freight, mode: e.target.value as Costing["freight"]["mode"] } })}>
                          <option>Own Vehicle</option><option>Hired Vehicle</option><option>Other</option>
                        </SelectBox>
                      </Field>
                      <Field label="Vehicle Type">
                        <SelectBox disabled={readOnly} value={draft.freight.vehicleId} onChange={(e) => patch({ freight: { ...draft.freight, vehicleId: e.target.value, tripRate: vehicles.find((v) => v.id === e.target.value)?.tripRate ?? 0 } })}>
                          {vehicles.map((v) => <option key={v.id} value={v.id}>{v.type}</option>)}
                        </SelectBox>
                      </Field>
                      <ReadValue label="Vehicle Weight Capacity" value={vehicle ? num(vehicle.weightCapacityKg) : "—"} unit="kg" align="right" />
                      <ReadValue label="Vehicle Loading Volume" value={vehicle ? num(vehicle.volumeM3, 1) : "—"} unit="m³" align="right" />
                      <ReadValue label="Loading Utilisation" value={vehicle ? pct(vehicle.utilisation * 100, 0) : "—"} align="right" />
                    </Grid>
                    <div className="grid gap-3 lg:grid-cols-2">
                      <Card className="space-y-2 p-4">
                        <p className="text-sm font-semibold">Weight-Based Loading</p>
                        <KV k="Total shipment weight" v={result ? kg(result.shipmentWeightKg, 1) : "—"} />
                        <KV k="Vehicles required by weight" v={result ? String(result.vehiclesByWeight) : "—"} />
                      </Card>
                      <Card className="space-y-2 p-4">
                        <p className="text-sm font-semibold">Volume-Based Loading</p>
                        <KV k="Total shipment volume" v={result ? `${num(result.shipmentVolumeM3, 2)} m³` : "—"} />
                        <KV k="Vehicles required by volume" v={result ? String(result.vehiclesByVolume) : "—"} />
                      </Card>
                    </div>
                    <Grid cols={3}>
                      <ReadValue label="Estimated Vehicle Requirement" value={result ? `${result.vehicles} trip(s) – ${result.vehiclesByVolume > result.vehiclesByWeight ? "volume-limited" : "weight-limited"}` : "—"} />
                      <ReadValue label="Freight Amount (total)" value={result ? inr(result.freightCost * draft.qty) : "—"} align="right" />
                      <ReadValue label="Freight Cost / Box" value={result ? inr(result.freightCost, 3) : "—"} align="right" />
                    </Grid>
                  </>
                ) : null}
              </Section>

              {/* I */}
              <Section id="sec-I" title="I · Customer-Specific Profit" subtitle="Loaded from Customer–Product Mapping — never re-entered per costing">
                <Grid cols={4}>
                  <ReadValue label="Customer" value={customer?.name} />
                  <ReadValue label="Product" value={product.sku} />
                  <ReadValue label="Profit Type" value={mapping?.profitType ?? "—"} />
                  <ReadValue label="Configured Profit Value" value={mapping ? (mapping.profitType === "Percentage" ? `${mapping.profitValue}%` : `₹${mapping.profitValue} ${mapping.profitType === "Per Kg" ? "/ kg" : "/ box"}`) : "—"} align="right" />
                  <ReadValue label="Profit Calculation Basis" value={mapping?.profitType === "Percentage" ? "Markup on mfg cost (placeholder)" : mapping?.profitType === "Per Kg" ? "Finished box weight (placeholder)" : "Flat per box"} className="sm:col-span-2" />
                  <ReadValue label="Calculated Profit / Box" value={result ? inr(result.profitPerBox, 3) : "—"} align="right" />
                  <ReadValue label="Total Profit" value={result ? inr(result.totalProfit) : "—"} align="right" />
                </Grid>
                {!mapping ? <Notice tone="destructive">No active profit configuration found in Customer Master for this customer and product.</Notice> : null}
              </Section>

              {/* J */}
              <Section id="sec-J" title="J · Final Costing Summary" subtitle="Manufacturing cost, profit and selling price">
                <Grid cols={4}>
                  <StatCard label="Board Weight / Box" value={result ? kg(result.boardWeight) : "—"} />
                  <StatCard label="Finished Box Weight" value={result ? kg(result.finishedBoxWeight) : "—"} />
                  <StatCard label="Material Consumption / Box" value={result ? kg(result.materialWeightPerBox) : "—"} />
                  <StatCard label="Manufacturing Cost / Box" value={result ? inr(result.mfgCost) : "—"} />
                  <StatCard label="Profit / Box" value={result ? inr(result.profitPerBox) : "—"} />
                  <StatCard label="Selling Price / Box" value={result ? inr(result.sellingPrice) : "—"} tone="success" />
                  <StatCard label="Total Selling Value" value={result ? inr(result.totalSellingValue, 0) : "—"} tone="success" />
                </Grid>
                <MiniTable
                  head={[{ label: "Cost Component" }, { label: "Cost / Box", align: "right" }, { label: "Total Cost", align: "right" }]}
                  footer={
                    <>
                      <tr><td>Total Manufacturing Cost</td><td className="text-right tabular-nums">{result ? inr(result.mfgCost, 3) : "—"}</td><td className="text-right tabular-nums">{result ? inr(result.mfgCost * draft.qty) : "—"}</td></tr>
                      <tr><td>Customer-Specific Profit</td><td className="text-right tabular-nums">{result ? inr(result.profitPerBox, 3) : "—"}</td><td className="text-right tabular-nums">{result ? inr(result.totalProfit) : "—"}</td></tr>
                      <tr className="text-base"><td>Final Selling Price</td><td className="text-right tabular-nums">{result ? inr(result.sellingPrice, 3) : "—"}</td><td className="text-right tabular-nums">{result ? inr(result.totalSellingValue) : "—"}</td></tr>
                    </>
                  }
                >
                  {([
                    ["Paper Material Cost", result?.paperCost], ["Paper Wastage Cost", result?.wastageCost], ["Accessories / Inner Partitions", result?.accessoriesCost],
                    ["Corrugation / Conversion", result?.conversionCost], ["Printing", result?.printingCost], ["Other Manufacturing Charges", result?.otherCost], ["Freight", result?.freightCost],
                  ] as const).map(([label, v]) => (
                    <tr key={label}><td>{label}</td><td className="text-right tabular-nums">{v === undefined ? "—" : inr(v, 3)}</td><td className="text-right tabular-nums">{v === undefined ? "—" : inr(v * draft.qty)}</td></tr>
                  ))}
                </MiniTable>
              </Section>
              {draft.costingType === "Reverse" ? (
                <Section id="sec-K" title="K · Reverse Costing" subtitle="Work back from the customer target selling price" right={<Illustrative>Target vs calculated</Illustrative>}>
                  <Grid cols={4}>
                    <Field label="Customer Target Selling Price / Box (₹)" required error={errors.target}>
                      <NumberInput value={draft.targetPrice ?? 0} disabled={readOnly} step="0.01" onChange={(targetPrice) => patch({ targetPrice })} />
                    </Field>
                    <ReadValue label="Calculated Selling Price / Box" value={result ? inr(result.sellingPrice, 3) : "Calculate first"} />
                    <ReadValue label="Profit / Box (customer rule)" value={result ? inr(result.profitPerBox, 3) : "—"} />
                    <ReadValue label="Current Mfg Cost / Box" value={result ? inr(result.mfgCost, 3) : "—"} />
                  </Grid>
                  {!result ? <Notice>Run Calculate to compare the target price with the calculated cost.</Notice> : !draft.targetPrice ? <Notice>Enter the customer target selling price to see the allowable manufacturing cost.</Notice> : (() => {
                    const allowed = draft.targetPrice - result.profitPerBox;
                    const gap = result.mfgCost - allowed;
                    const ok = gap <= 0;
                    return (
                      <>
                        <Grid cols={4}>
                          <StatCard label="Allowable Mfg Cost / Box" value={inr(allowed, 3)} />
                          <StatCard label={ok ? "Headroom / Box" : "Cost Reduction Needed / Box"} value={inr(Math.abs(gap), 3)} tone={ok ? "success" : "warning"} />
                          <StatCard label="Reduction vs Paper Cost" value={result.paperCost > 0 ? pct(Math.max(gap, 0) / result.paperCost * 100) : "—"} />
                          <StatCard label="Total Value at Target" value={inr(draft.targetPrice * draft.qty, 0)} />
                        </Grid>
                        <Notice tone={ok ? "info" : "warning"}>
                          {ok
                            ? "The calculated cost fits within the target price, keeping the configured customer profit."
                            : "The target price is below the calculated selling price. Reduce paper GSM/BF, change supplier or revise conversion charges — or use Re-Engineer to test lighter paper combinations."}
                        </Notice>
                      </>
                    );
                  })()}
                </Section>
              ) : null}
            </>
          ) : (
            <Card className="text-muted-foreground p-10 text-center text-sm">Select a customer and an associated product to load Sections B–J.</Card>
          )}
        </div>

        {/* summary */}
        <aside className="xl:sticky xl:top-20" aria-label="Costing summary">
          <Card className="space-y-3 p-4">
            <div className="flex items-center justify-between">
              <p className="text-sm font-semibold">Costing Summary</p>
              {stale && result ? <Badge variant="warning">Recalculate</Badge> : null}
            </div>
            {!result ? <p className="text-muted-foreground text-xs">Run Calculate to see cost per box, profit and selling price.</p> : null}
            <SummaryRow k="Material cost / box" v={result ? inr(result.paperCost + result.wastageCost + result.accessoriesCost, 3) : "—"} />
            <SummaryRow k="Manufacturing cost / box" v={result ? inr(result.mfgCost, 3) : "—"} />
            <SummaryRow k="Profit / box" v={result ? inr(result.profitPerBox, 3) : "—"} />
            <div className="border-border border-t pt-3">
              <p className="text-muted-foreground text-xs">Final selling price / box</p>
              <p className="text-primary text-3xl font-semibold tabular-nums">{result ? inr(result.sellingPrice) : "—"}</p>
              <p className="text-muted-foreground mt-1 text-xs">Total selling value</p>
              <p className="text-lg font-semibold tabular-nums">{result ? inr(result.totalSellingValue, 0) : "—"}</p>
            </div>
            <p className="text-muted-foreground text-[11px]">Illustrative figures · {boxQty(draft.qty)} boxes · {dmy(draft.date)}</p>
          </Card>
        </aside>
      </div>

      {!readOnly ? (
        <StickyBar>
          <Button variant="outline" onClick={saveDraft}><SaveIcon /> Save Draft</Button>
          <Button variant="secondary" onClick={() => calculate()}><CalculatorIcon /> {result ? "Recalculate" : "Calculate"}</Button>
          <ConfirmDialog
            trigger={<Button><CheckCircle2Icon /> Finalize Costing</Button>}
            title="Finalize this costing?"
            description="A finalized costing becomes read-only. Specifications, supplier rates and profit are preserved as a historical snapshot."
            confirmLabel="Finalize"
            onConfirm={finalize}
          />
        </StickyBar>
      ) : null}

      <ConfirmDialog
        open={pendingChange !== null}
        onOpenChange={(o) => !o && setPendingChange(null)}
        title="Change customer or product?"
        description="Calculations have already been entered. Changing the customer or product affects the entire costing and clears the current results."
        confirmLabel="Change and clear"
        variant="destructive"
        onConfirm={() => {
          pendingChange?.();
          setPendingChange(null);
        }}
      />

      <Drawer
        open={compareSeq !== null}
        onOpenChange={(o) => !o && setCompareSeq(null)}
        title={compareMaterial ? `Compare rates · ${compareMaterial.code}` : "Compare rates"}
        description={compareMaterial ? `${compareMaterial.paperType} · ${compareMaterial.gsm} GSM / ${compareMaterial.bf} BF / ${compareMaterial.shade} / ${compareMaterial.width} cm · as of ${dmy(draft.rateDate)}` : ""}
      >
        <div className="space-y-2">
          {comparison.map(({ s, found }) => (
            <div key={s.id} className={cn("border-border flex items-center justify-between gap-3 rounded-lg border p-3", found && found.perKg === lowest && "border-success bg-success/5")}>
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{s.name}</p>
                <p className="text-muted-foreground text-xs">
                  {found ? `${found.rate.rate} ${found.rate.uom} · normalized ${inr(normalizedPerKg(found.rate))}/kg · from ${dmy(found.rate.from)} · GST ${found.rate.gst}, freight ${found.rate.freight}` : "Rate Not Available"}
                </p>
                {found && found.perKg === lowest ? <Badge variant="success" className="mt-1">Lowest comparable rate</Badge> : null}
              </div>
              <Button
                size="sm"
                variant="outline"
                disabled={!found || readOnly}
                onClick={() => {
                  if (compareSeq === null) return;
                  patch({ supplierByLayer: { ...draft.supplierByLayer, [compareSeq]: s.id } });
                  setCompareSeq(null);
                }}
              >
                Select
              </Button>
            </div>
          ))}
          <p className="text-muted-foreground text-xs">The lowest rate is highlighted but never auto-selected. Comparing here does not change any other costing.</p>
        </div>
      </Drawer>
    </>
  );
}

function KV({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex items-center justify-between gap-3 text-sm">
      <span className="text-muted-foreground">{k}</span>
      <span className="font-medium tabular-nums">{v}</span>
    </div>
  );
}

function SummaryRow({ k, v }: { k: string; v: string }) {
  return <KV k={k} v={v} />;
}
