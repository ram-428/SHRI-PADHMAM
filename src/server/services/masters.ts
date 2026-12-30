import { cache } from "react";

import { BRANCH_MESSAGES } from "@/constants/messages";
import { PERMISSIONS, masterPermission } from "@/constants/permissions";
import {
  MASTER_DEFS,
  PHONE_PATTERN,
  MOBILE10_PATTERN,
  ERP_DOCUMENTS,
  MASTER_SLUGS,
  decimalPlaces,
  uomDecimals,
  isBomParent,
  isFinishedGoods,
  numberingYear,
  INDIAN_STATES,
  type BomLine,
  type ComponentRow,
  type DependencyRow,
  type MasterContext,
  type MasterLookups,
  type MasterRecord,
  type MasterSlug,
  type ScheduleRow,
  type SpecRow,
  type SupplierLine,
  type WarehouseRow,
} from "@/features/masters/definitions";
import { assertPermission } from "@/lib/authorization";
import { NotFoundError, ValidationError } from "@/lib/errors";
import type { ActorContext } from "@/types/session";

import { audit } from "../audit";
import { getSelectedBranch } from "../branch-context";
import { newPublicId } from "../crypto";
import { db } from "../db";
import type { BranchDoc, MasterDoc, OrganizationDoc } from "../models";

/** A business-rule failure shown to the user as-is. */
const fail = (message: string): never => {
  throw new ValidationError(message, { fieldErrors: [{ field: "root", message }] });
};
const text = (v: unknown) => String(v ?? "").trim();
const lower = (v: unknown) => text(v).toLocaleLowerCase();
const PINCODE = /^[1-9][0-9]{5}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const GSTIN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

// ---------------------------------------------------------------- mapping

function strip(doc: MasterDoc | null): MasterRecord | null {
  if (!doc) return null;
  const { _id, createdAt, updatedAt, isDeleted, ...rest } = doc as MasterDoc & { _id?: unknown };
  void _id;
  void createdAt;
  void updatedAt;
  void isDeleted;
  return rest as MasterRecord;
}

function companyRecord(o: OrganizationDoc): MasterRecord {
  return {
    id: o.code,
    name: o.name,
    address1: o.addressLine ?? "",
    address2: o.addressLine2 ?? "",
    city: o.city ?? "",
    district: o.district ?? "",
    state: o.state ?? "",
    pincode: o.postalCode ?? "",
    country: "India",
    yearType: o.yearType ?? "Financial Year",
    startMonth: o.startMonth ?? "4",
    startDay: o.startDay ?? "1",
    yearLabel: o.yearLabel ?? "Starting Year",
    active: o.status === "ACTIVE",
  };
}

function branchRecord(b: BranchDoc, companyName: string): MasterRecord {
  return {
    id: b.code,
    name: b.name,
    company: companyName,
    address1: b.address ?? "",
    address2: b.address2 ?? "",
    city: b.city ?? "",
    district: b.district ?? "",
    state: b.state ?? "",
    pincode: b.pincode ?? "",
    country: "India",
    gst: b.gst ?? "",
    phone: b.phone ?? "",
    email: b.email ?? "",
    bankName: b.bankName ?? "",
    bankBranch: b.bankBranch ?? "",
    holder: b.holder ?? "",
    account: b.account ?? "",
    ifsc: b.ifsc ?? "",
    accountType: b.accountType ?? "Current",
    isHeadOffice: b.isHeadOffice,
    active: b.status === "ACTIVE",
  };
}

/** The company record, read once per request (the layout and the page both need it). */
const org = cache(async (): Promise<OrganizationDoc> => {
  const o = await (await db()).organization.findOne({});
  if (!o) throw new NotFoundError();
  return o;
});

/**
 * Every master except Company and Branch belongs to one branch, and a branch sees only its own
 * records. `branch` is the branch code kept on each record.
 */
async function all(slug: MasterSlug, branch: string): Promise<MasterRecord[]> {
  const docs = await (await db())
    .master(slug)
    .find({ branch, isDeleted: { $ne: true } })
    .sort({ id: 1 })
    .toArray();
  return docs.map((d) => strip(d)!);
}

/** Same as `all`, but read once per page render — for the lookups the layout and the page both load. Never use it inside a save. */
const allOnce = cache(all);

// ---------------------------------------------------------------- reads

/**
 * Records of a master, most recently updated first (ties by created time, then code). Only the
 * records of the given branch are returned. Company Profile is the one company for every branch.
 */
export async function listMaster(slug: MasterSlug, branchCode: string): Promise<MasterRecord[]> {
  if (slug === "companies") return [companyRecord(await org())];
  if (slug === "branches") {
    const [o, branches] = await Promise.all([
      org(),
      (await db())
        .branches.find({ code: branchCode })
        .sort({ updatedAt: -1, createdAt: -1, code: -1 })
        .toArray(),
    ]);
    return branches.map((b) => branchRecord(b, o.name));
  }
  const records = (
    await (await db())
      .master(slug)
      .find({ branch: branchCode, isDeleted: { $ne: true } })
      .sort({ updatedAt: -1, createdAt: -1, id: -1 })
      .toArray()
  ).map((d) => strip(d)!);
  if (slug === "item-characteristics") {
    const items = new Map((await all("items", branchCode)).map((i) => [i.id, i]));
    return records.map((r) => {
      const item = items.get(text(r.item));
      return { ...r, itemCode: text(r.item), itemName: text(item?.name), type: text(item?.type) };
    });
  }
  return records;
}

export async function getLookups(branchCode: string): Promise<MasterLookups> {
  const [
    o,
    branches,
    uoms,
    itemCategories,
    productCategories,
    equipmentCategories,
    characteristics,
    items,
    suppliers,
  ] = await Promise.all([
    org(),
    db().then((c) => c.branches.find({ code: branchCode }).sort({ createdAt: 1 }).toArray()),
    allOnce("uoms", branchCode),
    allOnce("item-categories", branchCode),
    allOnce("product-categories", branchCode),
    allOnce("equipment-categories", branchCode),
    allOnce("characteristics", branchCode),
    allOnce("items", branchCode),
    allOnce("suppliers", branchCode),
  ]);
  const pick = (r: MasterRecord) => ({ id: r.id, name: text(r.name), active: r.active !== false });
  return {
    company: { id: o.code, name: o.name },
    branches: branches.map((b) => ({ id: b.code, name: b.name, active: b.status === "ACTIVE" })),
    uoms: uoms.map((r) => ({
      ...pick(r),
      symbol: text(r.symbol),
      decimals: Number(r.decimals ?? 3),
    })),
    itemCategories: itemCategories.map((r) => ({
      ...pick(r),
      qcCharacteristics: r.qcCharacteristics !== "No",
    })),
    productCategories: productCategories.map((r) => ({
      ...pick(r),
      itemCategory: text(r.itemCategory),
    })),
    equipmentCategories: equipmentCategories.map(pick),
    characteristics: characteristics.map(pick),
    items: items.map((r) => ({ ...pick(r), type: text(r.type), uom: text(r.uom) })),
    suppliers: suppliers.map(pick),
  };
}

/** Branch-bound context: the branch selected in the header and the company's numbering year. */
export async function getMasterContext(actor: ActorContext): Promise<MasterContext> {
  const o = await org();
  const branch = await getSelectedBranch(actor);
  return {
    branchCode: branch.code,
    branchName: branch.name,
    companyName: o.name,
    numberingYear: numberingYear(companyRecord(o)),
  };
}

// ---------------------------------------------------------------- shared checks

function nextCode(prefix: string, ids: string[]): string {
  const n = Math.max(0, ...ids.map((id) => Number(id.replace(/\D/g, "")) || 0)) + 1;
  return prefix === "SP" ? `SP${n}` : `${prefix}${String(n).padStart(4, "0")}`;
}

/** Required fields, emails, numbers and PIN codes, as declared in the master definition. */
function checkFields(
  slug: MasterSlug,
  input: Record<string, unknown>,
  optional: readonly string[] = [],
) {
  for (const field of MASTER_DEFS[slug].fields) {
    const value = text(input[field.key]);
    if (field.type === "singlecompany" || field.type === "india") continue;
    if (field.required && !optional.includes(field.key) && !value)
      fail(`${field.label} is required.`);
    if (!value) continue;
    if (field.type === "email" && !EMAIL.test(value))
      fail(`${field.label} is not a valid email address.`);
    if (field.type === "number" && (!Number.isFinite(Number(value)) || Number(value) < 0))
      fail(`${field.label} must be a number of zero or more.`);
    if (field.type === "pincode" && !PINCODE.test(value))
      fail(`${field.label}: enter a valid 6-digit Indian PIN Code.`);
    if (field.type === "mobile10" && !MOBILE10_PATTERN.test(value))
      fail(`${field.label} must be exactly 10 digits.`);
    if (field.type === "phone" && !PHONE_PATTERN.test(value.replace(/[\s-]/g, "")))
      fail(`${field.label} must be exactly 10 digits.`);
    if (field.type.startsWith("choice:") && !field.type.slice(7).split("|").includes(value))
      fail(`${field.label}: choose one of the listed values.`);
  }
}

/** Plain field values from the input (only fields declared for this master). */
function values(slug: MasterSlug, input: Record<string, unknown>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const field of MASTER_DEFS[slug].fields)
    out[field.key] =
      field.type === "india"
        ? "India"
        : input[field.key] === undefined && field.default !== undefined
          ? field.default
          : text(input[field.key]);
  return out;
}

async function uniqueName(
  slug: MasterSlug,
  name: string,
  id: string | null,
  message: string,
  branch: string,
) {
  const clash = (await all(slug, branch)).find(
    (r) => r.id !== id && lower(r.name) === name.toLocaleLowerCase(),
  );
  if (clash) fail(message);
}

// ---------------------------------------------------------------- saves

export interface SaveMasterInput {
  slug: MasterSlug;
  /** Master code of the record being edited; null to create. */
  id: string | null;
  active: boolean;
  values: Record<string, unknown>;
  lines?: unknown[];
  specifications?: unknown[];
  warehouses?: unknown[];
  maintenanceSchedules?: unknown[];
  components?: unknown[];
  sectionDependencies?: unknown[];
}

export async function saveMaster(
  actor: ActorContext,
  input: SaveMasterInput,
): Promise<{ id: string }> {
  const { slug } = input;
  if (slug === "companies") return saveCompany(actor, input);
  if (slug === "branches") return saveBranch(actor, input);
  if (slug === "number-settings") fail("Use Configure Sequence to change document numbering.");
  assertPermission(actor, masterPermission(slug, input.id ? "edit" : "create"));

  const col = (await db()).master(slug);
  // A record belongs to the branch it was created in, and only that branch can open or change it.
  const branch = (await getSelectedBranch(actor)).code;
  // Independent reads, so they go out together (each one costs a network round trip).
  const [existing, idDocs] = await Promise.all([
    input.id ? col.findOne({ id: input.id, branch, isDeleted: { $ne: true } }) : Promise.resolve(null),
    // Scan ALL docs in the branch (including soft-deleted) for code generation so we never
    // produce a code that already exists in the {id, branch} unique index.
    input.id ? Promise.resolve([]) : col.find({ branch }, { projection: { id: 1 } }).toArray(),
  ]);
  if (input.id && !existing) throw new NotFoundError();
  const id = existing?.id ?? nextCode(MASTER_DEFS[slug].prefix, idDocs.map((d) => d.id));
  const vals: Record<string, unknown> = values(slug, input.values);
  const extra = await validateBySlug(actor, slug, id, vals, input, existing);
  const now = new Date();
  const doc = { ...vals, ...extra, id, active: input.active };

  if (existing) {
    await col.updateOne({ id, branch }, { $set: { ...doc, updatedAt: now } });
  } else {
    // Use updateOne+upsert instead of insertOne so that if a soft-deleted document with this
    // {id, branch} already exists in MongoDB it gets restored rather than causing E11000.
    await col.updateOne(
      { id, branch },
      { $set: { ...doc, isDeleted: false, updatedAt: now }, $setOnInsert: { createdAt: now } as never },
      { upsert: true },
    );
  }
  await audit(
    actor,
    existing ? "UPDATE" : "CREATE",
    MASTER_DEFS[slug].title,
    id,
    `${existing ? "Updated" : "Created"} ${MASTER_DEFS[slug].title} ${id}${vals.name ? ` · ${String(vals.name)}` : ""}`,
  );
  return { id };
}

async function validateBySlug(
  actor: ActorContext,
  slug: MasterSlug,
  id: string,
  vals: Record<string, unknown>,
  input: SaveMasterInput,
  existing: MasterDoc | null,
): Promise<Record<string, unknown>> {
  const col = await db();
  // Checks and lookups use the records of the branch being worked in.
  const branch = (await getSelectedBranch(actor)).code;
  switch (slug) {
    case "uoms": {
      checkFields(slug, vals);
      const clash = (await all("uoms", branch)).find(
        (r) =>
          r.id !== id &&
          (lower(r.name) === lower(vals.name) || lower(r.symbol) === lower(vals.symbol)),
      );
      if (clash) fail("Duplicate UOM Name / Symbol.");
      return { decimals: Number(vals.decimals) };
    }
    case "item-categories":
    case "product-categories": {
      checkFields(slug, vals);
      await uniqueName(slug, text(vals.name), id, "This category already exists.", branch);
      if (slug === "item-categories" && existing && vals.qcCharacteristics === "No") {
        const itemsOfCategory = (await all("items", branch))
          .filter((i) => i.type === existing.name)
          .map((i) => i.id);
        if (
          (await col
            .master("item-characteristics")
            .countDocuments({ item: { $in: itemsOfCategory } })) > 0
        ) {
          fail(
            "Items of this category have an Item Characteristics Mapping. Remove those mappings before setting QC Characteristics Applicable to No.",
          );
        }
      }
      if (slug === "product-categories") {
        if (!(await all("item-categories", branch)).some((c) => c.name === vals.itemCategory))
          fail("Choose an Item Category from the Item Category Master.");
        // Items already in this family must stay in the mapped item category.
        if (
          existing &&
          existing.itemCategory !== vals.itemCategory &&
          (await col
            .master("items")
            .countDocuments({
              branch,
              family: existing.name,
              type: { $ne: vals.itemCategory },
            })) > 0
        ) {
          fail(
            `Items of category ${text(existing.itemCategory)} use this product category. Change those items first.`,
          );
        }
      }
      // Items (and product families) store the category name, so a rename is applied to them too.
      if (existing && existing.name !== vals.name) {
        await col
          .master("items")
          .updateMany(
            { branch, [slug === "item-categories" ? "type" : "family"]: existing.name },
            { $set: { [slug === "item-categories" ? "type" : "family"]: vals.name } },
          );
        if (slug === "item-categories")
          await col
            .master("product-categories")
            .updateMany(
              { branch, itemCategory: existing.name },
              { $set: { itemCategory: vals.name } },
            );
      }
      return {};
    }
    case "equipment-categories": {
      checkFields(slug, vals);
      await uniqueName(slug, text(vals.name), id, "This equipment category already exists.", branch);
      // Machines store the category name, so a rename is applied to them too.
      if (existing && existing.name !== vals.name)
        await col
          .master("machines")
          .updateMany({ branch, category: existing.name }, { $set: { category: vals.name } });
      if (
        existing &&
        existing.active !== false &&
        !input.active &&
        (await col.master("machines").countDocuments({ branch, category: existing.name })) > 0
      ) {
        fail("Machines use this equipment category. Change those machines first.");
      }
      return {};
    }
    case "characteristics": {
      checkFields(slug, vals);
      await uniqueName(slug, text(vals.name), id, "This Characteristic already exists.", branch);
      if (
        existing &&
        existing.active !== false &&
        !input.active &&
        (await col
          .master("item-characteristics")
          .countDocuments({ "specifications.characteristicId": id })) > 0
      ) {
        fail(
          "This Characteristic is mapped to an item. Remove its mapping before deactivating it.",
        );
      }
      if (existing && existing.name !== vals.name) {
        await col
          .master("item-characteristics")
          .updateMany(
            { "specifications.characteristicId": id },
            { $set: { "specifications.$[s].characteristic": vals.name } },
            { arrayFilters: [{ "s.characteristicId": id }] },
          );
      }
      return {};
    }
    case "items":
      return validateItem(id, vals, branch);
    case "item-characteristics":
      return validateItemCharacteristics(id, vals, input, branch);
    case "suppliers":
      return validateSupplier(vals);
    case "customers": {
      checkFields(slug, vals);
      if (text(vals.contractEnd) < text(vals.contractStart))
        fail("Contract Valid Until must be on or after Contract Valid From.");
      // Warehouses: the customer's delivery locations (child table). Only the name is mandatory.
      const warehouses = ((input.warehouses ?? []) as WarehouseRow[]).map((w) => ({
        name: text(w.name),
        address1: text(w.address1),
        address2: text(w.address2),
        city: text(w.city),
        district: text(w.district),
        state: text(w.state),
        pincode: text(w.pincode),
        gst: text(w.gst),
      }));
      warehouses.forEach((w, i) => {
        const who = `Warehouse ${i + 1}${w.name ? ` (${w.name})` : ""}`;
        if (!w.name) fail(`${who}: Warehouse Name is required.`);
        if (w.state && !(INDIAN_STATES as readonly string[]).includes(w.state))
          fail(`${who}: choose a State / Union Territory from the list.`);
        if (w.pincode && !PINCODE.test(w.pincode))
          fail(`${who}: enter a valid 6-digit Indian PIN Code.`);
      });
      if (new Set(warehouses.map((w) => w.name.toLowerCase())).size !== warehouses.length)
        fail("A warehouse name can be used only once per customer.");
      return { warehouses };
    }
    case "contractors": {
      checkFields(slug, vals);
      // GST is optional; when given it must be a valid 15-character GSTIN.
      const gst = text(vals.gst).toUpperCase();
      if (gst && !GSTIN.test(gst)) fail("GST Number must be a valid 15-character GSTIN.");
      vals.gst = gst;
      vals.name = text(vals.name);
      if ((await all(slug, branch)).some((r) => r.id !== id && lower(r.name) === lower(vals.name)))
        fail("A contractor with this name already exists.");
      return {};
    }
    case "transporters": {
      checkFields(slug, vals);
      const same = (await all(slug, branch)).some(
        (r) => r.id !== id && lower(r.name) === lower(vals.name) && lower(r.truckNo) === lower(vals.truckNo),
      );
      if (same) fail("This Transporter and Truck No. already exist.");
      return {};
    }
    case "supplier-maps":
      return validateSupplierMap(actor, branch, id, vals, input, existing);
    case "boms":
      return validateBom(id, vals, input, branch);
    case "machines": {
      checkFields(slug, vals);
      if (!(await all("equipment-categories", branch)).some((c) => c.name === vals.category))
        fail("Choose an Equipment Category from the Equipment Category Master.");
      const schedules = (input.maintenanceSchedules ?? []) as ScheduleRow[];
      const components = (input.components ?? []) as ComponentRow[];
      const deps = (input.sectionDependencies ?? []) as DependencyRow[];
      if (schedules.some((x) => !text(x.activity)))
        fail("Enter a maintenance activity for every schedule row.");
      const itemIds = new Set((await all("items", branch)).map((r) => r.id));
      if (components.some((x) => !itemIds.has(text(x.itemId)) || !(Number(x.qty) > 0)))
        fail("Select a valid component and quantity in every component row.");
      if (deps.some((x) => !text(x.reference)))
        fail("Enter a section/equipment reference in every dependency row.");
      const clean = <T extends object>(rows: T[], keys: (keyof T)[]) =>
        rows.map((r) => Object.fromEntries(keys.map((k) => [k, text(r[k])])));
      return {
        // Equipment belongs to the branch it was created in (the signed-in user's branch).
        branch: existing?.branch ?? branch,
        maintenanceSchedules: clean(schedules, ["activity", "frequency", "interval", "notes"]),
        components: clean(components, ["itemId", "qty", "notes"]),
        sectionDependencies: clean(deps, ["dependencyType", "reference", "notes"]),
      };
    }
    default:
      return {};
  }
}

async function validateItem(id: string, vals: Record<string, unknown>, branch: string) {
  checkFields("items", vals);
  const [categories, families, uoms, items] = await Promise.all([
    all("item-categories", branch),
    all("product-categories", branch),
    all("uoms", branch),
    all("items", branch),
  ]);
  if (!categories.some((c) => c.name === vals.type))
    fail("Choose an Item Category from the Item Category Master.");
  if (!uoms.some((u) => u.symbol === vals.uom))
    fail("Choose a UOM from the Unit of Measure Master.");
  // Product Category: only families mapped to this item category; required when the category has any.
  const mapped = families.filter((c) => c.itemCategory === vals.type && c.active !== false);
  if (!mapped.length) vals.family = "";
  else {
    if (!vals.family) fail(`Choose a Product Category for ${String(vals.type)}.`);
    if (!families.some((c) => c.name === vals.family && c.itemCategory === vals.type))
      fail(
        `Choose a Product Category mapped to ${String(vals.type)} in the Product Category Master.`,
      );
  }
  // MRP applies to finished goods only. SAP FER Code is kept for every category.
  if (!isFinishedGoods(vals.type)) vals.mrp = vals.unitsPerCase = "";
  if (vals.unitsPerCase && !(Number(vals.unitsPerCase) > 0)) fail("Units per Box must be above zero.");
  if (vals.fer && items.some((x) => x.id !== id && x.fer === vals.fer))
    fail("SAP FER Code already exists.");
  // An item with characteristics must stay in a category that carries specifications.
  if (
    categories.find((c) => c.name === vals.type)?.qcCharacteristics === "No" &&
    (await (await db()).master("item-characteristics").countDocuments({ item: id })) > 0
  ) {
    fail(
      "This item has an Item Characteristics Mapping. Remove that mapping before moving it to this category.",
    );
  }
  return {};
}

/** One mapping per item: reusable Characteristics with the item's own Standard for each. */
async function validateItemCharacteristics(
  id: string,
  vals: Record<string, unknown>,
  input: SaveMasterInput,
  branch: string,
) {
  checkFields("item-characteristics", vals);
  const [items, characteristics, mappings] = await Promise.all([
    all("items", branch),
    all("characteristics", branch),
    all("item-characteristics", branch),
  ]);
  const item = items.find((i) => i.id === vals.item);
  if (!item) fail("Choose an Item from the Item Master.");
  const category = (await all("item-categories", branch)).find((c) => c.name === item!.type);
  if (category?.qcCharacteristics === "No")
    fail(
      `QC characteristics are not applicable to ${text(item!.type)} items. Set "QC Characteristics Applicable" to Yes in the Item Category Master first.`,
    );
  if (mappings.some((m) => m.id !== id && m.item === vals.item))
    fail("This item already has a characteristics mapping. Open and edit that record.");
  const specs = ((input.specifications ?? []) as SpecRow[]).map((r) => ({
    characteristicId: text(r.characteristicId),
    standard: text(r.standard),
  }));
  if (!specs.length) fail("Map at least one Characteristic.");
  const byId = new Map(characteristics.map((c) => [c.id, c]));
  if (specs.some((r) => !byId.has(r.characteristicId) || !r.standard))
    fail("Select a Characteristic from Master and enter its Standard for each row.");
  if (new Set(specs.map((r) => r.characteristicId)).size !== specs.length)
    fail("The same Characteristic cannot be mapped twice to one item.");
  return {
    specifications: specs.map((r) => ({
      ...r,
      characteristic: text(byId.get(r.characteristicId)?.name),
    })),
  };
}

async function validateSupplier(vals: Record<string, unknown>) {
  const credit = vals.paymentType === "Credit / Delayed Payment";
  checkFields("suppliers", vals);
  if (credit) {
    if (
      vals.creditDays === "" ||
      !Number.isInteger(Number(vals.creditDays)) ||
      Number(vals.creditDays) < 0
    )
      fail("Enter a valid credit period in days.");
    vals.advancePercent = "";
  } else if (vals.paymentType === "Advance Payment") {
    if (!(Number(vals.advancePercent) > 0) || Number(vals.advancePercent) > 100)
      fail("Enter an advance percentage between 1 and 100.");
    vals.creditDays = "";
  } else fail("Choose the Payment Terms.");
  return {};
}

async function validateSupplierMap(
  actor: ActorContext,
  branch: string,
  id: string,
  vals: Record<string, unknown>,
  input: SaveMasterInput,
  existing: MasterDoc | null,
) {
  checkFields("supplier-maps", vals);
  const [suppliers, items, maps] = await Promise.all([
    all("suppliers", branch),
    all("items", branch),
    all("supplier-maps", branch),
  ]);
  if (!suppliers.some((s) => s.id === vals.supplier))
    fail("Choose a Supplier from the Supplier Master.");
  if (maps.some((m) => m.id !== id && m.supplier === vals.supplier))
    fail("Supplier already has an item mapping. Open and edit that record.");
  const lines = ((input.lines ?? []) as SupplierLine[]).map((l) => ({
    item: text(l.item),
    lead: text(l.lead),
    moq: text(l.moq),
    price: text(l.price),
    effectiveFrom: text(l.effectiveFrom),
  }));
  if (!lines.length) fail("Add at least one item in the child table.");
  const itemNames = new Map(items.map((i) => [i.id, text(i.name)]));
  const itemById = new Map(items.map((i) => [i.id, i]));
  if (lines.some((l) => !itemNames.has(l.item)))
    fail("Every row needs an item from the Item Master.");
  if (new Set(lines.map((l) => l.item)).size !== lines.length)
    fail("An item can appear only once per supplier.");
  if (lines.some((l) => l.lead === "" || !Number.isInteger(Number(l.lead)) || Number(l.lead) < 0))
    fail("Each item needs a valid lead time in whole days.");
  const uomList = (await all("uoms", branch)).map((u) => ({
    symbol: text(u.symbol),
    decimals: Number(u.decimals ?? 3),
  }));
  for (const l of lines) {
    const name = itemNames.get(l.item) ?? l.item;
    if (!(Number(l.moq) > 0)) fail(`Enter an MOQ greater than zero for ${name}.`);
    const uom = text(itemById.get(l.item)?.uom);
    const dp = uomDecimals(uomList, uom);
    if (decimalPlaces(l.moq) > dp)
      fail(
        `${name}: ${uom || "this UOM"} allows ${dp === 0 ? "whole numbers only" : `at most ${dp} decimal place${dp === 1 ? "" : "s"}`} for MOQ (entered ${l.moq}).`,
      );
  }
  const prior = new Map(((existing?.lines ?? []) as SupplierLine[]).map((l) => [l.item, l]));
  const saved = lines.map((l) => {
    if (l.price !== "") {
      if (!Number.isFinite(Number(l.price)) || Number(l.price) < 0 || !l.effectiveFrom)
        fail("Every supplier price must have a valid Effective From date.");
    } else if (l.effectiveFrom) fail("Enter the price for each Effective From date.");
    const before = prior.get(l.item);
    let priceHistory = structuredClone(before?.priceHistory ?? []);
    const changed =
      before && (text(before.price) !== l.price || text(before.effectiveFrom) !== l.effectiveFrom);
    if (before && changed && text(before.price) !== "") {
      // A new price keeps the previous one in history, and must start later.
      if (l.effectiveFrom && before.effectiveFrom && l.effectiveFrom <= before.effectiveFrom)
        fail(
          `New Effective From must be later than the previous date for ${itemNames.get(l.item)}.`,
        );
      priceHistory = [
        ...priceHistory,
        {
          price: text(before.price),
          effectiveFrom: text(before.effectiveFrom) || "Not specified",
          effectiveTo: l.effectiveFrom,
          updatedBy: `${actor.user.firstName} ${actor.user.lastName}`.trim(),
        },
      ];
    }
    return { ...l, priceHistory };
  });
  return { lines: saved };
}

async function validateBom(
  id: string,
  vals: Record<string, unknown>,
  input: SaveMasterInput,
  branch: string,
) {
  checkFields("boms", vals);
  if (!(Number(vals.qty) > 0)) fail("BOM Quantity must be greater than zero.");
  const [items, boms] = await Promise.all([all("items", branch), all("boms", branch)]);
  const parent = items.find((i) => i.id === vals.parent);
  if (!parent || !isBomParent(parent.type, vals.type))
    fail("Choose a Product / Semi-Finished Item of the selected Item Type.");
  if (
    input.active &&
    boms.some((b) => b.id !== id && b.parent === vals.parent && b.active !== false)
  )
    fail("An active BOM already exists for this product / semi-finished item.");
  const lines = ((input.lines ?? []) as BomLine[]).map((l) => ({
    item: text(l.item),
    qty: text(l.qty),
  }));
  if (!lines.length) fail("Add at least one item in the child table.");
  const itemIds = new Set(items.map((i) => i.id));
  if (lines.some((l) => !itemIds.has(l.item)))
    fail("Every component must be an item from the Item Master.");
  if (new Set(lines.map((l) => l.item)).size !== lines.length)
    fail("A component can appear only once in a BOM.");
  if (lines.some((l) => !(Number(l.qty) > 0)))
    fail("Every component quantity must be greater than zero.");
  if (lines.some((l) => l.item === vals.parent))
    fail("Circular BOM: the product cannot be its own component.");
  // Quantities may not have more decimals than the item's UOM allows (kg = 3, Number = 0 …).
  const uoms = await all("uoms", branch);
  const uomList = uoms.map((u) => ({ symbol: text(u.symbol), decimals: Number(u.decimals ?? 3) }));
  const checkDecimals = (qty: unknown, itemRec: MasterRecord | undefined, what: string) => {
    const dp = uomDecimals(uomList, text(itemRec?.uom));
    if (decimalPlaces(qty) > dp)
      fail(
        `${what}: ${text(itemRec?.uom) || "this UOM"} allows ${dp === 0 ? "whole numbers only" : `at most ${dp} decimal place${dp === 1 ? "" : "s"}`} (entered ${text(qty)}).`,
      );
  };
  checkDecimals(vals.qty, parent, "BOM Quantity");
  for (const l of lines)
    checkDecimals(
      l.qty,
      items.find((i) => i.id === l.item),
      `Quantity of ${text(items.find((i) => i.id === l.item)?.name)}`,
    );

  // Circular dependency across BOMs (A uses B, B uses A …).
  const graph = new Map<string, string[]>(
    boms
      .filter((b) => b.id !== id && b.active !== false)
      .map((b) => [String(b.parent), ((b.lines ?? []) as BomLine[]).map((l) => l.item)]),
  );
  graph.set(
    String(vals.parent),
    lines.map((l) => l.item),
  );
  const visit = (node: string, path: string[]): string[] | null => {
    if (path.includes(node)) return [...path, node];
    for (const next of graph.get(node) ?? []) {
      const cycle = visit(next, [...path, node]);
      if (cycle) return cycle;
    }
    return null;
  };
  const cycle = visit(String(vals.parent), []);
  if (cycle)
    fail(
      `Circular BOM dependency detected: ${cycle.map((x) => `${x} · ${text(items.find((i) => i.id === x)?.name)}`).join(" → ")}. Remove the circular reference before saving.`,
    );
  return { lines };
}

// ---------------------------------------------------------------- company / branch / numbering

async function saveCompany(actor: ActorContext, input: SaveMasterInput): Promise<{ id: string }> {
  assertPermission(actor, PERMISSIONS.COMPANY.EDIT);
  const vals = values("companies", input.values);
  if (vals.yearType === "Calendar Year") Object.assign(vals, { startMonth: "1", startDay: "1" });
  if (vals.yearType === "Financial Year") Object.assign(vals, { startMonth: "4", startDay: "1" });
  checkFields("companies", vals);
  if (!(Number(vals.startDay) >= 1 && Number(vals.startDay) <= 28))
    fail("Select a numbering-year start day between 1 and 28.");
  if (!(Number(vals.startMonth) >= 1 && Number(vals.startMonth) <= 12))
    fail("Select a numbering-year start month.");
  const o = await org();
  await (
    await db()
  ).organization.updateOne(
    {},
    {
      $set: {
        name: vals.name!,
        addressLine: vals.address1 || null,
        addressLine2: vals.address2 || null,
        city: vals.city || null,
        district: vals.district || null,
        state: vals.state || null,
        postalCode: vals.pincode || null,
        country: "India",
        yearType: vals.yearType,
        startMonth: vals.startMonth,
        startDay: vals.startDay,
        yearLabel: vals.yearLabel,
        updatedAt: new Date(),
      },
    },
  );
  await audit(actor, "UPDATE", "Company Profile", o.publicId, `Updated Company Profile ${vals.name}`);
  return { id: o.code };
}

async function saveBranch(actor: ActorContext, input: SaveMasterInput): Promise<{ id: string }> {
  assertPermission(actor, input.id ? PERMISSIONS.BRANCHES.EDIT : PERMISSIONS.BRANCHES.CREATE);
  const col = await db();
  const vals = values("branches", input.values);
  checkFields("branches", vals);
  const status = input.active ? "ACTIVE" : "INACTIVE";
  const selected = await getSelectedBranch(actor);
  const existing = input.id ? await col.branches.findOne({ code: input.id }) : null;
  if (input.id && !existing) throw new NotFoundError();
  // An existing branch can be opened only while that branch is selected in the header.
  if (existing && existing.code !== selected.code) throw new NotFoundError();
  if (
    await col.branches.findOne({
      name: new RegExp(`^${vals.name!.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i"),
      ...(existing ? { publicId: { $ne: existing.publicId } } : {}),
    })
  )
    fail(BRANCH_MESSAGES.NAME_TAKEN);
  if (existing && existing.status === "ACTIVE" && status === "INACTIVE") {
    if (existing.isHeadOffice) fail(BRANCH_MESSAGES.HEAD_OFFICE_DEACTIVATE);
    if (existing.publicId === actor.user.branch.publicId)
      fail(BRANCH_MESSAGES.OWN_BRANCH_DEACTIVATE);
    if ((await col.branches.countDocuments({ status: "ACTIVE" })) <= 1)
      fail(BRANCH_MESSAGES.LAST_BRANCH);
    if (
      (await col.users.countDocuments({ $or: [{ branchPublicId: existing.publicId }, { extraBranchPublicIds: existing.publicId }], status: "ACTIVE" })) > 0
    )
      fail(BRANCH_MESSAGES.USERS_ASSIGNED_DEACTIVATE);
  }
  const fields = {
    name: vals.name!,
    address: vals.address1 || null,
    address2: vals.address2 || null,
    city: vals.city || null,
    district: vals.district || null,
    state: vals.state || null,
    pincode: vals.pincode || null,
    country: "India",
    gst: vals.gst || null,
    phone: vals.phone || null,
    email: vals.email || null,
    bankName: vals.bankName || null,
    bankBranch: vals.bankBranch || null,
    holder: vals.holder || null,
    account: vals.account || null,
    ifsc: vals.ifsc ? vals.ifsc.toUpperCase() : null,
    accountType: vals.accountType || "Current",
    status,
    updatedAt: new Date(),
  } as const;
  if (existing) {
    await col.branches.updateOne({ publicId: existing.publicId }, { $set: fields });
    await audit(
      actor,
      existing.status !== status ? (input.active ? "ACTIVATE" : "DEACTIVATE") : "UPDATE",
      "Branch",
      existing.publicId,
      `Updated branch ${fields.name}`,
    );
    return { id: existing.code };
  }
  const code = nextCode(
    "SP",
    (await col.branches.find({}, { projection: { code: 1 } }).toArray()).map((b) => b.code),
  );
  const publicId = newPublicId("brn");
  await col.branches.insertOne({
    ...fields,
    publicId,
    code,
    type: "REGIONAL_OFFICE",
    isHeadOffice: false,
    createdAt: new Date(),
  });
  await audit(actor, "CREATE", "Branch", publicId, `Created branch ${fields.name} (${code})`);
  return { id: code };
}

export interface NumberingRow {
  document: string;
  title: string;
  startSerial: string;
}

/** Starting sequences for the selected branch, one row per predefined ERP document. */
export async function listNumbering(actor: ActorContext): Promise<NumberingRow[]> {
  const saved = await (
    await db()
  )
    .master("number-settings")
    .find({ branch: (await getSelectedBranch(actor)).code })
    .toArray();
  return ERP_DOCUMENTS.map(([document, title]) => ({
    document,
    title,
    startSerial: String(saved.find((s) => s.document === document)?.startSerial ?? "1"),
  }));
}

export async function saveNumbering(
  actor: ActorContext,
  document: string,
  startSerial: string,
): Promise<{ id: string }> {
  assertPermission(actor, PERMISSIONS.MASTER["number-settings"].EDIT);
  if (!ERP_DOCUMENTS.some(([d]) => d === document)) fail("Unrecognized transaction type.");
  if (!/^[0-9]{1,9}$/.test(startSerial) || Number(startSerial) < 1)
    fail("Starting Sequence must be a positive whole number.");
  const col = (await db()).master("number-settings");
  const branch = (await getSelectedBranch(actor)).code;
  const existing = await col.findOne({ branch, document });
  const now = new Date();
  if (existing)
    await col.updateOne(
      { id: existing.id },
      { $set: { startSerial: String(Number(startSerial)), active: true, updatedAt: now } },
    );
  else {
    const id = nextCode(
      "NUM",
      (await col.find({}, { projection: { id: 1 } }).toArray()).map((d) => d.id),
    );
    await col.insertOne({
      id,
      branch,
      document,
      startSerial: String(Number(startSerial)),
      active: true,
      createdAt: now,
      updatedAt: now,
    });
  }
  await audit(
    actor,
    "UPDATE",
    "Document Numbering",
    null,
    `Starting sequence for ${branch} ${document} set to ${Number(startSerial)}`,
  );
  return { id: document };
}

/**
 * Values for ERP transaction dropdowns, from the Masters: "ITM0029 Floral Fragrance",
 * "CUS0001 Sample Customer A", … Only active records are offered.
 */
export async function getErpMasterOptions(branchCode: string): Promise<
  Record<"materials" | "skus" | "customers" | "suppliers" | "machines" | "uoms", string[]>
> {
  const [items, customers, suppliers, machines, uoms] = await Promise.all([
    allOnce("items", branchCode),
    allOnce("customers", branchCode),
    allOnce("suppliers", branchCode),
    allOnce("machines", branchCode),
    allOnce("uoms", branchCode),
  ]);
  const label = (r: MasterRecord) => `${r.id} ${text(r.name)}`;
  const live = (rows: MasterRecord[]) => rows.filter((r) => r.active !== false);
  return {
    materials: live(items)
      .filter((i) => !isFinishedGoods(i.type))
      .map(label),
    skus: live(items)
      .filter((i) => isFinishedGoods(i.type))
      .map(label),
    customers: live(customers).map(label),
    suppliers: live(suppliers).map(label),
    machines: live(machines).map(label),
    uoms: live(uoms).map((u) => text(u.symbol)),
  };
}

// ---------------------------------------------------------------- delete

/** Why a master record cannot be deleted (it is still used elsewhere), or null. */
async function usedBy(
  slug: MasterSlug,
  record: MasterDoc,
  branch: string,
): Promise<string | null> {
  const col = await db();
  const id = record.id;
  const count = (s: MasterSlug, filter: object) =>
    col.master(s).countDocuments({ ...filter, branch, isDeleted: { $ne: true } });
  switch (slug) {
    case "uoms":
      return (await count("items", { uom: record.symbol })) ? "Items use this UOM." : null;
    case "item-categories":
      if (await count("items", { type: record.name })) return "Items belong to this category.";
      return (await count("product-categories", { itemCategory: record.name }))
        ? "Product categories are mapped to it."
        : null;
    case "product-categories":
      return (await count("items", { family: record.name }))
        ? "Items belong to this product category."
        : null;
    case "equipment-categories":
      return (await count("machines", { category: record.name }))
        ? "Machines use this equipment category."
        : null;
    case "characteristics":
      return (await count("item-characteristics", { "specifications.characteristicId": id }))
        ? "It is mapped to an item in Item Characteristics Mapping."
        : null;
    case "items":
      if (await count("boms", { $or: [{ parent: id }, { "lines.item": id }] }))
        return "It is used in a BOM.";
      if (await count("supplier-maps", { "lines.item": id }))
        return "It is mapped to a supplier in Supplier–Item Mapping.";
      if (await count("item-characteristics", { item: id }))
        return "It has an Item Characteristics Mapping.";
      if (await count("machines", { "components.itemId": id }))
        return "It is a component of a machine.";
      return null;
    case "suppliers":
      return (await count("supplier-maps", { supplier: id }))
        ? "It has a Supplier–Item Mapping."
        : null;
    case "customers":
      return (await col.customerIndents.countDocuments({ customer: id }))
        ? "Customer indents exist for it."
        : null;
    default:
      return null;
  }
}

/**
 * Permanently deletes a master record. Records still used by other masters are
 * refused (deactivate them instead). Company and Document Numbering cannot be deleted.
 */
export async function deleteMaster(
  actor: ActorContext,
  slug: MasterSlug,
  id: string,
): Promise<null> {
  if (slug === "companies" || slug === "number-settings") fail("This master cannot be deleted.");
  const col = await db();
  if (slug === "branches") {
    assertPermission(actor, PERMISSIONS.BRANCHES.DELETE);
    const branch = await col.branches.findOne({ code: id });
    if (!branch) throw new NotFoundError();
    if (branch.code !== (await getSelectedBranch(actor)).code) throw new NotFoundError();
    if (branch.isHeadOffice) fail(BRANCH_MESSAGES.HEAD_OFFICE_DELETE);
    if (branch.publicId === actor.user.branch.publicId) fail(BRANCH_MESSAGES.OWN_BRANCH_DELETE);
    if ((await col.branches.countDocuments()) <= 1) fail(BRANCH_MESSAGES.LAST_BRANCH);
    if ((await col.users.countDocuments({ $or: [{ branchPublicId: branch.publicId }, { extraBranchPublicIds: branch.publicId }] })) > 0)
      fail(BRANCH_MESSAGES.USERS_ASSIGNED_DELETE);
    if ((await col.master("machines").countDocuments({ branch: branch.code, isDeleted: { $ne: true } })) > 0)
      fail("Equipment belongs to this branch. Move or delete it first.");
    // Every master is kept per branch, so a branch that still has master records cannot be deleted.
    for (const master of MASTER_SLUGS) {
      if (master === "companies" || master === "branches" || master === "number-settings") continue;
      if ((await col.master(master).countDocuments({ branch: branch.code, isDeleted: { $ne: true } })) > 0)
        fail(`${MASTER_DEFS[master].title} records belong to this branch. Delete them first.`);
    }
    await col.branches.deleteOne({ publicId: branch.publicId });
    await col.master("number-settings").deleteMany({ branch: branch.code });
    await audit(
      actor,
      "DELETE",
      "Branch",
      branch.publicId,
      `Deleted branch ${branch.name} (${branch.code})`,
    );
    return null;
  }
  assertPermission(actor, masterPermission(slug, "delete"));
  // Only a record of the branch being worked in can be soft-deleted.
  const scope = (await getSelectedBranch(actor)).code;
  const record = await col.master(slug).findOne({ id, branch: scope, isDeleted: { $ne: true } });
  if (!record) throw new NotFoundError();
  const reason = await usedBy(slug, record, scope);
  if (reason)
    fail(`Cannot delete ${id}: ${reason} Remove that link first, or set the record to Inactive.`);
  // Soft-delete: mark isDeleted so the record is hidden everywhere but never removed from MongoDB.
  await col.master(slug).updateOne(
    { id, branch: scope },
    { $set: { isDeleted: true, updatedAt: new Date() } },
  );
  await audit(
    actor,
    "DELETE",
    MASTER_DEFS[slug].title,
    id,
    `Deleted ${MASTER_DEFS[slug].title} ${id}${record.name ? ` · ${String(record.name)}` : ""}`,
  );
  return null;
}
