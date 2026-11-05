export type DocStatus = "Draft" | "Finalized";
export type ActiveStatus = "Active" | "Inactive";
export type ProfitType = "Per Box" | "Per Kg" | "Percentage";
export type QualityResult = "Meets Target" | "Below Target" | "Not Evaluated" | "Pending Test";

export interface RawMaterial {
  id: string;
  code: string;
  erpCode: string;
  name: string;
  category: "Paper" | "Adhesive" | "Other";
  paperType: string;
  gsm: number;
  bf: number;
  shade: string;
  width: number; // cm
  form: "Reel" | "Sheet";
  uom: string;
  status: ActiveStatus;
}

export interface ProductLayer {
  seq: number;
  name: string;
  materialId: string;
  isFluting: boolean;
  flute?: string;
}

export interface Product {
  id: string;
  sku: string;
  name: string;
  category: string;
  boxType: string;
  length: number;
  breadth: number;
  height: number;
  uom: "mm" | "cm" | "inch";
  dimType: "Internal" | "External";
  ply: 3 | 5;
  flute: string;
  joint: string;
  printing: { required: boolean; type: string; method: string; colours: number; ink: string };
  bursting: number; // kg/cm2
  ect: number | null;
  bct: number | null;
  feasibility: "Pending Evaluation" | "Feasible" | "Not Feasible";
  status: ActiveStatus;
  layers: ProductLayer[];
  specRevision: string;
}

export interface ProfitMapping {
  productId: string;
  customerItemCode: string;
  customerItemDescription: string;
  profitType: ProfitType;
  profitValue: number;
  effectiveFrom: string;
  status: ActiveStatus;
}

export interface Contact {
  name: string;
  department: string;
  designation: string;
  mobile: string;
  email: string;
  primary: boolean;
}

export interface DeliveryLocation {
  code: string;
  name: string;
  address: string;
  city: string;
  state: string;
  pin: string;
  isDefault: boolean;
}

export interface Customer {
  id: string;
  code: string;
  name: string;
  displayName: string;
  type: string;
  industry: string;
  constitution: string;
  gstType: string;
  gstin: string;
  pan: string;
  since: string;
  status: ActiveStatus;
  billing: { line1: string; line2: string; city: string; district: string; state: string; pin: string; country: string };
  contacts: Contact[];
  deliveryLocations: DeliveryLocation[];
  products: ProfitMapping[];
  remarks: string;
}

export interface Supplier {
  id: string;
  code: string;
  erpCode: string;
  name: string;
  type: string;
  gstin: string;
  pan: string;
  contact: string;
  mobile: string;
  email: string;
  city: string;
  state: string;
  status: ActiveStatus;
  materialIds: string[];
  extraContacts: { name: string; department: string; mobile: string; email: string }[];
  remarks: string;
}

export interface SupplierRate {
  id: string;
  supplierId: string;
  materialId: string;
  supplierMaterialCode: string;
  uom: "₹/kg" | "₹/tonne";
  rate: number;
  from: string;
  to: string | null;
  gst: "Exclusive" | "Inclusive";
  freight: "Excluded" | "Included";
  ref: string;
}

export interface BomLine {
  layer: string;
  materialId: string;
  qty: number; // kg per box
  component?: boolean;
}

export interface Bom {
  id: string;
  no: string;
  productId: string;
  version: string;
  effectiveFrom: string;
  status: "Draft" | "Active" | "Inactive";
  basis: "Net Consumption" | "Wastage-Inclusive";
  quantityMethod: "Calculation-Based" | "Manually Maintained";
  lines: BomLine[];
  revisionReason: string;
}

export interface AccessoryRow {
  id: string;
  type: string;
  description: string;
  materialId: string;
  length: number;
  width: number;
  ply: number;
  qtyPerBox: number;
}

export interface ChargeRow {
  key: string;
  label: string;
  applicable: boolean;
  rate: number; // ₹ per box
}

export interface FreightInput {
  applicable: boolean;
  deliveryLocation: string;
  dispatchLocation: string;
  mode: "Own Vehicle" | "Hired Vehicle" | "Other";
  vehicleId: string;
  tripRate: number;
}

export interface Vehicle {
  id: string;
  type: string;
  weightCapacityKg: number;
  volumeM3: number;
  utilisation: number; // 0-1
  tripRate: number;
}

export interface CostingResult {
  sheetLength: number;
  sheetWidth: number;
  sheetArea: number;
  layerWeights: { seq: number; name: string; materialId: string; kgPerBox: number; rate: number | null; cost: number | null }[];
  boardWeight: number;
  finishedBoxWeight: number;
  wastageWeight: number;
  materialWeightPerBox: number;
  totalMaterialKg: number;
  paperCost: number;
  wastageCost: number;
  accessoriesCost: number;
  conversionCost: number;
  printingCost: number;
  otherCost: number;
  freightCost: number;
  shipmentWeightKg: number;
  shipmentVolumeM3: number;
  vehiclesByWeight: number;
  vehiclesByVolume: number;
  vehicles: number;
  mfgCost: number;
  profitPerBox: number;
  sellingPrice: number;
  totalSellingValue: number;
  totalProfit: number;
  missingRates: string[];
}

export interface Costing {
  id: string;
  no: string;
  date: string;
  customerId: string;
  productId: string;
  qty: number;
  status: DocStatus;
  remarks: string;
  preparedBy: string;
  /** Standard builds up from cost; Reverse works back from a customer target price. Absent on older saved data = Standard. */
  costingType?: "Standard" | "Reverse";
  /** Customer target selling price / box (Reverse costing only). */
  targetPrice?: number | null;
  /** layer seq -> supplier id */
  supplierByLayer: Record<number, string>;
  rateDate: string;
  accessories: AccessoryRow[];
  conversion: ChargeRow[];
  printingRate: number;
  freight: FreightInput;
  wastagePct: number;
  result: CostingResult | null;
  /** Snapshot captured on finalization. */
  snapshot: { profitType: ProfitType; profitValue: number; customerItemCode: string; paramVersion: string } | null;
}

export interface RevisionLayer {
  seq: number;
  name: string;
  materialId: string;
  gsm: number;
  bf: number;
  supplierId: string;
}

export interface Revision {
  id: string;
  no: string;
  revNo: string;
  costingId: string;
  date: string;
  status: DocStatus;
  reason: string;
  remarks: string;
  layers: RevisionLayer[];
  tests: { performed: boolean; date: string; type: string; bursting: number | null; ect: number | null; bct: number | null; ref: string; remarks: string };
  result: CostingResult | null;
  quality: QualityResult;
  theoreticalStrength: number | null;
  /** Manual final selling price / box. Null or absent = use the suggested price. */
  finalPriceOverride?: number | null;
  overrideReason?: string;
}

export interface StockRow {
  materialId: string;
  /** null means missing (never treated as zero). */
  available: number | null;
  pending: number | null;
}

export interface StockSnapshot {
  id: string;
  ref: string;
  asOf: string;
  source: "Excel" | "CSV" | "ERP";
  sourceRef: string;
  importedOn: string;
  importedBy: string;
  status: "Validated" | "Warnings" | "Failed";
  rows: StockRow[];
}

export interface IndentLine {
  materialId: string;
  required: number;
  available: number;
  pending: number;
  shortage: number;
  qty: number;
  remarks: string;
}

export interface Indent {
  no: string;
  date: string;
  requiredBy: string;
  remarks: string;
  status: "Not Prepared" | "Prepared";
  lines: IndentLine[];
}

export interface PurchasePlan {
  id: string;
  no: string;
  date: string;
  productId: string;
  customerId: string;
  qty: number;
  status: "Draft" | "Completed";
  remarks: string;
  bomId: string;
  snapshotId: string;
  calculated: boolean;
  indent: Indent | null;
}

export interface ImportRecord {
  id: string;
  ref: string;
  source: string;
  fileName: string;
  date: string;
  by: string;
  records: number;
  status: string;
}
