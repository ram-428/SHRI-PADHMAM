import { MongoClient, type Collection, type Db, type Document } from "mongodb";

import type {
  AuditLogDoc,
  BranchDoc,
  CustomerIndentDoc,
  ContractorDcDoc,
  ContractorInwardDoc,
  CustomerPoDoc,
  PackingListDoc,
  PurchaseReturnDoc,
  SalesDcDoc,
  ErpTableDoc,
  FileDoc,
  MasterDoc,
  NotificationDoc,
  OrganizationDoc,
  PasswordResetDoc,
  GoodsReceiptDoc,
  GrnQcDoc,
  StockIssueDoc,
  PurchaseOrderDoc,
  RoleDoc,
  SessionDoc,
  UserDoc,
} from "./models";

/**
 * One MongoClient per server process. In development Next.js reloads modules on
 * every edit, so the client is cached on globalThis to avoid opening a new pool
 * each time.
 */
const globalForMongo = globalThis as unknown as {
  __mongoClient?: Promise<MongoClient>;
  __mongoReady?: Promise<void>;
  __mongoSchemaVersion?: number;
};

function mongoUri(): string {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    throw new Error(
      "MONGODB_URI is not set. Copy .env.example to .env.local and point it at your MongoDB server.",
    );
  }
  return uri;
}

export function dbName(): string {
  return process.env.MONGODB_DB || "shri_padhmam";
}

function client(): Promise<MongoClient> {
  // Give up after 10 s (instead of 30 s) so a blocked network shows up as a clear error, and
  // forget a failed attempt so the next request retries instead of failing forever.
  globalForMongo.__mongoClient ??= new MongoClient(mongoUri(), {
    maxPoolSize: 10,
    // Keep a few connections open: opening one to Atlas (TLS + auth) takes seconds, so a burst of
    // parallel queries would otherwise wait for new connections.
    minPoolSize: 4,
    serverSelectionTimeoutMS: 10_000,
  })
    .connect()
    .catch((error: unknown) => {
      globalForMongo.__mongoClient = undefined;
      console.error(
        "[db] Cannot connect to MongoDB. Check MONGODB_URI and that the database allows connections from this server (MongoDB Atlas › Network Access).",
        error instanceof Error ? error.message : error,
      );
      throw error;
    });
  return globalForMongo.__mongoClient;
}

export interface Collections {
  organization: Collection<OrganizationDoc>;
  branches: Collection<BranchDoc>;
  roles: Collection<RoleDoc>;
  users: Collection<UserDoc>;
  sessions: Collection<SessionDoc>;
  passwordResets: Collection<PasswordResetDoc>;
  auditLogs: Collection<AuditLogDoc>;
  notifications: Collection<NotificationDoc>;
  erpTables: Collection<ErpTableDoc>;
  files: Collection<FileDoc>;
  customerIndents: Collection<CustomerIndentDoc>;
  purchaseOrders: Collection<PurchaseOrderDoc>;
  goodsReceipts: Collection<GoodsReceiptDoc>;
  grnQc: Collection<GrnQcDoc>;
  stockIssues: Collection<StockIssueDoc>;
  customerPos: Collection<CustomerPoDoc>;
  packingLists: Collection<PackingListDoc>;
  salesDcs: Collection<SalesDcDoc>;
  purchaseReturns: Collection<PurchaseReturnDoc>;
  contractorDcs: Collection<ContractorDcDoc>;
  contractorInwards: Collection<ContractorInwardDoc>;
  /** Generic master collection, e.g. master("items") → "master_items". */
  master: (slug: string) => Collection<MasterDoc>;
}

function collections(db: Db): Collections {
  const c = <T extends Document>(name: string) => db.collection<T>(name);
  return {
    organization: c<OrganizationDoc>("organization"),
    branches: c<BranchDoc>("branches"),
    roles: c<RoleDoc>("roles"),
    users: c<UserDoc>("users"),
    sessions: c<SessionDoc>("sessions"),
    passwordResets: c<PasswordResetDoc>("password_resets"),
    auditLogs: c<AuditLogDoc>("audit_logs"),
    notifications: c<NotificationDoc>("notifications"),
    erpTables: c<ErpTableDoc>("erp_tables"),
    files: c<FileDoc>("files"),
    customerIndents: c<CustomerIndentDoc>("customer_indents"),
    purchaseOrders: c<PurchaseOrderDoc>("purchase_orders"),
    goodsReceipts: c<GoodsReceiptDoc>("goods_receipts"),
    grnQc: c<GrnQcDoc>("grn_qc"),
    stockIssues: c<StockIssueDoc>("stock_issues"),
    customerPos: c<CustomerPoDoc>("customer_pos"),
    packingLists: c<PackingListDoc>("packing_lists"),
    salesDcs: c<SalesDcDoc>("sales_dcs"),
    purchaseReturns: c<PurchaseReturnDoc>("purchase_returns"),
    contractorDcs: c<ContractorDcDoc>("contractor_dcs"),
    contractorInwards: c<ContractorInwardDoc>("contractor_inwards"),
    master: (slug) => c<MasterDoc>(`master_${slug.replace(/-/g, "_")}`),
  };
}

// Master slugs that live in per-branch master_* collections (excludes companies, branches, number-settings).
const BRANCH_MASTER_SLUGS = [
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
  "number-settings",
] as const;

async function ensureIndexes(col: Collections): Promise<void> {
  // Migrate every master collection from the old globally-unique {id:1} index to a
  // compound {id, branch} unique index so the same master code can exist in different
  // branches (e.g. UOM0001 "Kilogram" in branch HO and UOM0001 "Kilogram" in branch SP2).
  for (const slug of BRANCH_MASTER_SLUGS) {
    const c = col.master(slug);
    await c.dropIndex("id_1").catch(() => {
      /* index may not exist yet — that's fine */
    });
    await c.createIndex({ id: 1, branch: 1 }, { unique: true });
  }

  await Promise.all([
    col.branches.createIndex({ publicId: 1 }, { unique: true }),
    col.branches.createIndex({ code: 1 }, { unique: true }),
    col.roles.createIndex({ publicId: 1 }, { unique: true }),
    col.roles.createIndex({ slug: 1 }, { unique: true }),
    col.users.createIndex({ publicId: 1 }, { unique: true }),
    col.users.createIndex({ email: 1 }, { unique: true }),
    col.users.createIndex({ employeeCode: 1 }, { unique: true }),
    col.sessions.createIndex({ tokenHash: 1 }, { unique: true }),
    col.sessions.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    col.passwordResets.createIndex({ tokenHash: 1 }, { unique: true }),
    col.passwordResets.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    col.auditLogs.createIndex({ createdAt: -1 }),
    col.auditLogs.createIndex({ branchCode: 1, createdAt: -1 }),
    col.notifications.createIndex({ userPublicId: 1, createdAt: -1 }),
    // ERP tables are scoped per branch: the same screen table can be saved by
    // different branches, so uniqueness is per (key, branch). Replace the old
    // globally-unique key index with a compound one.
    await col.erpTables.dropIndex("key_1").catch(() => {
      /* not present yet */
    }),
    await col.erpTables.createIndex({ key: 1, branch: 1 }, { unique: true }),
    col.files.createIndex({ publicId: 1 }, { unique: true }),
    col.customerIndents.createIndex({ publicId: 1 }, { unique: true }),
    col.customerIndents.createIndex({ branchCode: 1, year: 1, seq: 1 }, { unique: true }),
    col.customerIndents.createIndex({ branchCode: 1, createdAt: -1 }),
    col.purchaseOrders.createIndex({ publicId: 1 }, { unique: true }),
    col.purchaseOrders.createIndex({ branchCode: 1, year: 1, seq: 1 }, { unique: true }),
    col.purchaseOrders.createIndex({ branchCode: 1, createdAt: -1 }),
    col.goodsReceipts.createIndex({ publicId: 1 }, { unique: true }),
    col.goodsReceipts.createIndex({ branchCode: 1, year: 1, seq: 1 }, { unique: true }),
    col.goodsReceipts.createIndex({ branchCode: 1, createdAt: -1 }),
    col.goodsReceipts.createIndex({ poPublicId: 1 }),
    col.grnQc.createIndex({ publicId: 1 }, { unique: true }),
    col.grnQc.createIndex({ grnPublicId: 1 }, { unique: true }),
    col.grnQc.createIndex({ branchCode: 1, completedOn: -1 }),
    col.stockIssues.createIndex({ publicId: 1 }, { unique: true }),
    col.stockIssues.createIndex({ branchCode: 1, year: 1, seq: 1 }, { unique: true }),
    col.stockIssues.createIndex({ branchCode: 1, grnPublicId: 1, poLine: 1 }),
    ...[
      col.customerPos,
      col.packingLists,
      col.salesDcs,
      col.purchaseReturns,
      col.contractorDcs,
      col.contractorInwards,
    ].flatMap((c) => [
      c.createIndex({ publicId: 1 }, { unique: true }),
      c.createIndex({ branchCode: 1, year: 1, seq: 1 }, { unique: true }),
    ]),
    // A packing list is converted once.
    col.salesDcs.createIndex(
      { packingId: 1 },
      { unique: true, partialFilterExpression: { packingId: { $type: "string" } } },
    ),
  ]);
}

/**
 * Bump this whenever an index, seed or migration below changes. A database that already ran this
 * version skips them all (one query instead of dozens) — which matters with a remote database.
 */
const SCHEMA_VERSION = 13;

/** Typed collections. Indexes and the first-run seed are applied once per database version. */
export async function db(): Promise<Collections> {
  const mongo = await client();
  const database = mongo.db(dbName());
  const col = collections(database);
  // A long-running dev server can keep an old ready promise after this version changes.
  if (globalForMongo.__mongoSchemaVersion !== SCHEMA_VERSION) {
    globalForMongo.__mongoReady = undefined;
  }
  globalForMongo.__mongoReady ??= (async () => {
    const meta = database.collection<{ _id: string; version: number }>("_meta");
    const done = await meta.findOne({ _id: "schema" });
    if ((done?.version ?? 0) >= SCHEMA_VERSION) {
      globalForMongo.__mongoSchemaVersion = SCHEMA_VERSION;
      return;
    }
    await ensureIndexes(col);
    const { migrateCompanyProfilePermissions, migrateMasterPermissions, seedIfEmpty } =
      await import("./seed");
    await seedIfEmpty(col);
    await migrateMasterPermissions(col);
    await migrateCompanyProfilePermissions(col);
    const {
      assignMastersToBranches,
      backfillMasterSettings,
      mapProductCategoriesToItemCategory,
      migrateCustomerAddresses,
      moveItemSpecsToMappings,
      seedEquipmentCategories,
      seedMastersOnce,
    } = await import("./masters-seed");
    await seedMastersOnce(col);
    await moveItemSpecsToMappings(col);
    await mapProductCategoriesToItemCategory(col);
    await backfillMasterSettings(col);
    await migrateCustomerAddresses(col);
    await seedEquipmentCategories(col);
    // Last, so records the steps above created or filled in are given a branch too.
    await assignMastersToBranches(col);
    await meta.updateOne(
      { _id: "schema" },
      { $set: { version: SCHEMA_VERSION } },
      { upsert: true },
    );
    globalForMongo.__mongoSchemaVersion = SCHEMA_VERSION;
  })().catch((error: unknown) => {
    globalForMongo.__mongoReady = undefined;
    throw error;
  });
  await globalForMongo.__mongoReady;
  return col;
}

/** Test helper: forget the cached client so a test can point at a fresh database. */
export async function resetDbForTests(): Promise<void> {
  const existing = globalForMongo.__mongoClient;
  globalForMongo.__mongoClient = undefined;
  globalForMongo.__mongoReady = undefined;
  globalForMongo.__mongoSchemaVersion = undefined;
  if (existing) await (await existing).close();
}
