/**
 * Master data definitions, taken from the "Shri Padhmam ERP – Masters v13"
 * stakeholder prototype. Shared by the server (validation, storage) and the UI
 * (forms, lists, menu), so a field is defined once.
 */

export const MASTER_SLUGS = [
  "companies",
  "branches",
  "number-settings",
  "uoms",
  "suppliers",
  "item-categories",
  "characteristics",
  "items",
  "item-characteristics",
  "supplier-maps",
  "customers",
  "product-categories",
  "boms",
  "equipment-categories",
  "machines",
  "transporters",
  "contractors",
] as const;

export type MasterSlug = (typeof MASTER_SLUGS)[number];

/**
 * Field control types:
 * - choice:A|B   fixed list        - ref:<slug>   pick a record by code
 * - cat:<slug>   pick a record by name (categories)
 * - symbols      UOM symbol        - bomparent    FG / semi-finished item for a BOM
 * - specitem     item whose category carries characteristic specifications
 * - phone        exactly 10 digits (mobile number format)
 * - indianStates, months, pincode (6-digit), india (fixed "India"), singlecompany (read-only)
 */
export type FieldType =
  | "text"
  | "email"
  | "phone"
  | "mobile10"
  | "number"
  | "date"
  | "textarea"
  | "pincode"
  | "india"
  | "indianStates"
  | "months"
  | "symbols"
  | "bomparent"
  | "specitem"
  | `combo:${string}`
  | "singlecompany"
  | `choice:${string}`
  | `ref:${MasterSlug}`
  | `cat:${MasterSlug}`;

export interface MasterField {
  readonly key: string;
  readonly label: string;
  readonly type: FieldType;
  readonly required?: boolean;
  /** Value a new record starts with (and a record saved without this field gets). */
  readonly default?: string;
}

export interface MasterDef {
  readonly slug: MasterSlug;
  readonly title: string;
  /** Code prefix: ITM → ITM0001. Branches use SP → SP3. */
  readonly prefix: string;
  readonly fields: readonly MasterField[];
  /** Columns shown in the list (keys of fields, plus "id" for the code). */
  readonly cols: readonly string[];
  readonly note: string;
}

const f = (
  key: string,
  label: string,
  type: FieldType = "text",
  required = false,
): MasterField => ({ key, label, type, required });

/**
 * The terms and conditions printed on a supplier's purchase orders, in printed order. The
 * "Credit Days" / "Payment Terms" line follows GST and comes from the supplier's Payment Terms.
 */
export const SUPPLIER_TERMS: readonly {
  readonly key: string;
  readonly title: string;
  readonly type: "text" | "textarea";
  readonly default: string;
}[] = [
  {
    key: "termQuality",
    title: "Quality",
    type: "textarea",
    default:
      "i) Material should be free from dust/rust\nii) Online rejection shall be reported time to time and the rejected materials will be returned back to you duly invoiced",
  },
  {
    key: "termPacking",
    title: "Packing",
    type: "text",
    default: "As per the standard packaging, cost included in the basic price",
  },
  { key: "termForwarding", title: "Forwarding", type: "text", default: "As per INCO Terms agreed - Exw/FCA" },
  { key: "termDelivery", title: "Delivery", type: "text", default: "To the shipping address" },
  { key: "termInsurance", title: "Insurance", type: "text", default: "By Us" },
  {
    key: "termFreight",
    title: "Freight",
    type: "text",
    default: "Courier charges extra at actuals, shall be included in the invoice",
  },
  { key: "termGst", title: "GST", type: "text", default: "18%" },
  {
    key: "termDocuments",
    title: "Documents",
    type: "textarea",
    default:
      "Invoice Cum Delivery Challan - Triplicate copies should be sent along with the consignment\nPack List - Should be sent along with the consignment\nCertificate of Analysis/Test Report - Should be sent along with the consignment",
  },
  {
    key: "termValidity",
    title: "Validity",
    type: "textarea",
    default:
      "The Buyer reserves the right to cancel or amend this order or any part thereof without assigning any reason at any time.",
  },
];

/** Kinds of job work offered when entering a contractor; any other can be typed. */
export const CONTRACTOR_JOB_WORK = [
  "Cutting and Machining",
  "Moulding",
  "Polishing",
  "Assembly",
  "Grinding",
  "Filling and Packaging",
  "Mixing and Blending",
] as const;

const address = (prefix: string, title: string, required: boolean): MasterField[] => [
  f(`${prefix}Address1`, `${title}Address – Line 1`, "text", required),
  f(`${prefix}Address2`, `${title}Address – Line 2`),
  f(`${prefix}City`, `${title}City / Town`, "text", required),
  f(`${prefix}District`, `${title}District`),
  f(`${prefix}State`, `${title}State / Union Territory`, "indianStates", required),
  f(`${prefix}Pincode`, `${title}PIN Code`, "pincode", required),
  f(`${prefix}Country`, `${title}Country`, "india"),
];

export const MASTER_DEFS: Readonly<Record<MasterSlug, MasterDef>> = {
  companies: {
    slug: "companies",
    title: "Company Profile",
    prefix: "COM",
    fields: [
      f("name", "Company Name", "text", true),
      f("address1", "Registered Address Line 1", "text", true),
      f("address2", "Registered Address Line 2"),
      f("city", "City / Town", "text", true),
      f("district", "District"),
      f("state", "State / Union Territory", "indianStates", true),
      f("pincode", "PIN Code", "pincode", true),
      f("country", "Country", "india", true),
      f("yearType", "Numbering Year Type", "choice:Calendar Year|Financial Year|Custom Year", true),
      f("startMonth", "Numbering Year Start Month", "months", true),
      f("startDay", "Numbering Year Start Day", "number", true),
      f("yearLabel", "Year Shown in Document Number", "choice:Starting Year|Ending Year", true),
    ],
    cols: ["id", "name", "yearType"],
    note: "One company profile for all branches. Enter the registered address in Indian format. Numbering year-end is configured here; bank details remain at Branch level.",
  },
  branches: {
    slug: "branches",
    title: "Branch Master",
    prefix: "SP",
    fields: [
      f("name", "Branch Name", "text", true),
      f("company", "Company", "singlecompany", true),
      f("address1", "Address Line 1", "text", true),
      f("address2", "Address Line 2"),
      f("city", "City / Town", "text", true),
      f("district", "District"),
      f("state", "State / Union Territory", "indianStates", true),
      f("pincode", "PIN Code", "pincode", true),
      f("country", "Country", "india", true),
      f("gst", "Branch GST Number"),
      f("phone", "Contact Number", "phone"),
      f("email", "Email Address", "email"),
      f("bankName", "Bank Name"),
      f("bankBranch", "Bank Branch"),
      f("holder", "Account Holder"),
      f("account", "Account Number"),
      f("ifsc", "IFSC Code"),
      f("accountType", "Account Type", "choice:Current|Savings"),
    ],
    cols: ["id", "name", "city", "bankName"],
    note: "Shows the branch selected in the header. All branches belong to the single Company Profile. New branch codes SP1, SP2, SP3… are auto-assigned. Switch branch in the header to open another branch. The head office, your own branch and branches with active users cannot be deactivated.",
  },
  "number-settings": {
    slug: "number-settings",
    title: "Document Numbering · Starting Sequence",
    prefix: "NUM",
    fields: [f("startSerial", "Starting Sequence", "number", true)],
    cols: [],
    note: "Company, active branch, transaction type, abbreviation and numbering year are derived automatically. Only Starting Sequence is editable.",
  },
  uoms: {
    slug: "uoms",
    title: "Unit of Measure Master",
    prefix: "UOM",
    fields: [
      f("name", "UOM Name", "text", true),
      f("symbol", "UOM Symbol", "text", true),
      f("decimals", "Decimal Places", "choice:0|1|2|3", true),
    ],
    cols: ["id", "name", "symbol", "decimals"],
    note: "UOM codes are automatic. Decimal Places limits quantities entered in this UOM (e.g. kg = 3 → 10.125; Number = 0 → whole numbers only). No alternate UOM or conversion factors.",
  },
  suppliers: {
    slug: "suppliers",
    title: "Supplier Master",
    prefix: "SUP",
    fields: [
      f("name", "Supplier Name", "text", true),
      f("gst", "GST Number"),
      f("primaryName", "Contact Person Name", "text", true),
      f("primaryPhone", "Contact Number", "phone", true),
      f("primaryEmail", "Email Address", "email", true),
      f("secondaryName", "Secondary Contact Person"),
      f("secondaryPhone", "Secondary Contact Number", "phone"),
      f("secondaryEmail", "Secondary Contact Email", "email"),
      f("paymentType", "Payment Terms", "choice:Credit / Delayed Payment|Advance Payment", true),
      f("creditDays", "Credit Period (Days)", "number"),
      f("advancePercent", "Advance Payment (%)", "number"),
      ...address("corp", "Corporate ", true),
      ...address("factory", "Factory ", true),
      ...SUPPLIER_TERMS.map(
        (t): MasterField => ({ key: t.key, label: t.title, type: t.type, default: t.default }),
      ),
    ],
    cols: ["id", "name", "primaryName", "paymentType"],
    note: "Supplier contact details and payment terms are maintained here. Corporate Address and Factory Address are recorded separately using the Indian address format. Terms and Conditions start with the standard wording and are printed on this supplier's purchase orders, with the payment line taken from Payment Terms.",
  },
  transporters: {
    slug: "transporters",
    title: "Transporter Master",
    prefix: "TRN",
    fields: [
      f("name", "Transporter Name", "text", true),
      f("truckNo", "Truck No.", "text", true),
      f("driverName", "Driver Name", "text", true),
      f("driverMobile", "Driver Mobile No.", "mobile10", true),
    ],
    cols: ["id", "name", "truckNo", "driverName", "driverMobile"],
    note: "Transporters with their truck and driver details. The driver mobile number must be 10 digits. New records are Active by default.",
  },
  contractors: {
    slug: "contractors",
    title: "Contractor Master",
    prefix: "CON",
    fields: [
      f("name", "Contractor Name", "text", true),
      f("gst", "GST Number"),
      f("jobWork", "Nature of Job Work", `combo:${CONTRACTOR_JOB_WORK.join("|")}`),
      f("contactPerson", "Contact Person Name"),
      f("phone", "Contact Number", "mobile10"),
      f("email", "Email Address", "email"),
      f("address1", "Address – Line 1", "text", true),
      f("address2", "Address – Line 2"),
      f("city", "City / Town", "text", true),
      f("district", "District"),
      f("state", "State / Union Territory", "indianStates", true),
      f("pincode", "PIN Code", "pincode", true),
      f("country", "Country", "india"),
      f("remarks", "Remarks", "textarea"),
    ],
    cols: ["id", "name", "jobWork", "contactPerson", "phone", "city"],
    note: "Contractors for job work and outsourced processing. The contractor code is generated when you save. New records are Active by default.",
  },
  "item-categories": {
    slug: "item-categories",
    title: "Item Category Master",
    prefix: "IC",
    fields: [
      f("name", "Item Category Name", "text", true),
      f("qcCharacteristics", "QC Characteristics Applicable", "choice:Yes|No", true),
    ],
    cols: ["id", "name", "qcCharacteristics"],
    note: "Classification for Raw Material, Packing Material, Bulk Chemical, Semi-Finished Goods, Finished Goods and Spares. Items of categories with QC Characteristics Applicable = Yes can be mapped in Item Characteristics Mapping.",
  },
  characteristics: {
    slug: "characteristics",
    title: "Characteristics Master",
    prefix: "CH",
    fields: [f("name", "Characteristic Name", "text", true)],
    cols: ["id", "name"],
    note: "Maintain reusable characteristic names here. Standards belong only to the respective Item Master Specifications mapping.",
  },
  items: {
    slug: "items",
    title: "Item Master",
    prefix: "ITM",
    fields: [
      f("type", "Item Category", "cat:item-categories", true),
      f("name", "Item Name / SAP Description", "text", true),
      f("family", "Product Category", "cat:product-categories"),
      f("uom", "UOM", "symbols", true),
      f("fer", "SAP FER Code"),
      f("mrp", "MRP", "number"),
      f("unitsPerCase", "Units per Box", "number"),
    ],
    cols: ["id", "name", "type", "family", "uom", "fer"],
    note: "One master maintains all materials, semi-finished goods and finished products. SAP FER Code is entered on every item. MRP applies to finished goods only. No conversion-factor fields. Characteristics and their Standards are maintained in Item Characteristics Mapping.",
  },
  "item-characteristics": {
    slug: "item-characteristics",
    title: "Item Characteristics Mapping",
    prefix: "ICM",
    fields: [f("item", "Item", "specitem", true)],
    // itemCode / itemName / type are filled in from the Item Master when listing.
    cols: ["id", "itemName", "itemCode", "type"],
    note: "Map reusable Characteristics (from Characteristics Master) to an item and enter the item-specific Standard. One mapping per item, for Raw Material, Packing Material, Bulk Chemical and Finished Goods. GRN Incoming QC later shows these Standards as read-only and Quality enters the Observation.",
  },
  "supplier-maps": {
    slug: "supplier-maps",
    title: "Supplier–Item Mapping",
    prefix: "SIM",
    fields: [f("supplier", "Supplier", "ref:suppliers", true)],
    cols: ["id", "supplier"],
    note: "One supplier header can contain many item rows, each with its own lead time, minimum order quantity (MOQ) and dated purchase price. Historical supplier-item prices are retained. The same item can be mapped to multiple suppliers.",
  },
  customers: {
    slug: "customers",
    title: "Customer Master",
    prefix: "CUS",
    fields: [
      f("name", "Company Name", "text", true),
      f("contact", "Contact Person Name", "text", true),
      f("phone", "Contact Number", "mobile10"),
      f("email", "Email Address", "email"),
      f("gst", "GST Number"),
      f("contractStart", "Contract Valid From", "date", true),
      f("contractEnd", "Contract Valid Until", "date", true),
      // Status is shown right after the contract dates (see the form), then the address.
      f("address1", "Address Line 1", "text", true),
      f("address2", "Address Line 2"),
      f("city", "City / Town", "text", true),
      f("district", "District"),
      f("state", "State / Union Territory", "indianStates", true),
      f("pincode", "PIN Code", "pincode", true),
      f("country", "Country", "india"),
    ],
    cols: ["id", "name", "contact", "phone", "contractStart", "contractEnd"],
    note: "The Customer Indent dropdown selects customer Company Name. The address uses the Indian format (like Branch Master). Delivery locations are kept in the Warehouses table; only the Warehouse Name is mandatory there. Contract validity dates are mandatory and contracts expiring within 30 days are highlighted.",
  },
  "product-categories": {
    slug: "product-categories",
    title: "Product Category Master",
    prefix: "PC",
    fields: [
      f("itemCategory", "Item Category", "cat:item-categories", true),
      f("name", "Product Family", "text", true),
    ],
    cols: ["id", "name", "itemCategory"],
    note: "Product families (e.g. Floor Cleaner, Glass Cleaner) are mapped to an Item Category. In Item Master, the Product Category list shows only the families mapped to the item's category.",
  },
  boms: {
    slug: "boms",
    title: "BOM Master",
    prefix: "BOM",
    fields: [
      f("type", "Item Type", "choice:Finished Goods|Semi-Finished Goods", true),
      f("parent", "Product / Semi-Finished Item", "bomparent", true),
      f("qty", "BOM Quantity", "number", true),
    ],
    cols: ["id", "type", "parent", "qty"],
    note: "Auto BOM code. One BOM per selected Product or Semi-Finished Item; component UOM is fetched from Item Master. Circular dependencies are blocked.",
  },
  "equipment-categories": {
    slug: "equipment-categories",
    title: "Equipment Category Master",
    prefix: "EQC",
    fields: [f("name", "Equipment Category Name", "text", true)],
    cols: ["id", "name"],
    note: "Categories used to classify machines and equipment (e.g. Mixer, Filling Machine). The Equipment Category field in Machine / Equipment Master is picked from this list.",
  },
  machines: {
    slug: "machines",
    title: "Machine / Equipment Master",
    prefix: "EQ",
    fields: [
      f("name", "Equipment Name", "text", true),
      f("category", "Equipment Category", "cat:equipment-categories", true),
      f(
        "equipmentType",
        "Equipment Type",
        "choice:Production Equipment|Support Equipment|Utility Equipment",
      ),
      f("description", "Equipment Description / Notes", "textarea"),
    ],
    cols: ["id", "name", "category", "equipmentType", "branch"],
    note: "Equipment belongs to the branch selected in the header; the list shows that branch's equipment. Maintenance Schedules, Components and Section Dependencies are configurable; actual breakdowns and maintenance execution remain separate transactions.",
  },
};

/** Masters menu, grouped as in the prototype. */
export const MASTER_GROUPS: readonly (readonly [string, readonly MasterSlug[]])[] = [
  ["Organization & General", ["branches", "number-settings", "uoms"]],
  ["Business Partner", ["customers", "suppliers", "supplier-maps", "transporters", "contractors"]],
  [
    "Item & Product",
    [
      "item-categories",
      "characteristics",
      "items",
      "item-characteristics",
      "product-categories",
      "boms",
    ],
  ],
  ["Machine & Equipment", ["equipment-categories", "machines"]],
];

export const masterHref = (slug: MasterSlug) => `/master/${slug}`;
export const isMasterSlug = (value: string): value is MasterSlug =>
  (MASTER_SLUGS as readonly string[]).includes(value);

export const INDIAN_STATES = [
  "Andhra Pradesh",
  "Arunachal Pradesh",
  "Assam",
  "Bihar",
  "Chhattisgarh",
  "Goa",
  "Gujarat",
  "Haryana",
  "Himachal Pradesh",
  "Jharkhand",
  "Karnataka",
  "Kerala",
  "Madhya Pradesh",
  "Maharashtra",
  "Manipur",
  "Meghalaya",
  "Mizoram",
  "Nagaland",
  "Odisha",
  "Punjab",
  "Rajasthan",
  "Sikkim",
  "Tamil Nadu",
  "Telangana",
  "Tripura",
  "Uttar Pradesh",
  "Uttarakhand",
  "West Bengal",
  "Andaman and Nicobar Islands",
  "Chandigarh",
  "Dadra and Nagar Haveli and Daman and Diu",
  "Delhi",
  "Jammu and Kashmir",
  "Ladakh",
  "Lakshadweep",
  "Puducherry",
] as const;

/** Predefined ERP transaction types for document numbering. */
export const ERP_DOCUMENTS: readonly (readonly [string, string])[] = [
  ["PO", "Procurement · Purchase Order"],
  ["PI", "Procurement · Purchase Indent"],
  ["GR", "Inventory · Goods Receipt Note"],
  ["QI", "Quality · QC Inspection Request"],
  ["OQ", "Quality · AOQ Inspection Request"],
  ["CI", "Sales Planning · Customer Indent"],
  ["DC", "Dispatch · Delivery Challan"],
];

/**
 * Whether an item category is finished goods. The standard name is "Finished Goods"; a
 * company may have named it "Product" or "Finished Products" in its Item Category Master.
 */
export const isFinishedGoods = (category: unknown): boolean =>
  ["finished goods", "finished products", "product"].includes(
    String(category ?? "").trim().toLowerCase(),
  );

/** Whether an item of `category` can be the parent of a BOM with this Item Type. */
export const isBomParent = (category: unknown, bomType: unknown): boolean =>
  bomType === "Finished Goods" ? isFinishedGoods(category) : category === bomType;

/** Default QC-characteristics setting for categories created before the setting existed (prototype rule). */
export const SPEC_APPLICABLE = [
  "Raw Material",
  "Packing Material",
  "Bulk Chemical",
  "Finished Goods",
] as const;

/** Phone / contact numbers: exactly 10 digits. */
export const PHONE_PATTERN = /^\d{10}$/;

/** Mobile / contact numbers that must be exactly 10 digits. */
export const MOBILE10_PATTERN = /^\d{10}$/;

/** Decimal places allowed for a UOM symbol (3 when the UOM is not in the master). */
export function uomDecimals(
  uoms: readonly { symbol: string; decimals?: number }[],
  symbol: string | undefined,
): number {
  const d = uoms.find((u) => u.symbol === symbol)?.decimals;
  return typeof d === "number" && d >= 0 ? d : 3;
}

/** Number of digits after the decimal point in a typed quantity. */
export function decimalPlaces(value: unknown): number {
  const fraction = String(value ?? "")
    .trim()
    .split(".")[1];
  return fraction ? fraction.length : 0;
}

export type Cell = string | number | boolean | null | undefined;
export interface SpecRow {
  characteristicId: string;
  characteristic: string;
  standard: string;
}
export interface PriceHistory {
  price: string;
  effectiveFrom: string;
  effectiveTo: string;
  /** Who changed the price (the user whose save replaced this one). Absent on older entries. */
  updatedBy?: string;
}
export interface SupplierLine {
  item: string;
  lead: string;
  /** Minimum order quantity, in the item's UOM. */
  moq: string;
  price: string;
  effectiveFrom: string;
  priceHistory: PriceHistory[];
}
/** A customer's delivery location (child row of Customer Master). */
export interface WarehouseRow {
  name: string;
  address1: string;
  address2: string;
  city: string;
  district: string;
  state: string;
  pincode: string;
  /** Optional GST number of this warehouse. */
  gst: string;
}
export interface BomLine {
  item: string;
  qty: string;
}
export interface ScheduleRow {
  activity: string;
  frequency: string;
  interval: string;
  notes: string;
}
export interface ComponentRow {
  itemId: string;
  qty: string;
  notes: string;
}
export interface DependencyRow {
  dependencyType: string;
  reference: string;
  notes: string;
}

/** A master record as exchanged with the UI. `id` is the master code (ITM0001, SP1…). */
export interface MasterRecord {
  id: string;
  active: boolean;
  [field: string]: unknown;
}

/** Small lists every master form may need for dropdowns. */
export interface MasterLookups {
  company: { id: string; name: string } | null;
  branches: { id: string; name: string; active: boolean }[];
  uoms: { id: string; name: string; symbol: string; decimals: number; active: boolean }[];
  /** `qcCharacteristics` = items of this category can have an Item Characteristics Mapping. */
  itemCategories: { id: string; name: string; qcCharacteristics: boolean; active: boolean }[];
  /** `itemCategory` = name of the Item Category the family is mapped to. */
  productCategories: { id: string; name: string; itemCategory: string; active: boolean }[];
  equipmentCategories: { id: string; name: string; active: boolean }[];
  characteristics: { id: string; name: string; active: boolean }[];
  items: { id: string; name: string; type: string; uom: string; active: boolean }[];
  suppliers: { id: string; name: string; active: boolean }[];
}

/** Context for screens bound to the signed-in user's branch (numbering, equipment). */
export interface MasterContext {
  branchCode: string;
  branchName: string;
  companyName: string;
  numberingYear: string;
}

/** Two-digit numbering year from the company's numbering-year settings. */
export function numberingYear(cfg: Readonly<Record<string, unknown>>, now = new Date()): string {
  const type = String(cfg.yearType ?? "Financial Year");
  const month =
    type === "Calendar Year" ? 1 : type === "Financial Year" ? 4 : Number(cfg.startMonth || 1);
  const day = type === "Custom Year" ? Number(cfg.startDay || 1) : 1;
  let year = now.getFullYear();
  if (now.getMonth() + 1 < month || (now.getMonth() + 1 === month && now.getDate() < day))
    year -= 1;
  if (type === "Calendar Year") year = now.getFullYear();
  if (cfg.yearLabel === "Ending Year" && type !== "Calendar Year") year += 1;
  return String(year).slice(-2);
}
