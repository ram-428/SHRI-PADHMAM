import { MASTER_SLUGS } from "@/features/masters/definitions";

import type { Collections } from "./db";
import type { MasterDoc } from "./models";

/**
 * Sample master data from the "Masters v13" stakeholder prototype. Loaded once
 * (the organization document remembers it), so records you delete later are
 * not re-created on restart. Branches and the company already exist and are kept.
 */

const ITEMS: [string, string, string, string, string, string, string][] = [
  // id, name, type, family, uom, fer, mrp
  [
    "ITM0001",
    "MM FC Lmn R260 1000ml/12IN",
    "Finished Goods",
    "Floor Cleaner",
    "Case",
    "413438",
    "260",
  ],
  [
    "ITM0002",
    "MM FC Flrl R260 1000ml/12IN",
    "Finished Goods",
    "Floor Cleaner",
    "Case",
    "413439",
    "260",
  ],
  [
    "ITM0003",
    "MM FC Lvndr R260 1000ml/12IN",
    "Finished Goods",
    "Floor Cleaner",
    "Case",
    "413440",
    "260",
  ],
  [
    "ITM0004",
    "MM FC Lmn R260 1000 + 500ml Free/8 IN",
    "Finished Goods",
    "Floor Cleaner",
    "Case",
    "413441",
    "260",
  ],
  [
    "ITM0005",
    "MM FC Flrl R260 1000 + 500ml Free/8 IN",
    "Finished Goods",
    "Floor Cleaner",
    "Case",
    "413442",
    "260",
  ],
  [
    "ITM0006",
    "MM FC Lvndr R260 1000 + 500ml Free/8 IN",
    "Finished Goods",
    "Floor Cleaner",
    "Case",
    "413443",
    "260",
  ],
  [
    "ITM0007",
    "MM FC Lmn R111 OFF R399 2L/6IN",
    "Finished Goods",
    "Floor Cleaner",
    "Case",
    "413449",
    "399",
  ],
  [
    "ITM0008",
    "MM FC Flrl R111 OFF R399 2L/6IN",
    "Finished Goods",
    "Floor Cleaner",
    "Case",
    "413447",
    "399",
  ],
  [
    "ITM0009",
    "MM FC Lvndr R111 OFF R399 2L/6IN",
    "Finished Goods",
    "Floor Cleaner",
    "Case",
    "413448",
    "399",
  ],
  [
    "ITM0010",
    "MM FC Lmn 1.5L+500ml R383 2L/6 IN",
    "Finished Goods",
    "Floor Cleaner",
    "Case",
    "413445",
    "383",
  ],
  [
    "ITM0011",
    "MM FC Flrl 1.5L+500ml R383 2L/6 IN",
    "Finished Goods",
    "Floor Cleaner",
    "Case",
    "413446",
    "383",
  ],
  [
    "ITM0012",
    "MM FC Lvndr 1.5L+500ml R383 2L/6 IN",
    "Finished Goods",
    "Floor Cleaner",
    "Case",
    "413444",
    "383",
  ],
  [
    "ITM0013",
    "MM FC Lmn R13 OFF R116 500ML/24IN",
    "Finished Goods",
    "Floor Cleaner",
    "Case",
    "413389",
    "116",
  ],
  [
    "ITM0014",
    "MM FC Flrl R13 OFF R116 500ml/24IN",
    "Finished Goods",
    "Floor Cleaner",
    "Case",
    "413388",
    "116",
  ],
  [
    "ITM0015",
    "MM FC Lvndr R13 OFF R116 500ml/24IN",
    "Finished Goods",
    "Floor Cleaner",
    "Case",
    "413437",
    "116",
  ],
  [
    "ITM0016",
    "MM GC Rs6Off Trigger R72 250ml/24 IN",
    "Finished Goods",
    "Glass Cleaner",
    "Case",
    "391730",
    "72",
  ],
  [
    "ITM0017",
    "MM GC R10 OFF Trgr R110 500ml/24 IN",
    "Finished Goods",
    "Glass Cleaner",
    "Case",
    "410097",
    "110",
  ],
  [
    "ITM0018",
    "MM KC Trgr R99 200ml/48IN",
    "Finished Goods",
    "Kitchen Cleaner",
    "Case",
    "391724",
    "99",
  ],
  [
    "ITM0019",
    "MM KC Refill R175 425ml/24IN",
    "Finished Goods",
    "Kitchen Cleaner",
    "Case",
    "406512",
    "175",
  ],
  [
    "ITM0020",
    "MM KC Trgr R249 450ml/24IN",
    "Finished Goods",
    "Kitchen Cleaner",
    "Case",
    "406513",
    "249",
  ],
  [
    "ITM0021",
    "MM KC 450ml+425ml Pouch R395/12 IN",
    "Finished Goods",
    "Kitchen Cleaner",
    "Case",
    "406514",
    "395",
  ],
  [
    "ITM0022",
    "MM TC R46OFF R199 1000ml/12IN",
    "Finished Goods",
    "Toilet Cleaner",
    "Case",
    "415107",
    "199",
  ],
  [
    "ITM0023",
    "MM TC R188 800ml+200ml/12IN",
    "Finished Goods",
    "Toilet Cleaner",
    "Case",
    "393430",
    "188",
  ],
  [
    "ITM0024",
    "MM TC New Btl R26OFF R89 500ml/24IN",
    "Finished Goods",
    "Toilet Cleaner",
    "Case",
    "415106",
    "89",
  ],
  [
    "ITM0025",
    "MM TC New Btl R10OFF R105 500ml/24IN",
    "Finished Goods",
    "Toilet Cleaner",
    "Case",
    "415108",
    "105",
  ],
  [
    "ITM0026",
    "MM TC R245 1000+500ml Free/8IN",
    "Finished Goods",
    "Toilet Cleaner",
    "Case",
    "415928",
    "245",
  ],
  ["ITM0027", "Floor Cleaner Floral Bulk", "Semi-Finished Goods", "", "kg", "", ""],
  ["ITM0028", "Caustic Soda", "Raw Material", "", "kg", "", ""],
  ["ITM0029", "Floral Fragrance", "Raw Material", "", "kg", "", ""],
  ["ITM0030", "Treated Water", "Raw Material", "", "L", "", ""],
  ["ITM0031", "MM FC 500 ml Container", "Packing Material", "", "No", "", ""],
  ["ITM0032", "MM FC Common Waded Cap", "Packing Material", "", "No", "", ""],
  ["ITM0033", "MM FC 500 ml Shrink Sleeves Floral", "Packing Material", "", "No", "", ""],
  ["ITM0034", "MM FC 500 ml Shipper", "Packing Material", "", "No", "", ""],
  ["ITM0035", "“Brillon” Printed BOPP Tape", "Packing Material", "", "Meter", "", ""],
  ["ITM0036", "Bar Code Sticker", "Packing Material", "", "No", "", ""],
  ["ITM0037", "Machine Drive Belt", "Spare Parts", "", "No", "", ""],
];

const CHARACTERISTICS = [
  "APPEARANCE COLOUR",
  "ODOR",
  "SPECIFIC GRAVITY @25°C",
  "REFRACTIVE INDEX @20°C",
  "pH VALUE",
  "PURITY",
];

/** Counting units are whole numbers; weights, volumes and lengths allow 3 decimals. */
function defaultDecimals(symbol: string): number {
  return ["no", "nos", "number", "case", "pcs", "pc", "box", "each", "ea", "set", "roll"].includes(
    symbol.trim().toLowerCase(),
  )
    ? 0
    : 3;
}

/** Prototype rule: QC characteristics are not used for semi-finished goods and spares. */
function defaultQc(name: string): "Yes" | "No" {
  return ["semi-finished goods", "spare parts", "spares"].includes(name.trim().toLowerCase())
    ? "No"
    : "Yes";
}

const code = (prefix: string, n: number) => `${prefix}${String(n).padStart(4, "0")}`;

export async function seedMastersOnce(col: Collections): Promise<void> {
  const org = await col.organization.findOne({});
  if (!org || org.mastersSeeded) return;
  const now = new Date();
  // The sample masters belong to Head Office; every master is kept per branch.
  const stamp = { active: true, branch: "HO", createdAt: now, updatedAt: now };
  const put = async (slug: string, docs: Record<string, unknown>[]) => {
    const target = col.master(slug);
    // Master records are scoped per branch: uniqueness is (id, branch) not globally on id.
    await target.dropIndex("id_1").catch(() => { /* index may not exist yet */ });
    await target.createIndex({ id: 1, branch: 1 }, { unique: true });
    if ((await target.estimatedDocumentCount()) === 0 && docs.length)
      await target.insertMany(docs.map((d) => ({ ...stamp, ...d }) as unknown as MasterDoc));
  };

  await put(
    "uoms",
    [
      ["Kilogram", "kg"],
      ["Litre", "L"],
      ["Number", "No"],
      ["Case", "Case"],
      ["Metre", "Meter"],
    ].map(([name, symbol], i) => ({
      id: code("UOM", i + 1),
      name,
      symbol,
      decimals: defaultDecimals(symbol!),
    })),
  );
  await put(
    "item-categories",
    [
      "Raw Material",
      "Packing Material",
      "Bulk Chemical",
      "Semi-Finished Goods",
      "Finished Goods",
      "Spare Parts",
    ].map((name, i) => ({ id: code("IC", i + 1), name, qcCharacteristics: defaultQc(name) })),
  );
  await put(
    "product-categories",
    ["Floor Cleaner", "Glass Cleaner", "Kitchen Cleaner", "Toilet Cleaner"].map((name, i) => ({
      id: code("PC", i + 1),
      name,
      itemCategory: "Finished Goods",
    })),
  );
  await put(
    "characteristics",
    CHARACTERISTICS.map((name, i) => ({ id: code("CH", i + 1), name })),
  );

  const fragranceSpecs = [
    ["CH0001", "APPEARANCE COLOUR", "Colorless to Pale yellow"],
    ["CH0002", "ODOR", "Agrestic, citrus-like herbaceous"],
    ["CH0003", "SPECIFIC GRAVITY @25°C", "0.9800 – 0.9900"],
    ["CH0004", "REFRACTIVE INDEX @20°C", "1.4531 – 1.4631"],
  ].map(([characteristicId, characteristic, standard]) => ({
    characteristicId,
    characteristic,
    standard,
  }));
  await put(
    "items",
    ITEMS.map(([id, name, type, family, uom, fer, mrp]) => ({
      id,
      name,
      type,
      family,
      uom,
      fer,
      mrp,
    })),
  );
  await put("item-characteristics", [
    { id: "ICM0001", item: "ITM0029", specifications: fragranceSpecs },
  ]);

  await put("suppliers", [
    {
      id: "SUP0001",
      name: "Demo Chemical Supplier",
      gst: "",
      primaryName: "Demo Contact",
      primaryPhone: "",
      primaryEmail: "",
      secondaryName: "",
      secondaryPhone: "",
      secondaryEmail: "",
      paymentType: "Credit / Delayed Payment",
      creditDays: "45",
      advancePercent: "",
      corpCountry: "India",
      factoryCountry: "India",
    },
  ]);
  await put("supplier-maps", [
    {
      id: "SIM0001",
      supplier: "SUP0001",
      lines: [
        { item: "ITM0028", lead: "7", moq: "1", price: "", effectiveFrom: "", priceHistory: [] },
        { item: "ITM0029", lead: "15", moq: "1", price: "", effectiveFrom: "", priceHistory: [] },
      ],
    },
  ]);
  await put("customers", [
    {
      id: "CUS0001",
      name: "Sample Customer A",
      contact: "Ramesh Kumar",
      phone: "",
      email: "",
      gst: "",
      address1: "",
      address2: "",
      city: "",
      district: "",
      state: "",
      pincode: "",
      country: "India",
      warehouses: [],
      contractStart: "",
      contractEnd: "",
    },
  ]);
  await put("boms", [
    {
      id: "BOM0001",
      type: "Finished Goods",
      parent: "ITM0014",
      qty: "1",
      lines: [
        ["ITM0027", "12"],
        ["ITM0031", "24"],
        ["ITM0032", "24"],
        ["ITM0033", "24"],
        ["ITM0034", "1"],
        ["ITM0035", "1.24"],
        ["ITM0036", "1"],
      ].map(([item, qty]) => ({ item, qty })),
    },
    {
      id: "BOM0002",
      type: "Semi-Finished Goods",
      parent: "ITM0027",
      qty: "500",
      lines: [
        ["ITM0028", "25"],
        ["ITM0029", "5"],
        ["ITM0030", "470"],
      ].map(([item, qty]) => ({ item, qty })),
    },
  ]);
  const headOffice = await col.branches.findOne({ isHeadOffice: true });
  await put("machines", [
    {
      id: "EQ0001",
      name: "Mixer 1",
      category: "Mixer",
      equipmentType: "Production Equipment",
      description: "",
      branch: headOffice?.code ?? "",
      maintenanceSchedules: [],
      components: [],
      sectionDependencies: [],
    },
  ]);

  await col.organization.updateOne(
    {},
    {
      $set: {
        mastersSeeded: true,
        yearType: org.yearType ?? "Financial Year",
        startMonth: org.startMonth ?? "4",
        startDay: org.startDay ?? "1",
        yearLabel: org.yearLabel ?? "Starting Year",
      },
    },
  );
}

/**
 * Characteristics used to be stored on the Item record. They now live in the
 * Item Characteristics Mapping master: move any left on items (one mapping per
 * item) and remove them from the item. Safe to run on every start.
 */
export async function moveItemSpecsToMappings(col: Collections): Promise<void> {
  const items = await col
    .master("items")
    .find({ "specifications.0": { $exists: true } })
    .toArray();
  if (!items.length) return;
  const mappings = col.master("item-characteristics");
  await mappings.dropIndex("id_1").catch(() => { /* index may not exist yet */ });
  await mappings.createIndex({ id: 1, branch: 1 }, { unique: true });
  for (const item of items) {
    if (!(await mappings.findOne({ item: item.id }))) {
      const ids = (await mappings.find({}, { projection: { id: 1 } }).toArray()).map(
        (m) => Number(String(m.id).replace(/\D/g, "")) || 0,
      );
      const now = new Date();
      await mappings.insertOne({
        id: code("ICM", Math.max(0, ...ids) + 1),
        item: item.id,
        specifications: item.specifications,
        active: true,
        createdAt: now,
        updatedAt: now,
      } as MasterDoc);
    }
    await col.master("items").updateOne({ id: item.id }, { $unset: { specifications: "" } });
  }
}

/**
 * Masters are kept per branch: a branch sees only its own records. Records saved before that have
 * no branch and go to Head Office. Safe to run on every start.
 */
export async function assignMastersToBranches(col: Collections): Promise<void> {
  const head =
    (await col.branches.findOne({ isHeadOffice: true })) ??
    (await col.branches.find().sort({ createdAt: 1 }).limit(1).next());
  if (!head) return;
  for (const slug of MASTER_SLUGS) {
    if (slug === "companies" || slug === "branches") continue;
    await col
      .master(slug)
      .updateMany(
        { $or: [{ branch: { $exists: false } }, { branch: null }, { branch: "" }] },
        { $set: { branch: head.code } },
      );
  }
  // Activity written before the branch was kept belongs with the Head Office records.
  await col.auditLogs.updateMany(
    {
      $or: [
        { branchCode: { $exists: false } },
        { branchCode: { $type: "null" } },
        { branchCode: "" },
      ],
    },
    { $set: { branchCode: head.code } },
  );
}

/** Product families created before they had an Item Category belong to Finished Goods. Safe to run on every start. */
export async function mapProductCategoriesToItemCategory(col: Collections): Promise<void> {
  await col
    .master("product-categories")
    .updateMany(
      { $or: [{ itemCategory: { $exists: false } }, { itemCategory: "" }] },
      { $set: { itemCategory: "Finished Goods" } },
    );
}

/** Fill the UOM "Decimal Places" and Item Category "QC Characteristics Applicable" settings on older records. */
export async function backfillMasterSettings(col: Collections): Promise<void> {
  for (const u of await col
    .master("uoms")
    .find({ decimals: { $exists: false } })
    .toArray()) {
    await col
      .master("uoms")
      .updateOne({ id: u.id }, { $set: { decimals: defaultDecimals(String(u.symbol ?? "")) } });
  }
  for (const c of await col
    .master("item-categories")
    .find({ qcCharacteristics: { $exists: false } })
    .toArray()) {
    await col
      .master("item-categories")
      .updateOne({ id: c.id }, { $set: { qcCharacteristics: defaultQc(String(c.name ?? "")) } });
  }
}

const EQUIPMENT_CATEGORIES = [
  "Mixer",
  "Filling Machine",
  "Packing Machine",
  "Utility Equipment",
  "Other",
];

/**
 * Fills the Equipment Category Master once: the starting list plus any category a machine already uses
 * (so existing machines keep a valid category). The flag stops it re-adding categories you delete later.
 */
export async function seedEquipmentCategories(col: Collections): Promise<void> {
  const org = await col.organization.findOne({});
  if (!org || org.equipmentCategoriesSeeded) return;
  const target = col.master("equipment-categories");
  await target.dropIndex("id_1").catch(() => { /* index may not exist yet */ });
  await target.createIndex({ id: 1, branch: 1 }, { unique: true });
  const used = (await col.master("machines").distinct("category")).map(String).filter(Boolean);
  const existing = new Set(
    (await target.find().toArray()).map((c) => String(c.name).toLowerCase()),
  );
  let n = Math.max(
    0,
    ...(await target.find().toArray()).map((c) => Number(String(c.id).replace(/\D/g, "")) || 0),
  );
  const now = new Date();
  for (const name of [...new Set([...EQUIPMENT_CATEGORIES, ...used])]) {
    if (existing.has(name.toLowerCase())) continue;
    n += 1;
    await target.insertOne({
      id: `EQC${String(n).padStart(4, "0")}`,
      name,
      active: true,
      createdAt: now,
      updatedAt: now,
    } as MasterDoc);
  }
  await col.organization.updateOne({}, { $set: { equipmentCategoriesSeeded: true } });
}

/**
 * Customers used to have free-text (and later structured) Billing / Shipping addresses. The billing address becomes
 * the customer's single Address, and the shipping fields are removed. Safe to run on every start.
 */
export async function migrateCustomerAddresses(col: Collections): Promise<void> {
  const customers = col.master("customers");
  const billingKeys: Record<string, string> = {
    billingAddress1: "address1",
    billingAddress2: "address2",
    billingCity: "city",
    billingDistrict: "district",
    billingState: "state",
    billingPincode: "pincode",
  };
  const old = {
    $or: [
      { billing: { $exists: true } },
      { shipping: { $exists: true } },
      { billingAddress1: { $exists: true } },
      { shippingAddress1: { $exists: true } },
      { country: { $exists: false } },
    ],
  };
  for (const c of await customers.find(old).toArray()) {
    const set: Record<string, unknown> = {
      country: "India",
      warehouses: Array.isArray(c.warehouses) ? c.warehouses : [],
    };
    const unset: Record<string, ""> = {};
    for (const [oldKey, newKey] of Object.entries(billingKeys)) {
      if (c[oldKey] !== undefined) {
        if (!c[newKey]) set[newKey] = c[oldKey];
        unset[oldKey] = "";
      }
    }
    if (c.billing !== undefined) {
      if (!c.address1 && !set.address1) set.address1 = String(c.billing ?? "").trim();
      unset.billing = "";
    }
    for (const key of Object.keys(c))
      if (key === "shipping" || key.startsWith("shipping") || key === "billingCountry")
        unset[key] = "";
    await customers.updateOne(
      { id: c.id },
      { $set: set, ...(Object.keys(unset).length ? { $unset: unset } : {}) },
    );
  }
}
