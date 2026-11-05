import { indentLinesFrom, requirements } from "./planning";
import { applicableRate, computeCosting, costingToInput, demoQuality, demoStrength, layerSpecs } from "./calc";
import type {
  AccessoryRow,
  Bom,
  ChargeRow,
  Costing,
  Customer,
  ImportRecord,
  Product,
  PurchasePlan,
  RawMaterial,
  Revision,
  RevisionLayer,
  StockSnapshot,
  Supplier,
  SupplierRate,
  Vehicle,
} from "./types";

/** Illustrative demo records for UI design only. */

export const INDUSTRIES = ["FMCG", "Food & Beverages", "Pharmaceutical", "Electronics", "Electrical", "Textile & Garments", "Automobile & Auto Components", "Engineering", "E-Commerce", "Agriculture", "Cosmetics & Personal Care", "Other"];
export const CUSTOMER_TYPES = ["Manufacturer", "Distributor", "Wholesaler", "Trader", "Exporter", "Other"];
export const BOX_TYPES = ["RSC / Regular Slotted Carton", "HSC / Half Slotted Carton", "Die-Cut Box", "Full Overlap Box", "Tray", "Telescopic Box", "Other"];
export const INDIAN_STATES = ["Tamil Nadu", "Karnataka", "Kerala", "Andhra Pradesh", "Telangana", "Maharashtra", "Gujarat", "Delhi", "Uttar Pradesh", "West Bengal", "Other"];

const mat = (
  n: number,
  paperType: string,
  gsm: number,
  bf: number,
  shade: string,
  width: number,
  extra: Partial<RawMaterial> = {},
): RawMaterial => ({
  id: `rm-${n}`,
  code: `RM-${String(n).padStart(3, "0")}`,
  erpCode: `ERP-PAPER-${gsm}-${bf}-${width}`,
  name: `${paperType} – ${gsm} GSM – ${bf} BF – ${shade} – ${width} cm`,
  category: "Paper",
  paperType,
  gsm,
  bf,
  shade,
  width,
  form: "Reel",
  uom: "kg",
  status: "Active",
  ...extra,
});

export const SEED_MATERIALS: RawMaterial[] = [
  mat(1, "Kraft Liner", 180, 24, "Natural", 185),
  mat(2, "Kraft Fluting", 150, 20, "Natural", 185),
  mat(3, "Kraft Liner", 180, 22, "Natural", 185),
  mat(4, "Kraft Liner", 200, 28, "Natural", 185),
  mat(5, "Test Liner", 120, 16, "Natural", 182),
  mat(6, "Kraft Fluting", 120, 18, "Natural", 185),
  mat(7, "White Top Kraft", 140, 22, "White", 185),
  mat(8, "Kraft Liner", 150, 20, "Natural", 190),
  mat(9, "Starch Adhesive", 0, 0, "—", 0, {
    category: "Adhesive",
    paperType: "—",
    name: "Starch-based corrugation adhesive",
    erpCode: "ERP-ADH-001",
    width: 0,
    form: "Sheet",
  }),
];

const layer = (seq: number, name: string, materialId: string, flute?: string) => ({
  seq,
  name,
  materialId,
  isFluting: Boolean(flute),
  ...(flute ? { flute } : {}),
});

const product = (p: Partial<Product> & Pick<Product, "id" | "sku" | "name" | "boxType" | "length" | "breadth" | "height" | "ply" | "flute" | "layers">): Product => ({
  category: "Corrugated Box",
  uom: "mm",
  dimType: "Internal",
  joint: "Stitching",
  printing: { required: false, type: "No Print", method: "—", colours: 0, ink: "—" },
  bursting: 18,
  ect: null,
  bct: null,
  feasibility: "Feasible",
  status: "Active",
  specRevision: "SR-01",
  ...p,
});

export const SEED_PRODUCTS: Product[] = [
  product({
    id: "p1", sku: "BOX-001", name: "5-Ply RSC Corrugated Box", boxType: "RSC / Regular Slotted Carton",
    length: 400, breadth: 300, height: 250, ply: 5, flute: "BC", bursting: 18, ect: 7.5, bct: 220,
    layers: [layer(1, "Top Liner", "rm-1"), layer(2, "Fluting 1", "rm-2", "B"), layer(3, "Middle Liner", "rm-3"), layer(4, "Fluting 2", "rm-2", "C"), layer(5, "Bottom Liner", "rm-4")],
  }),
  product({
    id: "p2", sku: "BOX-002", name: "3-Ply RSC Carton", boxType: "RSC / Regular Slotted Carton",
    length: 300, breadth: 200, height: 150, ply: 3, flute: "B", bursting: 10, joint: "Gluing",
    layers: [layer(1, "Top Liner", "rm-5"), layer(2, "Fluting 1", "rm-6", "B"), layer(3, "Bottom Liner", "rm-5")],
  }),
  product({
    id: "p3", sku: "BOX-003", name: "5-Ply Die-Cut Box", boxType: "Die-Cut Box",
    length: 450, breadth: 350, height: 200, ply: 5, flute: "BC", bursting: 20, joint: "No Joint / Die-Cut Construction",
    printing: { required: true, type: "Multi Colour", method: "Flexographic Printing", colours: 3, ink: "Black, Red, Blue" },
    layers: [layer(1, "Top Liner", "rm-7"), layer(2, "Fluting 1", "rm-2", "B"), layer(3, "Middle Liner", "rm-3"), layer(4, "Fluting 2", "rm-6", "C"), layer(5, "Bottom Liner", "rm-4")],
  }),
  product({
    id: "p4", sku: "BOX-004", name: "3-Ply Printed HSC Box", boxType: "HSC / Half Slotted Carton",
    length: 350, breadth: 250, height: 180, ply: 3, flute: "B", bursting: 12, feasibility: "Pending Evaluation",
    printing: { required: true, type: "Single Colour", method: "Flexographic Printing", colours: 1, ink: "Black" },
    layers: [layer(1, "Top Liner", "rm-7"), layer(2, "Fluting 1", "rm-6", "B"), layer(3, "Bottom Liner", "rm-5")],
  }),
];

const contact = (name: string, dept: string, mobile: string, email: string, primary = true) => ({
  name, department: dept, designation: dept === "Purchase" ? "Purchase Manager" : "Manager", mobile, email, primary,
});

const customer = (
  n: number, name: string, industry: string, city: string, gstin: string,
  mappings: Customer["products"], extra: Partial<Customer> = {},
): Customer => ({
  id: `c${n}`,
  code: `CUS-${String(n).padStart(4, "0")}`,
  name,
  displayName: name.split(" ")[0] ?? name,
  type: "Manufacturer",
  industry,
  constitution: "Pvt Ltd",
  gstType: "Regular",
  gstin,
  pan: gstin.slice(2, 12),
  since: "2022-04-01",
  status: "Active",
  billing: { line1: `${n * 12}, Industrial Estate`, line2: "SIDCO Area", city, district: city, state: "Tamil Nadu", pin: `6410${String(n).padStart(2, "0")}`, country: "India" },
  contacts: [
    contact(`${name.split(" ")[0]} Purchase Head`, "Purchase", `98400${10000 + n * 111}`, `purchase@${name.split(" ")[0]?.toLowerCase()}.example`),
    contact(`${name.split(" ")[0]} Accounts`, "Accounts", `98410${20000 + n * 131}`, `accounts@${name.split(" ")[0]?.toLowerCase()}.example`, false),
  ],
  deliveryLocations: [
    { code: `LOC-${n}01`, name: "Main Plant", address: `${n * 12}, Industrial Estate`, city, state: "Tamil Nadu", pin: `6410${String(n).padStart(2, "0")}`, isDefault: true },
    { code: `LOC-${n}02`, name: "Warehouse", address: `Plot ${n * 7}, Logistics Park`, city: "Chennai", state: "Tamil Nadu", pin: "600001", isDefault: false },
  ],
  products: mappings,
  remarks: "",
  ...extra,
});

const map = (productId: string, code: string, profitType: Customer["products"][number]["profitType"], profitValue: number): Customer["products"][number] => ({
  productId, customerItemCode: code, customerItemDescription: code, profitType, profitValue, effectiveFrom: "2026-04-01", status: "Active",
});

export const SEED_CUSTOMERS: Customer[] = [
  customer(1, "ABC Industries", "FMCG", "Coimbatore", "33AABCA1234F1Z5", [map("p1", "ABC-CARTON-01", "Per Box", 5), map("p2", "ABC-SMALL-02", "Per Kg", 6)]),
  customer(2, "XYZ Packaging", "E-Commerce", "Tiruppur", "33AABCX5678K1Z2", [map("p1", "XYZ-BOX-A", "Per Box", 8)]),
  customer(3, "PQR Industries", "Engineering", "Chennai", "33AABCP9012M1Z9", [map("p1", "PQR-PKG-01", "Percentage", 12), map("p3", "PQR-DIE-03", "Per Box", 7)]),
  customer(4, "Metro Fresh Foods", "Food & Beverages", "Madurai", "33AABCM3456N1Z4", [map("p4", "MFF-PRN-04", "Percentage", 10), map("p2", "MFF-TRY-02", "Per Box", 4)]),
  customer(5, "Kovai Pharma Ltd", "Pharmaceutical", "Salem", "33AABCK7890P1Z7", [map("p3", "KPL-PH-03", "Per Kg", 7)], { status: "Inactive" }),
  customer(6, "Lotus Electronics", "Electronics", "Hosur", "", [], { gstType: "Unregistered" }),
];

const sup = (n: number, name: string, type: string, city: string, materialIds: string[], extra: Partial<Supplier> = {}): Supplier => ({
  id: `s${n}`,
  code: `SUP-${String(n).padStart(4, "0")}`,
  erpCode: `ERP-V${100 + n}`,
  name,
  type,
  gstin: `33AAACS${1000 + n}F1Z${n}`,
  pan: `AAACS${1000 + n}F`,
  contact: `${name.split(" ")[0]} Sales`,
  mobile: `99440${30000 + n * 97}`,
  email: `sales@${name.split(" ")[0]?.toLowerCase()}.example`,
  city,
  state: "Tamil Nadu",
  status: "Active",
  materialIds,
  extraContacts: [{ name: `${name.split(" ")[0]} Dispatch`, department: "Dispatch", mobile: `99450${40000 + n * 53}`, email: `dispatch@${name.split(" ")[0]?.toLowerCase()}.example` }],
  remarks: "",
  ...extra,
});

export const SEED_SUPPLIERS: Supplier[] = [
  sup(1, "Alpha Paper Mills", "Paper Mill / Manufacturer", "Erode", ["rm-1", "rm-2", "rm-3", "rm-4", "rm-5", "rm-6", "rm-8"]),
  sup(2, "Beta Paper Mills", "Paper Mill / Manufacturer", "Karur", ["rm-1", "rm-2", "rm-3", "rm-4", "rm-5", "rm-6"]),
  sup(3, "Gamma Paper Mills", "Paper Mill / Manufacturer", "Salem", ["rm-1", "rm-2", "rm-4", "rm-5", "rm-7"]),
  sup(4, "Delta Paper Dealers", "Paper Dealer", "Coimbatore", ["rm-1", "rm-3", "rm-7"], { status: "Active" }),
];

let rateSeq = 0;
const rate = (supplierId: string, materialId: string, value: number, from: string, to: string | null, uom: SupplierRate["uom"] = "₹/kg"): SupplierRate => ({
  id: `r${++rateSeq}`,
  supplierId,
  materialId,
  supplierMaterialCode: `${supplierId.toUpperCase()}-${materialId.toUpperCase()}`,
  uom,
  rate: value,
  from,
  to,
  gst: "Exclusive",
  freight: "Excluded",
  ref: `Rate sheet ${from}`,
});

export const SEED_RATES: SupplierRate[] = [
  rate("s1", "rm-1", 46, "2026-09-01", "2026-09-30"),
  rate("s1", "rm-1", 48, "2026-10-01", "2026-10-31"),
  rate("s1", "rm-1", 50, "2026-11-01", null),
  rate("s1", "rm-2", 38, "2026-09-01", null),
  rate("s1", "rm-3", 44, "2026-09-01", null),
  rate("s1", "rm-4", 52, "2026-09-01", null),
  rate("s1", "rm-5", 33, "2026-09-01", null),
  rate("s1", "rm-6", 36, "2026-09-01", null),
  rate("s2", "rm-1", 50, "2026-09-01", null),
  rate("s2", "rm-2", 39.5, "2026-09-01", null),
  rate("s2", "rm-3", 45, "2026-09-01", null),
  rate("s2", "rm-4", 51, "2026-09-01", null),
  rate("s2", "rm-5", 34, "2026-09-01", null),
  rate("s2", "rm-6", 37000, "2026-09-01", null, "₹/tonne"),
  rate("s3", "rm-1", 47.8, "2026-09-01", null),
  rate("s3", "rm-2", 37.5, "2026-09-01", null),
  rate("s3", "rm-4", 53, "2026-09-01", null),
  rate("s3", "rm-5", 32.5, "2026-09-01", null),
  rate("s3", "rm-7", 58, "2026-09-01", null),
  rate("s4", "rm-1", 49, "2026-09-01", null),
  rate("s4", "rm-3", 46.5, "2026-09-01", null),
  rate("s4", "rm-7", 59.5, "2026-09-01", null),
];

export const SEED_VEHICLES: Vehicle[] = [
  { id: "v1", type: "Mini Truck", weightCapacityKg: 1500, volumeM3: 8, utilisation: 0.8, tripRate: 4500 },
  { id: "v2", type: "Light Commercial Vehicle", weightCapacityKg: 3500, volumeM3: 18, utilisation: 0.8, tripRate: 7500 },
  { id: "v3", type: "Medium Truck", weightCapacityKg: 9000, volumeM3: 32, utilisation: 0.8, tripRate: 12000 },
  { id: "v4", type: "Heavy Truck", weightCapacityKg: 16000, volumeM3: 45, utilisation: 0.8, tripRate: 18000 },
];

const bom = (n: number, productId: string, lines: [string, string, number][]): Bom => ({
  id: `b${n}`,
  no: `BOM-2026-${String(n).padStart(3, "0")}`,
  productId,
  version: "V1",
  effectiveFrom: "2026-04-01",
  status: "Active",
  basis: "Net Consumption",
  quantityMethod: "Manually Maintained",
  revisionReason: "Initial BOM",
  lines: lines.map(([l, m, q]) => ({ layer: l, materialId: m, qty: q })),
});

export const SEED_BOMS: Bom[] = [
  bom(1, "p1", [["Top Liner", "rm-1", 0.12], ["Fluting 1", "rm-2", 0.1], ["Middle Liner", "rm-3", 0.11], ["Fluting 2", "rm-2", 0.1], ["Bottom Liner", "rm-4", 0.12]]),
  bom(2, "p2", [["Top Liner", "rm-5", 0.1], ["Fluting 1", "rm-6", 0.085], ["Bottom Liner", "rm-5", 0.1]]),
  bom(3, "p3", [["Top Liner", "rm-7", 0.12], ["Fluting 1", "rm-2", 0.1], ["Middle Liner", "rm-3", 0.105], ["Fluting 2", "rm-6", 0.08], ["Bottom Liner", "rm-4", 0.12]]),
  bom(4, "p4", [["Top Liner", "rm-7", 0.11], ["Fluting 1", "rm-6", 0.08], ["Bottom Liner", "rm-5", 0.1]]),
];

export const DEFAULT_CONVERSION: ChargeRow[] = [
  { key: "corrugation", label: "Corrugation Cost", applicable: true, rate: 2.4 },
  { key: "pasting", label: "Pasting / Lamination Cost", applicable: true, rate: 0.6 },
  { key: "cutting", label: "Cutting / Slotting Cost", applicable: true, rate: 0.8 },
  { key: "diecut", label: "Die-Cutting Cost", applicable: false, rate: 1.5 },
  { key: "stitching", label: "Stitching / Jointing Cost", applicable: true, rate: 0.7 },
  { key: "gluing", label: "Gluing Cost", applicable: false, rate: 0.55 },
  { key: "bundling", label: "Bundling / Packing Cost", applicable: true, rate: 0.25 },
  { key: "other", label: "Other Manufacturing Charges", applicable: false, rate: 0 },
];

export function conversionFor(p: Product): ChargeRow[] {
  const dieCut = p.boxType.startsWith("Die-Cut");
  return DEFAULT_CONVERSION.map((row) => {
    if (row.key === "diecut") return { ...row, applicable: dieCut };
    if (row.key === "cutting") return { ...row, applicable: !dieCut };
    if (row.key === "stitching") return { ...row, applicable: p.joint.includes("Stitching") };
    if (row.key === "gluing") return { ...row, applicable: p.joint.includes("Gluing") };
    return { ...row };
  });
}

export function pickSuppliers(p: Product, rates: SupplierRate[], materials: RawMaterial[], asOf: string): Record<number, string> {
  const result: Record<number, string> = {};
  for (const spec of layerSpecs(p, materials)) {
    const options = SEED_SUPPLIERS.map((s) => ({ s, r: applicableRate(rates, s.id, spec.materialId, asOf) }))
      .filter((x): x is { s: Supplier; r: NonNullable<typeof x.r> } => Boolean(x.r))
      .sort((a, b) => a.r.perKg - b.r.perKg);
    if (options[0]) result[spec.seq] = options[0].s.id;
  }
  return result;
}

export const emptyAccessories = (): AccessoryRow[] => [];

export function newCostingDefaults(p: Product): Pick<Costing, "conversion" | "printingRate" | "freight" | "wastagePct" | "accessories"> {
  return {
    conversion: conversionFor(p),
    printingRate: p.printing.required ? 0.9 * Math.max(p.printing.colours, 1) : 0,
    freight: { applicable: true, deliveryLocation: "", dispatchLocation: "Shri Padhmam Manufacturing – Main Plant", mode: "Hired Vehicle", vehicleId: "v2", tripRate: 7500 },
    wastagePct: 5,
    accessories: [],
  };
}

function seedCostings(): Costing[] {
  const rows: [string, string, number, "Draft" | "Finalized", string, string][] = [
    ["c1", "p1", 10000, "Finalized", "2026-10-06", "CST-2026-0048"],
    ["c2", "p1", 5000, "Finalized", "2026-10-12", "CST-2026-0049"],
    ["c3", "p3", 12000, "Draft", "2026-10-20", "CST-2026-0050"],
    ["c4", "p4", 8000, "Finalized", "2026-10-22", "CST-2026-0051"],
    ["c1", "p2", 20000, "Draft", "2026-10-28", "CST-2026-0052"],
    ["c3", "p1", 15000, "Finalized", "2026-11-01", "CST-2026-0053"],
    ["c4", "p2", 6000, "Draft", "2026-11-02", "CST-2026-0054"],
    ["c2", "p1", 3000, "Draft", "2026-11-03", "CST-2026-0055"],
  ];

  return rows.map(([customerId, productId, qty, status, date, no], index) => {
    const p = SEED_PRODUCTS.find((x) => x.id === productId)!;
    const c = SEED_CUSTOMERS.find((x) => x.id === customerId)!;
    const mapping = c.products.find((m) => m.productId === productId) ?? null;
    const defaults = newCostingDefaults(p);
    const base: Costing = {
      id: `cst${index + 1}`,
      no,
      date,
      customerId,
      productId,
      qty,
      status,
      remarks: "",
      preparedBy: "Ramesh Kumar",
      supplierByLayer: pickSuppliers(p, SEED_RATES, SEED_MATERIALS, date),
      rateDate: date,
      ...defaults,
      freight: { ...defaults.freight, deliveryLocation: c.deliveryLocations[0]?.name ?? "" },
      result: null,
      snapshot: null,
    };
    const result = computeCosting(costingToInput(base), { product: p, materials: SEED_MATERIALS, rates: SEED_RATES, vehicles: SEED_VEHICLES, mapping });
    return {
      ...base,
      result,
      snapshot: status === "Finalized" && mapping ? { profitType: mapping.profitType, profitValue: mapping.profitValue, customerItemCode: mapping.customerItemCode, paramVersion: "CFG-2026-V1" } : null,
    };
  });
}

function seedRevisions(costings: Costing[]): Revision[] {
  const make = (
    n: number, costingNo: string, revNo: string, status: "Draft" | "Finalized", date: string, reason: string,
    changes: Record<number, Partial<RevisionLayer>>, tested = false,
  ): Revision => {
    const costing = costings.find((c) => c.no === costingNo)!;
    const p = SEED_PRODUCTS.find((x) => x.id === costing.productId)!;
    const layers: RevisionLayer[] = layerSpecs(p, SEED_MATERIALS).map((spec) => {
      const m = SEED_MATERIALS.find((x) => x.id === spec.materialId)!;
      return { seq: spec.seq, name: spec.name, materialId: spec.materialId, gsm: m.gsm, bf: m.bf, supplierId: costing.supplierByLayer[spec.seq] ?? "", ...changes[spec.seq] };
    });
    const mapping = SEED_CUSTOMERS.find((c) => c.id === costing.customerId)?.products.find((m) => m.productId === p.id) ?? null;
    const result = computeCosting(costingToInput(costing), { product: p, materials: SEED_MATERIALS, rates: SEED_RATES, vehicles: SEED_VEHICLES, mapping }, layers);
    const strength = demoStrength(p, layers.map((l, i) => ({ gsm: l.gsm, bf: l.bf, isFluting: p.layers[i]?.isFluting ?? false })));
    return {
      id: `rev${n}`, no: `QRE-2026-${String(10 + n).padStart(4, "0")}`, revNo, costingId: costing.id, date, status, reason, remarks: "",
      layers,
      tests: { performed: tested, date: tested ? date : "", type: "Bursting Strength Test", bursting: tested ? strength : null, ect: null, bct: null, ref: tested ? "LAB-0042" : "", remarks: "" },
      result, theoreticalStrength: strength,
      quality: demoQuality(strength, p.bursting, false, tested),
    };
  };
  return [
    make(1, "CST-2026-0048", "REV-01", "Finalized", "2026-10-15", "Material Cost Reduction", { 1: { gsm: 150, bf: 20, materialId: "rm-8", supplierId: "s1" } }),
    make(2, "CST-2026-0048", "REV-02", "Draft", "2026-10-18", "Alternative Paper Grade", { 3: { gsm: 150, bf: 16, materialId: "rm-5", supplierId: "s3" } }),
    make(3, "CST-2026-0049", "REV-01", "Finalized", "2026-10-25", "Supplier Rate Change", { 5: { supplierId: "s2" } }, true),
    make(4, "CST-2026-0051", "REV-01", "Draft", "2026-11-02", "Customer Specification Review", { 1: { gsm: 120, bf: 14, materialId: "rm-5", supplierId: "s3" } }),
  ];
}

export const SEED_SNAPSHOTS: StockSnapshot[] = [
  {
    id: "snp1", ref: "SNP-2026-0007", asOf: "2026-11-01", source: "ERP", sourceRef: "ERP-STK-20261101", importedOn: "2026-11-01T09:20:00", importedBy: "Ramesh Kumar", status: "Validated",
    rows: [
      { materialId: "rm-1", available: 500, pending: 300 },
      { materialId: "rm-2", available: 800, pending: 500 },
      { materialId: "rm-3", available: 700, pending: 100 },
      { materialId: "rm-4", available: 1300, pending: 0 },
      { materialId: "rm-5", available: 1500, pending: 0 },
      { materialId: "rm-6", available: 600, pending: 0 },
      { materialId: "rm-7", available: null, pending: null },
    ],
  },
  {
    id: "snp2", ref: "SNP-2026-0006", asOf: "2026-10-25", source: "Excel", sourceRef: "stock_25oct.xlsx", importedOn: "2026-10-25T16:05:00", importedBy: "Lakshmi Subramanian", status: "Warnings",
    rows: [
      { materialId: "rm-1", available: 900, pending: 200 },
      { materialId: "rm-2", available: 400, pending: 0 },
      { materialId: "rm-3", available: 500, pending: 0 },
      { materialId: "rm-4", available: 1000, pending: 0 },
      { materialId: "rm-7", available: 2500, pending: 1000 },
    ],
  },
];

export const SEED_IMPORTS: ImportRecord[] = [
  { id: "imp0007", ref: "IMP-0007", source: "ERP", fileName: "ERP retrieval", date: "2026-11-01", by: "Ramesh Kumar", records: 7, status: "Validated" },
  { id: "imp0006", ref: "IMP-0006", source: "Excel", fileName: "stock_25oct.xlsx", date: "2026-10-25", by: "Lakshmi Subramanian", records: 5, status: "Imported with Warnings" },
  { id: "imp0005", ref: "IMP-0005", source: "CSV", fileName: "stock_18oct.csv", date: "2026-10-18", by: "Karthik Raj", records: 0, status: "Validation Failed" },
];

export const SEED_PLANS: PurchasePlan[] = [
  {
    id: "pl1", no: "PPL-2026-0041", date: "2026-11-01", productId: "p1", customerId: "", qty: 10000, status: "Completed", remarks: "", bomId: "b1", snapshotId: "snp1", calculated: true,
    indent: { no: "IND-2026-0012", date: "2026-11-01", requiredBy: "2026-11-10", remarks: "", status: "Prepared", lines: [] },
  },
  { id: "pl2", no: "PPL-2026-0042", date: "2026-11-01", productId: "p2", customerId: "c4", qty: 5000, status: "Completed", remarks: "", bomId: "b2", snapshotId: "snp1", calculated: true, indent: null },
  { id: "pl3", no: "PPL-2026-0043", date: "2026-11-02", productId: "p3", customerId: "", qty: 12000, status: "Draft", remarks: "", bomId: "b3", snapshotId: "", calculated: false, indent: null },
  { id: "pl4", no: "PPL-2026-0044", date: "2026-11-03", productId: "p4", customerId: "c4", qty: 8000, status: "Draft", remarks: "", bomId: "b4", snapshotId: "snp1", calculated: true, indent: null },
];

export interface SeedBundle {
  materials: RawMaterial[];
  products: Product[];
  customers: Customer[];
  suppliers: Supplier[];
  rates: SupplierRate[];
  vehicles: Vehicle[];
  boms: Bom[];
  costings: Costing[];
  revisions: Revision[];
  plans: PurchasePlan[];
  snapshots: StockSnapshot[];
  imports: ImportRecord[];
}

export function buildSeed(): SeedBundle {
  const costings = seedCostings();
  return {
    materials: SEED_MATERIALS,
    products: SEED_PRODUCTS,
    customers: SEED_CUSTOMERS,
    suppliers: SEED_SUPPLIERS,
    rates: SEED_RATES,
    vehicles: SEED_VEHICLES,
    boms: SEED_BOMS,
    costings,
    revisions: seedRevisions(costings),
    plans: SEED_PLANS.map((plan) => {
      if (!plan.indent || plan.indent.lines.length > 0) return plan;
      const reqs = requirements(SEED_BOMS.find((b) => b.id === plan.bomId), plan.qty, SEED_SNAPSHOTS.find((s) => s.id === plan.snapshotId));
      return { ...plan, indent: { ...plan.indent, lines: indentLinesFrom(reqs) } };
    }),
    snapshots: SEED_SNAPSHOTS,
    imports: SEED_IMPORTS,
  };
}
