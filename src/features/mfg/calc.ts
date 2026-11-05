import type {
  AccessoryRow,
  ChargeRow,
  Costing,
  CostingResult,
  FreightInput,
  Product,
  ProfitMapping,
  QualityResult,
  RawMaterial,
  RevisionLayer,
  SupplierRate,
  Vehicle,
} from "./types";

/**
 * ILLUSTRATIVE CALCULATIONS — DEMO ONLY.
 *
 * The client's verified formulas (sheet size, flute take-up, board/finished-box
 * weight, wastage, conversion, freight loading, profit basis, strength) are still
 * outstanding. Everything in here is a placeholder so the screens can be
 * exercised; the parameter values it reads are shown with an "Illustrative" tag.
 */
export const ILLUSTRATIVE_TAKEUP: Record<string, number> = { A: 1.5, B: 1.32, C: 1.45, E: 1.25 };
export const JOINT_ALLOWANCE_MM = 50;
export const TRIM_ALLOWANCE_MM = 10;
export const GLUE_WEIGHT_FACTOR = 1.01;

const toMm = (value: number, uom: Product["uom"]) =>
  uom === "cm" ? value * 10 : uom === "inch" ? value * 25.4 : value;

export interface CalcContext {
  product: Product;
  materials: RawMaterial[];
  rates: SupplierRate[];
  vehicles: Vehicle[];
  mapping: ProfitMapping | null;
}

export interface CalcInput {
  qty: number;
  rateDate: string;
  supplierByLayer: Record<number, string>;
  accessories: AccessoryRow[];
  conversion: ChargeRow[];
  printingRate: number;
  freight: FreightInput;
  wastagePct: number;
}

/** Latest rate whose effective window covers `asOf`. Missing → null (never ₹0). */
export function applicableRate(
  rates: SupplierRate[],
  supplierId: string,
  materialId: string,
  asOf: string,
): { rate: SupplierRate; perKg: number } | null {
  const candidates = rates
    .filter(
      (r) =>
        r.supplierId === supplierId &&
        r.materialId === materialId &&
        r.from <= asOf &&
        (r.to === null || r.to >= asOf),
    )
    .sort((a, b) => b.from.localeCompare(a.from));
  const rate = candidates[0];
  return rate ? { rate, perKg: normalizedPerKg(rate) } : null;
}

export function normalizedPerKg(rate: Pick<SupplierRate, "rate" | "uom">): number {
  return rate.uom === "₹/tonne" ? rate.rate / 1000 : rate.rate;
}

export function sheetSize(product: Product) {
  const l = toMm(product.length, product.uom);
  const b = toMm(product.breadth, product.uom);
  const h = toMm(product.height, product.uom);
  const length = 2 * (l + b) + JOINT_ALLOWANCE_MM;
  const width = h + b + TRIM_ALLOWANCE_MM;
  return { length, width, area: (length * width) / 1_000_000 };
}

export interface LayerSpec {
  seq: number;
  name: string;
  materialId: string;
  gsm: number;
  isFluting: boolean;
  flute?: string;
}

export function layerSpecs(
  product: Product,
  materials: RawMaterial[],
  override?: RevisionLayer[],
): LayerSpec[] {
  return product.layers.map((layer) => {
    const o = override?.find((x) => x.seq === layer.seq);
    const materialId = o?.materialId ?? layer.materialId;
    const material = materials.find((m) => m.id === materialId);
    return {
      seq: layer.seq,
      name: layer.name,
      materialId,
      gsm: o?.gsm ?? material?.gsm ?? 0,
      isFluting: layer.isFluting,
      flute: layer.flute,
    };
  });
}

export function computeCosting(
  input: CalcInput,
  ctx: CalcContext,
  overrideLayers?: RevisionLayer[],
): CostingResult {
  const { product, materials, rates, vehicles, mapping } = ctx;
  const sheet = sheetSize(product);
  const specs = layerSpecs(product, materials, overrideLayers);
  const missing: string[] = [];

  const layerWeights = specs.map((spec) => {
    const takeUp = spec.isFluting ? (ILLUSTRATIVE_TAKEUP[spec.flute ?? "B"] ?? 1.3) : 1;
    const kgPerBox = (sheet.area * spec.gsm * takeUp) / 1000;
    const supplierId = overrideLayers?.find((x) => x.seq === spec.seq)?.supplierId ?? input.supplierByLayer[spec.seq];
    const found = supplierId ? applicableRate(rates, supplierId, spec.materialId, input.rateDate) : null;
    if (!found) {
      missing.push(spec.name);
    }
    return {
      seq: spec.seq,
      name: spec.name,
      materialId: spec.materialId,
      kgPerBox,
      rate: found?.perKg ?? null,
      cost: found ? kgPerBox * found.perKg : null,
    };
  });

  const boardWeight = layerWeights.reduce((sum, l) => sum + l.kgPerBox, 0);
  const finishedBoxWeight = boardWeight * GLUE_WEIGHT_FACTOR;
  const wastageWeight = boardWeight * (input.wastagePct / 100);
  const materialWeightPerBox = boardWeight + wastageWeight;
  const paperCost = layerWeights.reduce((sum, l) => sum + (l.cost ?? 0), 0);
  const wastageCost = paperCost * (input.wastagePct / 100);

  const accessoriesCost = input.accessories.reduce((sum, a) => {
    const mat = materials.find((m) => m.id === a.materialId);
    const supplierRate = mat
      ? rates.filter((r) => r.materialId === mat.id).sort((x, y) => y.from.localeCompare(x.from))[0]
      : undefined;
    const perKg = supplierRate ? normalizedPerKg(supplierRate) : 0;
    const weight = ((a.length * a.width) / 1_000_000) * (mat?.gsm ?? 0) * a.ply * 0.5 / 1000;
    return sum + weight * perKg * a.qtyPerBox + a.qtyPerBox * 0.5;
  }, 0);

  const chargeOf = (key: string) => input.conversion.find((c) => c.key === key && c.applicable)?.rate ?? 0;
  const conversionCost = ["corrugation", "pasting", "cutting", "diecut", "stitching", "gluing", "bundling"].reduce(
    (sum, key) => sum + chargeOf(key),
    0,
  );
  const otherCost = chargeOf("other");
  const printingCost = product.printing.required ? input.printingRate : 0;

  const qty = Math.max(input.qty, 1);
  const volumePerBoxM3 =
    (toMm(product.length, product.uom) * toMm(product.breadth, product.uom) * toMm(product.height, product.uom)) /
    1_000_000_000;
  const shipmentWeightKg = qty * finishedBoxWeight;
  const shipmentVolumeM3 = qty * volumePerBoxM3;
  const vehicle = vehicles.find((v) => v.id === input.freight.vehicleId);
  const vehiclesByWeight = vehicle ? Math.ceil(shipmentWeightKg / vehicle.weightCapacityKg) : 0;
  const vehiclesByVolume = vehicle ? Math.ceil(shipmentVolumeM3 / (vehicle.volumeM3 * vehicle.utilisation)) : 0;
  const vehicleCount = Math.max(vehiclesByWeight, vehiclesByVolume);
  const freightTotal = input.freight.applicable ? vehicleCount * input.freight.tripRate : 0;
  const freightCost = freightTotal / qty;

  const mfgCost =
    paperCost + wastageCost + accessoriesCost + conversionCost + printingCost + otherCost + freightCost;

  let profitPerBox = 0;
  if (mapping) {
    if (mapping.profitType === "Per Box") profitPerBox = mapping.profitValue;
    else if (mapping.profitType === "Per Kg") profitPerBox = finishedBoxWeight * mapping.profitValue;
    else profitPerBox = mfgCost * (mapping.profitValue / 100);
  }
  const sellingPrice = mfgCost + profitPerBox;

  return {
    sheetLength: sheet.length,
    sheetWidth: sheet.width,
    sheetArea: sheet.area,
    layerWeights,
    boardWeight,
    finishedBoxWeight,
    wastageWeight,
    materialWeightPerBox,
    totalMaterialKg: materialWeightPerBox * qty,
    paperCost,
    wastageCost,
    accessoriesCost,
    conversionCost,
    printingCost,
    otherCost,
    freightCost,
    shipmentWeightKg,
    shipmentVolumeM3,
    vehiclesByWeight,
    vehiclesByVolume,
    vehicles: vehicleCount,
    mfgCost,
    profitPerBox,
    sellingPrice,
    totalSellingValue: sellingPrice * qty,
    totalProfit: profitPerBox * qty,
    missingRates: missing,
  };
}

/** DEMO estimate of board bursting strength from liner BF. Not a validated formula. */
export function demoStrength(product: Product, layers: { gsm: number; bf: number; isFluting: boolean }[]): number {
  const liners = layers.filter((l) => !l.isFluting);
  if (liners.length === 0) return 0;
  const avgBf = liners.reduce((s, l) => s + l.bf, 0) / liners.length;
  return Math.round(avgBf * 0.9 * (product.ply === 5 ? 1.08 : 1) * 10) / 10;
}

export function demoQuality(strength: number | null, required: number, testRequired: boolean, tested: boolean): QualityResult {
  if (strength === null) return "Not Evaluated";
  if (strength < required) return "Below Target";
  if (testRequired && !tested) return "Pending Test";
  return "Meets Target";
}

export function boxSpec(p: Product): string {
  return `${p.length} × ${p.breadth} × ${p.height} ${p.uom} | ${p.ply} Ply | ${p.flute} Flute`;
}

export function costingToInput(c: Costing): CalcInput {
  return {
    qty: c.qty,
    rateDate: c.rateDate,
    supplierByLayer: c.supplierByLayer,
    accessories: c.accessories,
    conversion: c.conversion,
    printingRate: c.printingRate,
    freight: c.freight,
    wastagePct: c.wastagePct,
  };
}
