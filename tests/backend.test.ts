// @vitest-environment node
import { MongoMemoryServer } from "mongodb-memory-server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { saveMasterAction as SaveMasterAction } from "@/features/masters/actions";

/**
 * End-to-end tests of the MongoDB backend: real server actions and services
 * against an in-memory MongoDB. Only Next's request cookies/headers are faked.
 */
const jar = new Map<string, string>();
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name)! } : undefined),
    set: (name: string, value: string, options?: { maxAge?: number }) => {
      if (options?.maxAge === 0 || value === "") jar.delete(name);
      else jar.set(name, value);
    },
  }),
  headers: async () => new Headers({ "x-forwarded-for": "10.0.0.1" }),
}));

// Fake SMTP: records messages instead of sending; `mailFails` simulates a server error.
const sentMail: { to: string; subject: string; text: string }[] = [];
let mailFails = false;
vi.mock("nodemailer", () => ({
  default: {
    createTransport: () => ({
      sendMail: async (m: { to: string; subject: string; text: string }) => {
        if (mailFails) throw new Error("SMTP down");
        sentMail.push(m);
        return { messageId: "test" };
      },
    }),
  },
}));

let mongo: MongoMemoryServer;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  process.env.MONGODB_URI = mongo.getUri();
  process.env.MONGODB_DB = "erp_test";
  process.env.ADMIN_EMAIL = "admin@test.local";
  process.env.ADMIN_PASSWORD = "Admin#Pass2026";
}, 120_000);

afterAll(async () => {
  const { resetDbForTests } = await import("@/server/db");
  await resetDbForTests();
  await mongo?.stop();
});

beforeEach(() => jar.clear());

async function signInAs(email: string, password: string) {
  const { signInAction } = await import("@/features/auth/actions");
  return signInAction({ email, password });
}

describe("authentication", () => {
  it("seeds the first Super Admin and signs in with a database session", async () => {
    const result = await signInAs("admin@test.local", "Admin#Pass2026");
    expect(result.success).toBe(true);
    expect(jar.size).toBe(1);
    const { getActor } = await import("@/server/session");
    const actor = await getActor();
    expect(actor?.user.role.isSuperAdmin).toBe(true);
    expect(actor?.user.branch.name).toBe("SHRI PADHMAM INDUSTRIES - PDY");
  }, 30_000); // first test: also starts the in-memory MongoDB and seeds it

  it("rejects a wrong password and locks the account after repeated failures", async () => {
    for (let i = 0; i < 5; i += 1)
      expect((await signInAs("admin@test.local", "wrong")).success).toBe(false);
    const locked = await signInAs("admin@test.local", "Admin#Pass2026");
    expect(locked.success).toBe(false);
    const { db } = await import("@/server/db");
    await (
      await db()
    ).users.updateOne(
      { email: "admin@test.local" },
      { $set: { lockedUntil: null, failedLoginCount: 0 } },
    );
  });

  it("signing out removes the session", async () => {
    await signInAs("admin@test.local", "Admin#Pass2026");
    const { signOutAction } = await import("@/features/auth/actions");
    await signOutAction({});
    const { getActor } = await import("@/server/session");
    expect(await getActor()).toBeNull();
  });
});

describe("administration", () => {
  it("creates a user with a temporary password and enforces permissions", async () => {
    await signInAs("admin@test.local", "Admin#Pass2026");
    const { getAssignmentOptions } = await import("@/server/services/users");
    const { getActor } = await import("@/server/session");
    const options = await getAssignmentOptions((await getActor())!);
    const employee = options.roles.find((r) => r.slug === "employee")!;
    const { createUserAction } = await import("@/features/users/actions");
    const created = await createUserAction({
      employeeCode: "EMP9001",
      firstName: "Asha",
      lastName: "R",
      email: "asha@test.local",
      phone: "",
      joinDate: "",
      branchPublicId: options.branches.find((b) => b.code === "HO")!.publicId,
      rolePublicId: employee.publicId,
    });
    expect(created.success).toBe(true);
    if (!created.success) return;
    expect(created.data.mustChangePassword).toBe(true);

    const duplicate = await createUserAction({
      employeeCode: "EMP9002",
      firstName: "Asha",
      lastName: "R",
      email: "asha@test.local",
      phone: "",
      joinDate: "",
      branchPublicId: options.branches.find((b) => b.code === "HO")!.publicId,
      rolePublicId: employee.publicId,
    });
    expect(duplicate.success).toBe(false);

    jar.clear();
    const login = await signInAs("asha@test.local", created.data.temporaryPassword!);
    expect(login.success && login.data.mustChangePassword).toBe(true);
    const forbidden = await createUserAction({
      employeeCode: "EMP9003",
      firstName: "X",
      lastName: "Y",
      email: "x@test.local",
      phone: "",
      joinDate: "",
      branchPublicId: options.branches.find((b) => b.code === "HO")!.publicId,
      rolePublicId: employee.publicId,
    });
    expect(forbidden.success ? null : forbidden.code).toBe("FORBIDDEN");
  });

  it("saves role permissions and blocks editing the Super Admin grants", async () => {
    await signInAs("admin@test.local", "Admin#Pass2026");
    const { getMatrix } = await import("@/server/services/roles");
    const matrix = await getMatrix();
    const viewer = matrix.roles.find((r) => r.slug === "viewer")!;
    const superAdmin = matrix.roles.find((r) => r.isSuperAdmin)!;
    const { saveRolePermissionsAction } = await import("@/features/role-permissions/actions");
    const saved = await saveRolePermissionsAction({
      rolePublicId: viewer.publicId,
      keys: ["users:view", "not:real"],
    });
    expect(saved.success && saved.data.grantedKeys).toEqual(["users:view"]);
    expect(
      (await saveRolePermissionsAction({ rolePublicId: superAdmin.publicId, keys: [] })).success,
    ).toBe(false);
  });

  it("hides the Super Admin from the Users list, its role filter and the export", async () => {
    await signInAs("admin@test.local", "Admin#Pass2026");
    const { listUsers, exportUsers } = await import("@/server/services/users");
    const { getActor } = await import("@/server/session");
    const { db } = await import("@/server/db");
    const actor = (await getActor())!;
    const superRole = (await (await db()).roles.findOne({ isSuperAdmin: true }))!;
    expect((await listUsers({})).items.some((u) => u.isSuperAdmin)).toBe(false);
    expect((await listUsers({ role: superRole.publicId })).items).toHaveLength(0);
    expect((await exportUsers(actor, {})).csv).not.toContain("admin@test.local");
  });

  it("never lets the user form create a second Super Admin", async () => {
    await signInAs("admin@test.local", "Admin#Pass2026");
    const { getActor } = await import("@/server/session");
    const options = await (await import("@/server/services/users")).getAssignmentOptions((await getActor())!);
    // The Super Admin role is not offered on the Users screen at all; a crafted request is still refused.
    expect(options.roles.some((r) => r.isSuperAdmin)).toBe(false);
    const { db } = await import("@/server/db");
    const superRole = (await (await db()).roles.findOne({ isSuperAdmin: true }))!;
    const { createUserAction } = await import("@/features/users/actions");
    const result = await createUserAction({
      employeeCode: "EMP9100",
      firstName: "Second",
      lastName: "Admin",
      email: "second@test.local",
      phone: "",
      joinDate: "",
      branchPublicId: options.branches.find((b) => b.code === "HO")!.publicId,
      rolePublicId: superRole.publicId,
    });
    expect(result.success).toBe(false);
  });

  it("keeps at least one Super Admin and stops self-deactivation", async () => {
    await signInAs("admin@test.local", "Admin#Pass2026");
    const { getActor } = await import("@/server/session");
    const me = (await getActor())!;
    const { deactivateUserAction } = await import("@/features/users/actions");
    expect((await deactivateUserAction({ publicId: me.user.publicId })).success).toBe(false);
  });
});

describe("settings", () => {
  it("updates company details and the password policy", async () => {
    await signInAs("admin@test.local", "Admin#Pass2026");
    const { updateOrganizationSettingsAction, updatePasswordPolicyAction } =
      await import("@/features/settings/actions");
    const r = await updateOrganizationSettingsAction({
      name: "Shri Padhmam Test",
      legalName: "",
      code: "SPT",
      email: "",
      phone: "",
      taxId: "",
      addressLine: "",
      city: "Hosur",
      state: "",
      postalCode: "",
      country: "India",
    });
    expect(r.success).toBe(true);
    const { getOrganizationSettings, getPasswordPolicy } =
      await import("@/server/services/settings");
    expect((await getOrganizationSettings()).city).toBe("Hosur");
    const { PASSWORD_POLICY_IDS } = await import("@/constants/password-policy");
    expect((await updatePasswordPolicyAction({ policy: PASSWORD_POLICY_IDS[0] })).success).toBe(
      true,
    );
    expect((await getPasswordPolicy()).policy).toBe(PASSWORD_POLICY_IDS[0]);
  });
});

describe("ERP transaction tables", () => {
  it("saves a table, rejects a save based on stale data, and keeps history", async () => {
    await signInAs("admin@test.local", "Admin#Pass2026");
    const { saveErpTableAction } = await import("@/features/erp/actions");
    const row = { no: "SPD-IND-001", customer: "CUS0001 Sample Customer A" };
    const first = await saveErpTableAction({
      key: "indents:0",
      rows: [row],
      baseVersion: 0,
      historyEntry: { id: "SPD-IND-001", entry: "Created" },
    });
    expect(first.success && first.data.version).toBe(1);
    const stale = await saveErpTableAction({
      key: "indents:0",
      rows: [],
      baseVersion: 0,
      historyEntry: null,
    });
    expect(stale.success ? null : stale.code).toBe("CONFLICT");
    const { loadErpSnapshot } = await import("@/server/services/erp");
    const { getActor } = await import("@/server/session");
    const actor = await getActor();
    if (!actor) throw new Error("sign in failed");
    const snap = await loadErpSnapshot(actor);
    expect(snap["indents:0"]?.rows).toEqual([row]);
    expect(snap["indents:0"]?.history["SPD-IND-001"]?.[0]).toMatch(
      /^Created · System Administrator/,
    );
  });

  it("refuses tables that do not exist", async () => {
    await signInAs("admin@test.local", "Admin#Pass2026");
    const { saveErpTableAction } = await import("@/features/erp/actions");
    expect(
      (await saveErpTableAction({ key: "uom:0", rows: [], baseVersion: 0, historyEntry: null }))
        .success,
    ).toBe(false);
  });
});

describe("masters (prototype v13)", () => {
  type Save = Parameters<typeof SaveMasterAction>[0];
  async function save(input: Partial<Save> & Pick<Save, "slug" | "values">) {
    const { saveMasterAction } = await import("@/features/masters/actions");
    return saveMasterAction({ id: null, active: true, ...input });
  }
  const errorOf = (r: { success: boolean; errors?: readonly { message: string }[] }) =>
    r.success ? null : r.errors?.[0]?.message;

  it("loads the prototype sample data once", async () => {
    await signInAs("admin@test.local", "Admin#Pass2026");
    const { listMaster } = await import("@/server/services/masters");
    expect((await listMaster("items", "HO")).length).toBe(37);
    expect((await listMaster("boms", "HO")).map((b) => b.id)).toEqual(["BOM0002", "BOM0001"]); // newest first
    // Characteristics live in Item Characteristics Mapping, not on the item.
    const fragrance = (await listMaster("items", "HO")).find((i) => i.id === "ITM0029")!;
    expect(fragrance.specifications).toBeUndefined();
    const mapping = (await listMaster("item-characteristics", "HO")).find((m) => m.item === "ITM0029")!;
    expect(mapping.id).toBe("ICM0001");
    expect(mapping.type).toBe("Raw Material");
    expect([mapping.itemCode, mapping.itemName]).toEqual(["ITM0029", "Floral Fragrance"]);
    expect((mapping.specifications as unknown[]).length).toBe(4);
  });

  it("lists the most recently created record first", async () => {
    await signInAs("admin@test.local", "Admin#Pass2026");
    const created = await save({
      slug: "uoms",
      values: { name: "Gram", symbol: "g", decimals: "2" },
    });
    expect(created.success).toBe(true);
    const { listMaster } = await import("@/server/services/masters");
    expect((await listMaster("uoms", "HO"))[0]?.name).toBe("Gram");
  });

  it("Customer Master: one Address, 10-digit contact number, Warehouses as a child table", async () => {
    await signInAs("admin@test.local", "Admin#Pass2026");
    const { listMaster } = await import("@/server/services/masters");
    const base = {
      name: "Acme Retail",
      contact: "Priya",
      phone: "9876543210",
      email: "acme@example.com",
      contractStart: "2026-01-01",
      contractEnd: "2026-12-31",
      address1: "12 Main Road",
      city: "Chennai",
      state: "Tamil Nadu",
      pincode: "600001",
      country: "India",
    };

    // The address is required, the contact number must be exactly 10 digits, contract dates must be in order.
    expect((await save({ slug: "customers", values: { ...base, address1: "" } })).success).toBe(
      false,
    );
    expect(
      errorOf(await save({ slug: "customers", values: { ...base, phone: "+919876543210" } })),
    ).toMatch(/exactly 10 digits/);
    expect(errorOf(await save({ slug: "customers", values: { ...base, phone: "98765" } }))).toMatch(
      /exactly 10 digits/,
    );
    expect(
      errorOf(await save({ slug: "customers", values: { ...base, contractEnd: "2025-01-01" } })),
    ).toMatch(/Contract Valid Until/);
    // Only the warehouse name is mandatory; a PIN code, when given, must be valid.
    expect(
      errorOf(
        await save({ slug: "customers", values: base, warehouses: [{ name: "", city: "Hosur" }] }),
      ),
    ).toMatch(/Warehouse Name is required/);
    expect(
      errorOf(
        await save({
          slug: "customers",
          values: base,
          warehouses: [{ name: "WH", pincode: "12" }],
        }),
      ),
    ).toMatch(/PIN Code/);

    const saved = await save({
      slug: "customers",
      values: base,
      warehouses: [
        { name: "WH North" },
        { name: "WH South", city: "Hosur", state: "Tamil Nadu", pincode: "635109" },
      ],
    });
    expect(saved.success).toBe(true);
    const rec = (await listMaster("customers", "HO")).find((c) => c.name === "Acme Retail")!;
    expect((rec.warehouses as { name: string }[]).map((w) => w.name)).toEqual([
      "WH North",
      "WH South",
    ]);
    expect([rec.city, rec.contractStart, rec.contractEnd]).toEqual([
      "Chennai",
      "2026-01-01",
      "2026-12-31",
    ]);
  });

  it("migrates old Billing / Shipping addresses into the single Address and drops Shipping", async () => {
    await signInAs("admin@test.local", "Admin#Pass2026");
    const { db } = await import("@/server/db");
    const { migrateCustomerAddresses } = await import("@/server/masters-seed");
    const col = await db();
    await col.master("customers").insertMany([
      {
        id: "CUSOLD",
        name: "Legacy",
        billing: "1 Old Street",
        shipping: "2 Depot Lane",
        active: true,
      },
      {
        id: "CUSMID",
        name: "Mid",
        billingAddress1: "9 New Road",
        billingCity: "Salem",
        shippingAddress1: "5 Dock",
        shippingCity: "Erode",
        active: true,
      },
    ] as never);
    await migrateCustomerAddresses(col);
    const old = (await col.master("customers").findOne({ id: "CUSOLD" })) as Record<
      string,
      unknown
    >;
    expect([old.address1, old.country]).toEqual(["1 Old Street", "India"]);
    expect(old.billing).toBeUndefined();
    expect(old.shipping).toBeUndefined();
    expect(old.warehouses).toEqual([]);
    const mid = (await col.master("customers").findOne({ id: "CUSMID" })) as Record<
      string,
      unknown
    >;
    expect([mid.address1, mid.city]).toEqual(["9 New Road", "Salem"]);
    expect(Object.keys(mid).filter((k) => /shipping|billing/i.test(k))).toEqual([]);
  });

  it("Equipment Category Master feeds the Machine / Equipment form", async () => {
    await signInAs("admin@test.local", "Admin#Pass2026");
    const { getLookups, listMaster } = await import("@/server/services/masters");
    const names = (await getLookups("HO")).equipmentCategories.map((c) => c.name).sort();
    expect(names).toEqual([
      "Filling Machine",
      "Mixer",
      "Other",
      "Packing Machine",
      "Utility Equipment",
    ]);
    // The sample machine keeps its category (Mixer).
    expect((await listMaster("machines", "HO")).find((m) => m.id === "EQ0001")?.category).toBe("Mixer");

    const machine = (category: string, name = "Blender 2") =>
      save({ slug: "machines", values: { name, category, equipmentType: "Production Equipment" } });
    expect(errorOf(await machine("Not a category"))).toBe(
      "Choose an Equipment Category from the Equipment Category Master.",
    );
    expect((await machine("Mixer")).success).toBe(true);

    // A new category becomes available to machines straight away, and shows first in its list.
    expect(
      (await save({ slug: "equipment-categories", values: { name: "Compressor" } })).success,
    ).toBe(true);
    expect((await listMaster("equipment-categories", "HO"))[0]?.name).toBe("Compressor");
    expect(
      errorOf(await save({ slug: "equipment-categories", values: { name: "compressor" } })),
    ).toMatch(/already exists/);
    expect((await machine("Compressor", "Air Compressor")).success).toBe(true);

    // Renaming updates machines; a category in use cannot be deleted or deactivated.
    const compressor = (await listMaster("equipment-categories", "HO")).find(
      (c) => c.name === "Compressor",
    )!;
    expect(
      (
        await save({
          slug: "equipment-categories",
          id: compressor.id,
          values: { name: "Air Compressor" },
        })
      ).success,
    ).toBe(true);
    expect((await listMaster("machines", "HO")).find((m) => m.name === "Air Compressor")?.category).toBe(
      "Air Compressor",
    );
    expect(
      errorOf(
        await save({
          slug: "equipment-categories",
          id: compressor.id,
          active: false,
          values: { name: "Air Compressor" },
        }),
      ),
    ).toMatch(/Machines use this equipment category/);
    const { deleteMasterAction } = await import("@/features/masters/actions");
    const refused = await deleteMasterAction({ slug: "equipment-categories", id: compressor.id });
    expect(refused.success ? null : refused.errors[0]?.message).toMatch(
      /Machines use this equipment category/,
    );
    const other = (await listMaster("equipment-categories", "HO")).find((c) => c.name === "Other")!;
    expect((await deleteMasterAction({ slug: "equipment-categories", id: other.id })).success).toBe(
      true,
    );
  });

  it("enforces the item rules", async () => {
    await signInAs("admin@test.local", "Admin#Pass2026");
    const ok = await save({
      slug: "items",
      values: { type: "Raw Material", name: "Soda Ash", uom: "kg" },
    });
    expect(ok.success && ok.data.id).toBe("ITM0038");
    expect(
      errorOf(
        await save({
          slug: "items",
          values: { type: "Finished Goods", name: "FG without family", uom: "Case" },
        }),
      ),
    ).toBe("Choose a Product Category for Finished Goods.");
    expect(
      errorOf(
        await save({
          slug: "items",
          values: {
            type: "Finished Goods",
            name: "Dup FER",
            uom: "Case",
            family: "Floor Cleaner",
            fer: "413438",
          },
        }),
      ),
    ).toBe("SAP FER Code already exists.");
    // An item with a characteristics mapping cannot move to a category without specifications.
    expect(
      errorOf(
        await save({
          slug: "items",
          id: "ITM0029",
          values: { type: "Spare Parts", name: "Floral Fragrance", uom: "kg" },
        }),
      ),
    ).toMatch(/Item Characteristics Mapping/);
  });

  it("offers and accepts only the product categories mapped to the item's category", async () => {
    await signInAs("admin@test.local", "Admin#Pass2026");
    const { getLookups } = await import("@/server/services/masters");
    // Prototype families belong to Finished Goods.
    expect(
      (await getLookups("HO")).productCategories.every((c) => c.itemCategory === "Finished Goods"),
    ).toBe(true);

    // Map a new family to Raw Material; an FG item cannot use it, a Raw Material item must.
    expect(
      (
        await save({
          slug: "product-categories",
          values: { itemCategory: "Raw Material", name: "Fragrances" },
        })
      ).success,
    ).toBe(true);
    expect(
      errorOf(
        await save({
          slug: "items",
          values: {
            type: "Finished Goods",
            name: "FG wrong family",
            uom: "Case",
            family: "Fragrances",
          },
        }),
      ),
    ).toMatch(/mapped to Finished Goods/);
    expect(
      errorOf(
        await save({
          slug: "items",
          values: { type: "Raw Material", name: "RM without family", uom: "kg" },
        }),
      ),
    ).toBe("Choose a Product Category for Raw Material.");
    expect(
      (
        await save({
          slug: "items",
          values: { type: "Raw Material", name: "Lemon Oil", uom: "kg", family: "Fragrances" },
        })
      ).success,
    ).toBe(true);
    // Categories with no mapped family (e.g. Spare Parts) need none.
    expect(
      (await save({ slug: "items", values: { type: "Spare Parts", name: "Bearing", uom: "No" } }))
        .success,
    ).toBe(true);
    // A family in use cannot be moved to another item category.
    const { listMaster } = await import("@/server/services/masters");
    const fragrances = (await listMaster("product-categories", "HO")).find(
      (c) => c.name === "Fragrances",
    )!;
    expect(
      errorOf(
        await save({
          slug: "product-categories",
          id: fragrances.id,
          values: { itemCategory: "Finished Goods", name: "Fragrances" },
        }),
      ),
    ).toMatch(/use this product category/);
  });

  it("maps characteristics to an item in Item Characteristics Mapping", async () => {
    await signInAs("admin@test.local", "Admin#Pass2026");
    const ok = await save({
      slug: "item-characteristics",
      values: { item: "ITM0038" },
      specifications: [{ characteristicId: "CH0005", standard: "10.5 – 11.5" }],
    });
    expect(ok.success && ok.data.id).toBe("ICM0002");
    expect(
      errorOf(
        await save({
          slug: "item-characteristics",
          values: { item: "ITM0038" },
          specifications: [{ characteristicId: "CH0001", standard: "a" }],
        }),
      ),
    ).toMatch(/already has a characteristics mapping/);
    expect(
      errorOf(
        await save({
          slug: "item-characteristics",
          values: { item: "ITM0028" },
          specifications: [
            { characteristicId: "CH0001", standard: "a" },
            { characteristicId: "CH0001", standard: "b" },
          ],
        }),
      ),
    ).toBe("The same Characteristic cannot be mapped twice to one item.");
    expect(
      errorOf(
        await save({
          slug: "item-characteristics",
          values: { item: "ITM0037" },
          specifications: [{ characteristicId: "CH0001", standard: "a" }],
        }),
      ),
    ).toMatch(/not applicable to Spare Parts/);
    expect(
      errorOf(
        await save({
          slug: "item-characteristics",
          values: { item: "ITM0028" },
          specifications: [{ characteristicId: "CH0001", standard: "" }],
        }),
      ),
    ).toMatch(/enter its Standard/);
    expect(
      errorOf(
        await save({
          slug: "item-characteristics",
          values: { item: "ITM0028" },
          specifications: [],
        }),
      ),
    ).toBe("Map at least one Characteristic.");
  });

  it("blocks deactivating a characteristic that is mapped, and renames it in the mappings", async () => {
    await signInAs("admin@test.local", "Admin#Pass2026");
    expect(
      errorOf(
        await save({
          slug: "characteristics",
          id: "CH0001",
          active: false,
          values: { name: "APPEARANCE COLOUR" },
        }),
      ),
    ).toMatch(/mapped to an item/);
    expect(
      (await save({ slug: "characteristics", id: "CH0002", values: { name: "ODOUR" } })).success,
    ).toBe(true);
    const { listMaster } = await import("@/server/services/masters");
    const mapping = (await listMaster("item-characteristics", "HO")).find((m) => m.item === "ITM0029")!;
    expect(
      (mapping.specifications as { characteristic: string }[]).map((s) => s.characteristic),
    ).toContain("ODOUR");
  });

  it("Supplier Master: Terms and Conditions start with the standard wording", async () => {
    await signInAs("admin@test.local", "Admin#Pass2026");
    const base = {
      primaryName: "Ravi",
      primaryPhone: "9876543210",
      primaryEmail: "ravi@test.local",
      paymentType: "Credit / Delayed Payment",
      creditDays: "45",
      corpAddress1: "1 Main Rd",
      corpCity: "Hosur",
      corpState: "Tamil Nadu",
      corpPincode: "635126",
      factoryAddress1: "2 Main Rd",
      factoryCity: "Hosur",
      factoryState: "Tamil Nadu",
      factoryPincode: "635126",
    };
    // Saved without any term: the standard wording is stored.
    expect((await save({ slug: "suppliers", values: { ...base, name: "Terms Default Supplier" } })).success).toBe(true);
    // Saved with its own: that is kept, and a cleared term stays blank.
    expect(
      (
        await save({
          slug: "suppliers",
          values: { ...base, name: "Terms Own Supplier", termGst: "5%", termInsurance: "" },
        })
      ).success,
    ).toBe(true);
    const { listMaster } = await import("@/server/services/masters");
    const suppliers = await listMaster("suppliers", "HO");
    const standard = suppliers.find((s) => s.name === "Terms Default Supplier")!;
    const own = suppliers.find((s) => s.name === "Terms Own Supplier")!;
    expect(standard.termGst).toBe("18%");
    expect(standard.termInsurance).toBe("By Us");
    expect(own.termGst).toBe("5%");
    expect(own.termInsurance).toBe("");

    // The purchase order takes them, with the payment line after GST and blank terms left out.
    const { supplierTerms, paymentTerm } = await import("@/features/purchase-orders/definitions");
    const terms = (s: Record<string, unknown>) =>
      supplierTerms(s, paymentTerm(String(s.paymentType), String(s.creditDays), "")).map((t) => `${t.title}: ${t.text}`);
    expect(terms(standard).slice(5, 9)).toEqual([
      "Freight: Courier charges extra at actuals, shall be included in the invoice",
      "GST: 18%",
      "Credit Days: 45 Days from the date of Invoice",
      expect.stringMatching(/^Documents: Invoice Cum Delivery Challan/),
    ]);
    expect(terms(own).some((t) => t.startsWith("Insurance"))).toBe(false);
    expect(terms(own)).toContain("GST: 5%");
  });

  it("bug fixes: phone length, QC setting per item category, BOM decimals per UOM", async () => {
    await signInAs("admin@test.local", "Admin#Pass2026");
    // 3. Phone numbers: 10–15 digits (optional +).
    const supplier = {
      name: "Phone Test Supplier",
      primaryName: "Ravi",
      primaryEmail: "ravi@test.local",
      paymentType: "Credit / Delayed Payment",
      creditDays: "30",
      corpAddress1: "1 Main Rd",
      corpCity: "Hosur",
      corpState: "Tamil Nadu",
      corpPincode: "635126",
      factoryAddress1: "2 Main Rd",
      factoryCity: "Hosur",
      factoryState: "Tamil Nadu",
      factoryPincode: "635126",
    };
    expect(
      errorOf(await save({ slug: "suppliers", values: { ...supplier, primaryPhone: "98765" } })),
    ).toMatch(/10 to 15 digits/);
    expect(
      errorOf(
        await save({
          slug: "suppliers",
          values: { ...supplier, primaryPhone: "1234567890123456" },
        }),
      ),
    ).toMatch(/10 to 15 digits/);
    expect(
      (await save({ slug: "suppliers", values: { ...supplier, primaryPhone: "+919876543210" } }))
        .success,
    ).toBe(true);

    // 4. Items appear in Item Characteristics Mapping when their category has QC = Yes.
    const { getLookups, listMaster } = await import("@/server/services/masters");
    const cats = (await getLookups("HO")).itemCategories;
    expect(cats.find((c) => c.name === "Raw Material")?.qcCharacteristics).toBe(true);
    expect(cats.find((c) => c.name === "Spare Parts")?.qcCharacteristics).toBe(false);
    const spares = (await listMaster("item-categories", "HO")).find((c) => c.name === "Spare Parts")!;
    expect(
      (
        await save({
          slug: "item-categories",
          id: spares.id,
          values: { name: "Spare Parts", qcCharacteristics: "Yes" },
        })
      ).success,
    ).toBe(true);
    const mapped = await save({
      slug: "item-characteristics",
      values: { item: "ITM0037" },
      specifications: [{ characteristicId: "CH0001", standard: "Black" }],
    });
    expect(mapped.success).toBe(true);
    expect(
      errorOf(
        await save({
          slug: "item-categories",
          id: spares.id,
          values: { name: "Spare Parts", qcCharacteristics: "No" },
        }),
      ),
    ).toMatch(/Remove those mappings/);
    // Clean up so later tests see the original data.
    const { deleteMasterAction } = await import("@/features/masters/actions");
    if (mapped.success)
      await deleteMasterAction({ slug: "item-characteristics", id: mapped.data.id });
    expect(
      (
        await save({
          slug: "item-categories",
          id: spares.id,
          values: { name: "Spare Parts", qcCharacteristics: "No" },
        })
      ).success,
    ).toBe(true);

    // 5. BOM quantities: no more decimals than the UOM allows (kg = 3, No = 0).
    expect((await getLookups("HO")).uoms.find((u) => u.symbol === "kg")?.decimals).toBe(3);
    expect((await getLookups("HO")).uoms.find((u) => u.symbol === "No")?.decimals).toBe(0);
    const bom = (qty: string, lineQty: string, item = "ITM0028") =>
      save({
        slug: "boms",
        values: { type: "Semi-Finished Goods", parent: "ITM0027", qty },
        lines: [{ item, qty: lineQty }],
        active: false,
      });
    expect(errorOf(await bom("10.000001", "25"))).toMatch(
      /BOM Quantity: kg allows at most 3 decimal places/,
    );
    expect(errorOf(await bom("10", "2.5", "ITM0031"))).toMatch(/No allows whole numbers only/);
    expect((await bom("10.125", "24.5")).success).toBe(true);
  });

  it("deletes an unused master record and refuses records still in use", async () => {
    await signInAs("admin@test.local", "Admin#Pass2026");
    const { deleteMasterAction } = await import("@/features/masters/actions");
    const errorOfDelete = async (
      slug: Parameters<typeof deleteMasterAction>[0]["slug"],
      id: string,
    ) => {
      const r = await deleteMasterAction({ slug, id });
      return r.success ? null : (r.errors[0]?.message ?? r.message);
    };
    expect(await errorOfDelete("items", "ITM0027")).toMatch(/used in a BOM/);
    expect(await errorOfDelete("items", "ITM0028")).toMatch(/BOM|Supplier/);
    expect(await errorOfDelete("suppliers", "SUP0001")).toMatch(/Supplier–Item Mapping/);
    expect(await errorOfDelete("uoms", "UOM0001")).toMatch(/Items use this UOM/);
    expect(await errorOfDelete("characteristics", "CH0001")).toMatch(/mapped to an item/);
    expect(await errorOfDelete("companies", "SPM")).toMatch(/cannot be deleted/);
    expect(await errorOfDelete("branches", "HO")).toBeTruthy();

    // ITM0037 (Machine Drive Belt) is not used anywhere, and CH0006 (PURITY) is not mapped.
    expect(await errorOfDelete("items", "ITM0037")).toBeNull();
    expect(await errorOfDelete("characteristics", "CH0006")).toBeNull();
    const { listMaster } = await import("@/server/services/masters");
    expect((await listMaster("items", "HO")).some((i) => i.id === "ITM0037")).toBe(false);
    expect(await errorOfDelete("items", "ITM0037")).toBeTruthy(); // already gone
  });

  it("moves characteristics still stored on an item into a mapping", async () => {
    const { db } = await import("@/server/db");
    const { moveItemSpecsToMappings } = await import("@/server/masters-seed");
    const col = await db();
    await col.master("items").updateOne(
      { id: "ITM0031" },
      {
        $set: {
          specifications: [
            {
              characteristicId: "CH0001",
              characteristic: "APPEARANCE COLOUR",
              standard: "Clear",
            },
          ],
        },
      },
    );
    await moveItemSpecsToMappings(col);
    expect((await col.master("items").findOne({ id: "ITM0031" }))?.specifications).toBeUndefined();
    expect(
      (await col.master("item-characteristics").findOne({ item: "ITM0031" }))?.specifications,
    ).toHaveLength(1);
  });

  it("blocks circular BOMs and a second active BOM for the same item", async () => {
    await signInAs("admin@test.local", "Admin#Pass2026");
    // BOM0001: ITM0014 uses ITM0027. Making ITM0027 use ITM0014 closes a loop.
    expect(
      errorOf(
        await save({
          slug: "boms",
          id: "BOM0002",
          values: { type: "Semi-Finished Goods", parent: "ITM0027", qty: "500" },
          lines: [{ item: "ITM0014", qty: "1" }],
        }),
      ),
    ).toMatch(/Circular BOM dependency/);
    expect(
      errorOf(
        await save({
          slug: "boms",
          values: { type: "Finished Goods", parent: "ITM0014", qty: "1" },
          lines: [{ item: "ITM0031", qty: "1" }],
        }),
      ),
    ).toMatch(/active BOM already exists/);
  });

  it("keeps supplier price history when a price changes", async () => {
    await signInAs("admin@test.local", "Admin#Pass2026");
    const line = (price: string, effectiveFrom: string) => ({
      slug: "supplier-maps" as const,
      id: "SIM0001",
      values: { supplier: "SUP0001" },
      lines: [{ item: "ITM0028", lead: "7", moq: "10", price, effectiveFrom }],
    });
    expect((await save(line("50", "2026-01-01"))).success).toBe(true);
    expect(errorOf(await save(line("55", "2025-12-01")))).toMatch(/later than the previous date/);
    expect((await save(line("55", "2026-06-01"))).success).toBe(true);
    const { listMaster } = await import("@/server/services/masters");
    const map = (await listMaster("supplier-maps", "HO")).find((m) => m.id === "SIM0001")!;
    expect((map.lines as { moq: string; priceHistory: unknown[] }[])[0]).toMatchObject({
      moq: "10",
      priceHistory: [
        {
          price: "50",
          effectiveFrom: "2026-01-01",
          effectiveTo: "2026-06-01",
          updatedBy: expect.stringMatching(/\S/), // the user who changed the price
        },
      ],
    });
  });

  it("Company Profile and Branch master write the same records as Settings and user assignment", async () => {
    await signInAs("admin@test.local", "Admin#Pass2026");
    const company = {
      name: "Shri Padhmam Mfg",
      address1: "SIPCOT",
      city: "Hosur",
      state: "Tamil Nadu",
      pincode: "635126",
      yearType: "Financial Year",
      startMonth: "4",
      startDay: "1",
      yearLabel: "Starting Year",
    };
    expect(
      errorOf(await save({ slug: "companies", id: "SPT", values: { ...company, pincode: "12" } })),
    ).toMatch(/6-digit/);
    expect((await save({ slug: "companies", id: "SPT", values: company })).success).toBe(true);
    const { getOrganizationSettings } = await import("@/server/services/settings");
    expect((await getOrganizationSettings()).postalCode).toBe("635126");

    const branch = {
      name: "Puducherry Unit",
      address1: "Main Rd",
      city: "Puducherry",
      state: "Puducherry",
      pincode: "605001",
      accountType: "Current",
      ifsc: "sbin0000123",
    };
    const created = await save({ slug: "branches", values: branch });
    expect(created.success && created.data.id).toMatch(/^SP\d+$/);
    const { listMaster } = await import("@/server/services/masters");
    const { selectableBranches } = await import("@/server/branch-context");
    const { getActor } = await import("@/server/session");
    expect((await listMaster("branches", "HO")).every((b) => b.id === "HO")).toBe(true);
    expect(
      (await selectableBranches((await getActor())!)).some((b) => b.name === "Puducherry Unit"),
    ).toBe(true);
    expect(
      errorOf(
        await save({
          slug: "branches",
          id: "HO",
          active: false,
          values: { ...branch, name: "Head Office" },
        }),
      ),
    ).toBeTruthy();
  });

  it("saves a document numbering starting sequence for the user's branch", async () => {
    await signInAs("admin@test.local", "Admin#Pass2026");
    const { saveNumberingAction } = await import("@/features/masters/actions");
    expect((await saveNumberingAction({ document: "PO", startSerial: "00025" })).success).toBe(
      true,
    );
    expect((await saveNumberingAction({ document: "XX", startSerial: "1" })).success).toBe(false);
    const { getActor } = await import("@/server/session");
    const { listNumbering } = await import("@/server/services/masters");
    expect(
      (await listNumbering((await getActor())!)).find((r) => r.document === "PO")?.startSerial,
    ).toBe("25");
  });
});

describe("email (SMTP)", () => {
  const smtp = {
    SMTP_HOST: "smtp.test",
    SMTP_PORT: "587",
    SMTP_USER: "u",
    SMTP_PASS: "p",
    MAIL_FROM: "ERP <erp@test.local>",
  };
  const withSmtp = () => Object.assign(process.env, smtp);
  const withoutSmtp = () => Object.keys(smtp).forEach((k) => delete process.env[k]);

  it("emails new users their sign-in details and does not show the password to the admin", async () => {
    withSmtp();
    try {
      await signInAs("admin@test.local", "Admin#Pass2026");
      const { getActor } = await import("@/server/session");
      const options = await (await import("@/server/services/users")).getAssignmentOptions(
        (await getActor())!,
      );
      const { createUserAction } = await import("@/features/users/actions");
      const created = await createUserAction({
        employeeCode: "EMP9200",
        firstName: "Mail",
        lastName: "Test",
        email: "mail.test@test.local",
        phone: "",
        joinDate: "",
        branchPublicId: options.branches.find((b) => b.code === "HO")!.publicId,
        rolePublicId: options.roles.find((r) => r.slug === "employee")!.publicId,
      });
      expect(created.success && created.data.mailDelivered).toBe(true);
      expect(created.success && created.data.temporaryPassword).toBeUndefined();
      const mail = sentMail.find((m) => m.to === "mail.test@test.local")!;
      expect(mail.subject).toMatch(/one-time password/i);
      expect(mail.text).toMatch(/One-time password: \S+/);
      expect(mail.text).toContain("mail.test@test.local");
    } finally {
      withoutSmtp();
    }
  });

  it("emails password-reset links, and reports when the email could not be sent", async () => {
    withSmtp();
    try {
      await signInAs("admin@test.local", "Admin#Pass2026");
      const { db } = await import("@/server/db");
      const user = (await (await db()).users.findOne({ email: "mail.test@test.local" }))!;
      const { sendUserPasswordResetAction } = await import("@/features/users/actions");
      expect((await sendUserPasswordResetAction({ publicId: user.publicId })).success).toBe(true);
      expect(
        sentMail.some(
          (m) => m.to === "mail.test@test.local" && /reset-password\?token=/.test(m.text),
        ),
      ).toBe(true);

      mailFails = true;
      const failed = await sendUserPasswordResetAction({ publicId: user.publicId });
      expect(failed.success ? null : failed.message).toMatch(/could not be sent/);
    } finally {
      mailFails = false;
      withoutSmtp();
    }
  });

  it("without SMTP the admin is shown the temporary password instead", async () => {
    withoutSmtp();
    await signInAs("admin@test.local", "Admin#Pass2026");
    const { getActor } = await import("@/server/session");
    const options = await (await import("@/server/services/users")).getAssignmentOptions(
      (await getActor())!,
    );
    const { createUserAction } = await import("@/features/users/actions");
    const created = await createUserAction({
      employeeCode: "EMP9201",
      firstName: "No",
      lastName: "Mail",
      email: "no.mail@test.local",
      phone: "",
      joinDate: "",
      branchPublicId: options.branches.find((b) => b.code === "HO")!.publicId,
      rolePublicId: options.roles.find((r) => r.slug === "employee")!.publicId,
    });
    expect(created.success && created.data.mailDelivered).toBe(false);
    expect(created.success && created.data.temporaryPassword).toBeTruthy();
  });
});

describe("customer indent", () => {
  const row = (sku: string, firm: number, w?: number[]) => ({
    sku,
    past: 100,
    firm,
    f1: 50,
    f2: 60,
    w: w ?? [firm / 4, firm / 4, firm / 4, firm / 4],
  });
  const input = (over: Record<string, unknown> = {}) => ({
    publicId: null,
    date: "2026-12-05",
    customer: "CUS0001",
    month: "2026-12",
    remarks: "",
    rows: [row("ITM0001", 400)],
    status: "Draft" as const,
    ...over,
  });
  const errorOf = (r: {
    success: boolean;
    errors?: readonly { message: string }[];
    message?: string;
  }) => (r.success ? null : (r.errors?.[0]?.message ?? r.message));

  it("saves drafts with a branch-year document number, lists newest first, and keeps submitted indents editable", async () => {
    await signInAs("admin@test.local", "Admin#Pass2026");
    const { saveIndentAction, deleteIndentAction } =
      await import("@/features/customer-indent/actions");
    const { listIndents, getIndent } = await import("@/server/services/customer-indents");
    const { getActor } = await import("@/server/session");
    const actor = (await getActor())!;

    const a = await saveIndentAction(input());
    expect(a.success && a.data.no).toMatch(/^HO-CI-\d{2}-00001$/);
    const b = await saveIndentAction(input({ month: "2027-01" }));
    expect(b.success && b.data.no).toMatch(/-00002$/);
    expect((await listIndents(actor)).map((i) => i.month)).toEqual(["2027-01", "2026-12"]); // newest first
    if (!a.success || !b.success) return;

    // A draft can be edited (same number); submitting needs balanced weeks.
    const edited = await saveIndentAction(
      input({
        publicId: a.data.publicId,
        remarks: "revised",
        rows: [row("ITM0001", 400, [100, 100, 100, 50])],
      }),
    );
    expect(edited.success && edited.data.no).toBe(a.data.no);
    const unbalanced = await saveIndentAction(
      input({
        publicId: a.data.publicId,
        status: "Submitted",
        rows: [row("ITM0001", 400, [100, 100, 100, 50])],
      }),
    );
    expect(errorOf(unbalanced)).toMatch(/must add up to the firm month quantity \(400\)/);
    const submitted = await saveIndentAction(
      input({ publicId: a.data.publicId, status: "Submitted" }),
    );
    expect(submitted.success && submitted.data.status).toBe("Submitted");

    // A submitted indent can still be edited. It cannot be deleted. Drafts can be deleted.
    const revised = await saveIndentAction(
      input({ publicId: a.data.publicId, remarks: "after submit", status: "Submitted" }),
    );
    expect(revised.success && revised.data.no).toBe(a.data.no);
    expect(errorOf(await deleteIndentAction({ publicId: a.data.publicId }))).toMatch(
      /cannot be deleted/,
    );
    expect((await getIndent(actor, a.data.publicId)).status).toBe("Submitted");
    expect((await deleteIndentAction({ publicId: b.data.publicId })).success).toBe(true);
  });

  it("rejects bad customers, SKUs and quantities", async () => {
    await signInAs("admin@test.local", "Admin#Pass2026");
    const { saveIndentAction } = await import("@/features/customer-indent/actions");
    expect(errorOf(await saveIndentAction(input({ customer: "CUS9999" })))).toMatch(
      /active customer/,
    );
    expect(errorOf(await saveIndentAction(input({ month: "2026-13" })))).toMatch(/firm month/);
    expect(errorOf(await saveIndentAction(input({ rows: [] })))).toMatch(/at least one SKU/);
    expect(
      errorOf(await saveIndentAction(input({ rows: [row("ITM0001", 4), row("ITM0001", 8)] }))),
    ).toMatch(/only once/);
    expect(errorOf(await saveIndentAction(input({ rows: [row("ITM0027", 4)] })))).toMatch(
      /active finished-goods item/,
    ); // semi-finished
    expect(
      errorOf(await saveIndentAction(input({ rows: [{ ...row("ITM0001", 4), past: 1.5 }] }))),
    ).toMatch(/whole numbers/);
    expect(
      errorOf(await saveIndentAction(input({ rows: [{ ...row("ITM0001", 4), f1: -1 }] }))),
    ).toMatch(/whole numbers/);
  });

  it("numbers continue from the Document Numbering starting sequence for CI", async () => {
    await signInAs("admin@test.local", "Admin#Pass2026");
    const { saveNumberingAction } = await import("@/features/masters/actions");
    const { saveIndentAction } = await import("@/features/customer-indent/actions");
    expect((await saveNumberingAction({ document: "CI", startSerial: "00500" })).success).toBe(
      true,
    );
    const next = await saveIndentAction(input({ month: "2027-02" }));
    expect(next.success && next.data.no).toMatch(/-00500$/);
    const after = await saveIndentAction(input({ month: "2027-03" }));
    expect(after.success && after.data.no).toMatch(/-00501$/);
  });

  it("shows only the selected branch's indents", async () => {
    await signInAs("admin@test.local", "Admin#Pass2026");
    const { listIndents } = await import("@/server/services/customer-indents");
    const { getActor } = await import("@/server/session");
    const { selectBranchAction } = await import("@/features/branches/actions");
    const { selectableBranches } = await import("@/server/branch-context");
    const { db } = await import("@/server/db");
    const actor = (await getActor())!;
    expect((await listIndents(actor)).length).toBeGreaterThan(0);
    const now = new Date();
    await (
      await db()
    ).branches.insertOne({
      publicId: "brn_indenttest",
      code: "TST",
      name: "Indent Test Branch",
      type: "REGIONAL_OFFICE",
      isHeadOffice: false,
      gst: null,
      address: null,
      email: null,
      phone: null,
      city: null,
      state: null,
      status: "ACTIVE",
      createdAt: now,
      updatedAt: now,
    });
    const other = (await selectableBranches(actor)).find((b) => b.code === "TST")!;
    expect((await selectBranchAction({ publicId: other.publicId })).success).toBe(true);
    expect(await listIndents(actor)).toEqual([]);
    await selectBranchAction({ publicId: actor.user.branch.publicId });
    await (await db()).branches.deleteOne({ publicId: "brn_indenttest" });
  });

  it("is refused for users without Customer Indent permission", async () => {
    await signInAs("admin@test.local", "Admin#Pass2026");
    const { getActor: getIndentActor } = await import("@/server/session");
    const options = await (await import("@/server/services/users")).getAssignmentOptions(
      (await getIndentActor())!,
    );
    const { createUserAction } = await import("@/features/users/actions");
    const created = await createUserAction({
      employeeCode: "EMP9300",
      firstName: "No",
      lastName: "Indent",
      email: "no.indent@test.local",
      phone: "",
      joinDate: "",
      branchPublicId: options.branches.find((b) => b.code === "HO")!.publicId,
      rolePublicId: options.roles.find((r) => r.slug === "employee")!.publicId,
    });
    expect(created.success).toBe(true);
    if (!created.success) return;
    jar.clear();
    await signInAs("no.indent@test.local", created.data.temporaryPassword!);
    const { saveIndentAction } = await import("@/features/customer-indent/actions");
    const result = await saveIndentAction(input());
    expect(result.success ? null : result.code).toBe("FORBIDDEN");
  });
});

describe("header branch selection", () => {
  it("switches the branch for all screens and filters users by it", async () => {
    await signInAs("admin@test.local", "Admin#Pass2026");
    const { getActor } = await import("@/server/session");
    const { getSelectedBranch, selectableBranches } = await import("@/server/branch-context");
    const { selectBranchAction } = await import("@/features/branches/actions");
    const { listUsers } = await import("@/server/services/users");
    const actor = (await getActor())!;

    expect((await getSelectedBranch(actor)).code).toBe("HO"); // defaults to the user's own branch
    const other = (await selectableBranches(actor)).find((b) => b.code !== "HO")!;
    expect((await selectBranchAction({ publicId: other.publicId })).success).toBe(true);
    expect((await getSelectedBranch(actor)).publicId).toBe(other.publicId);
    expect(
      (await listUsers({}, other.publicId)).items.every(
        (u) => u.branch.publicId === other.publicId,
      ),
    ).toBe(true);

    const home = await listUsers({}, actor.user.branch.publicId);
    expect(home.items.some((u) => u.email === "admin@test.local")).toBe(false); // the Super Admin is never listed
    expect(home.items.every((u) => u.branch.code === "HO")).toBe(true);
    const { listMaster } = await import("@/server/services/masters");
    expect((await listMaster("items", other.code)).length).toBe(0);
    expect((await listMaster("items", "HO")).length).toBeGreaterThan(0);
    expect((await listMaster("branches", other.code)).map((b) => b.id)).toEqual([other.code]);
    expect((await listMaster("branches", "HO")).map((b) => b.id)).toEqual(["HO"]);
    const { getAdminSummary } = await import("@/server/services/dashboard");
    const otherSummary = await getAdminSummary({ publicId: other.publicId, code: other.code });
    expect(otherSummary.users.total).toBe((await listUsers({}, other.publicId)).items.length);
    expect(otherSummary.branches.total).toBe(1);
    expect(otherSummary.activity.every((a) => !a.summary?.includes("Item Master"))).toBe(true);
    await selectBranchAction({ publicId: actor.user.branch.publicId });
  });

  it("falls back to the user's own branch when the chosen one is deactivated", async () => {
    await signInAs("admin@test.local", "Admin#Pass2026");
    const { getActor } = await import("@/server/session");
    const { getSelectedBranch, selectableBranches } = await import("@/server/branch-context");
    const { selectBranchAction } = await import("@/features/branches/actions");
    const { db } = await import("@/server/db");
    const actor = (await getActor())!;
    const other = (await selectableBranches(actor)).find((b) => b.code !== "HO")!;
    await selectBranchAction({ publicId: other.publicId });
    await (
      await db()
    ).branches.updateOne({ publicId: other.publicId }, { $set: { status: "INACTIVE" } });
    expect((await getSelectedBranch(actor)).code).toBe("HO");
    expect((await selectBranchAction({ publicId: other.publicId })).success).toBe(false);
    await (
      await db()
    ).branches.updateOne({ publicId: other.publicId }, { $set: { status: "ACTIVE" } });
  });

  it("users without branch access stay in their own branch", async () => {
    const { canSwitchBranch } = await import("@/server/branch-context");
    const base = {
      userId: "u",
      roleId: "r",
      branchId: "b",
      ipAddress: null,
      user: {
        publicId: "u",
        employeeCode: "E1",
        firstName: "A",
        lastName: "B",
        email: "a@b.c",
        avatarUrl: null,
        status: "ACTIVE" as const,
        branch: { publicId: "b", code: "HO", name: "Head Office" },
      },
    };
    expect(
      canSwitchBranch({
        ...base,
        permissions: new Set(),
        user: {
          ...base.user,
          role: { publicId: "r", slug: "employee", name: "Employee", isSuperAdmin: false },
        },
      }),
    ).toBe(false);
    expect(
      canSwitchBranch({
        ...base,
        permissions: new Set(["branches:view" as const]),
        user: {
          ...base.user,
          role: { publicId: "r", slug: "manager", name: "Manager", isSuperAdmin: false },
        },
      }),
    ).toBe(true);
  });
});

describe("superadmin script", () => {
  it("allows only one Super Admin: refuses a second, removes, then creates one that can sign in", async () => {
    const { spawnSync } = await import("node:child_process");
    const run = (...a: string[]) =>
      spawnSync("node", ["scripts/superadmin.mjs", ...a], { env: process.env, encoding: "utf8" });

    const refused = run("create", "--email", "owner@test.local", "--password", "Owner#Pass2026");
    expect(refused.status).toBe(1);
    expect(refused.stdout).toContain("A Super Admin already exists");
    expect(refused.stdout).toContain("admin@test.local");

    expect(run("remove", "--yes").status).toBe(0);
    expect((await signInAs("admin@test.local", "Admin#Pass2026")).success).toBe(false);

    expect(
      run("create", "--email", "owner@test.local", "--password", "Owner#Pass2026").status,
    ).toBe(0);
    expect(run("list").stdout).toContain("Super Admin: owner@test.local");
    jar.clear();
    const login = await signInAs("owner@test.local", "Owner#Pass2026");
    expect(login.success && login.data.mustChangePassword).toBe(false);
    const { getActor } = await import("@/server/session");
    expect((await getActor())?.user.role.isSuperAdmin).toBe(true);
  }, 60_000);
});

describe("dashboard", () => {
  it("summarises users, roles, branches and recent audit activity", async () => {
    const { getAdminSummary } = await import("@/server/services/dashboard");
    const summary = await getAdminSummary();
    expect(summary.users.total).toBeGreaterThanOrEqual(2);
    expect(summary.branches.total).toBeGreaterThanOrEqual(1);
    expect(summary.activity.length).toBeGreaterThan(0);
    const times = summary.activity.map((a) => a.createdAt);
    expect([...times].sort().reverse()).toEqual(times); // newest first
    expect(summary.activity.some((a) => a.summary?.includes("Starting sequence"))).toBe(true);
  });
});

describe("speed", () => {
  it("resolves the signed-in actor (user, role and branch) from the session", async () => {
    await signInAs("owner@test.local", "Owner#Pass2026");
    const { getActor } = await import("@/server/session");
    const actor = await getActor();
    expect(actor?.user.email).toBe("owner@test.local");
    expect(actor?.user.role.isSuperAdmin).toBe(true);
    expect(actor?.user.branch.name).toBe("SHRI PADHMAM INDUSTRIES - PDY");
    expect(actor?.permissions.size).toBeGreaterThan(0);
    // An unknown or expired session is signed out.
    jar.set([...jar.keys()][0]!, "not-a-real-token");
    expect(await getActor()).toBeNull();
  });

  it("runs the database set-up once per schema version, not on every start", async () => {
    const { db, resetDbForTests } = await import("@/server/db");
    const col = await db();
    const mongo = (await import("@/server/db")).dbName();
    expect(mongo).toBe("erp_test");
    // The set-up recorded its version…
    const meta = (await col
      .master("uoms")
      .db.collection("_meta")
      .findOne({ _id: "schema" as never })) as { version: number } | null;
    expect(meta?.version).toBeGreaterThanOrEqual(1);
    // …so a restarted server skips it: an old-style record is left alone instead of being migrated.
    await col
      .master("customers")
      .insertOne({ id: "CUSFAST", name: "Fast start", billing: "old text", active: true } as never);
    const itemsBefore = await col.master("items").countDocuments();
    await resetDbForTests();
    const again = await db();
    expect(
      ((await again.master("customers").findOne({ id: "CUSFAST" })) as Record<string, unknown>)
        .billing,
    ).toBe("old text");
    expect(await again.master("items").countDocuments()).toBe(itemsBefore); // nothing seeded twice
    await again.master("customers").deleteOne({ id: "CUSFAST" });
  });
});
