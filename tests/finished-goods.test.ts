// @vitest-environment node
import { MongoMemoryServer } from "mongodb-memory-server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { isBomParent, isFinishedGoods } from "@/features/masters/definitions";

/** A company may call its finished-goods item category "Product". */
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
vi.mock("nodemailer", () => ({
  default: { createTransport: () => ({ sendMail: async () => ({ messageId: "test" }) }) },
}));

let mongo: MongoMemoryServer;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  process.env.MONGODB_URI = mongo.getUri();
  process.env.MONGODB_DB = "erp_fg_test";
  process.env.ADMIN_EMAIL = "admin@test.local";
  process.env.ADMIN_PASSWORD = "Admin#Pass2026";
}, 120_000);

afterAll(async () => {
  const { resetDbForTests } = await import("@/server/db");
  await resetDbForTests();
  await mongo?.stop();
});

describe("finished goods", () => {
  it("is recognised by either category name", () => {
    expect(["Finished Goods", "Finished Products", "Product", " product "].map(isFinishedGoods)).toEqual([
      true,
      true,
      true,
      true,
    ]);
    expect(["Semi-Finished Goods", "Raw Material", ""].map(isFinishedGoods)).toEqual([false, false, false]);
    expect(isBomParent("Product", "Finished Goods")).toBe(true);
    expect(isBomParent("Product", "Semi-Finished Goods")).toBe(false);
    expect(isBomParent("Semi-Finished Goods", "Semi-Finished Goods")).toBe(true);
  });

  it("offers \"Product\" items on the customer indent and keeps their MRP", async () => {
    const { signInAction } = await import("@/features/auth/actions");
    const { saveMasterAction } = await import("@/features/masters/actions");
    const { saveIndentAction } = await import("@/features/customer-indent/actions");
    const { getEntryContext } = await import("@/server/services/customer-indents");
    const { listMaster, getLookups } = await import("@/server/services/masters");
    const { getActor } = await import("@/server/session");
    expect((await signInAction({ email: "admin@test.local", password: "Admin#Pass2026" })).success).toBe(true);

    const save = async (slug: "item-categories" | "items", values: Record<string, string>) => {
      const result = await saveMasterAction({ slug, id: null, active: true, values });
      expect(result.success ? null : (result.errors[0]?.message ?? result.message)).toBeNull();
    };
    await save("item-categories", { name: "Product", qcCharacteristics: "Yes" });
    const uom = (await getLookups("HO")).uoms[0]!.symbol;
    await save("items", { type: "Product", name: "Floor Cleaner 1L", uom, mrp: "260" });

    const item = (await listMaster("items", "HO")).find((i) => i.name === "Floor Cleaner 1L")!;
    expect(item.mrp).toBe("260");
    const context = await getEntryContext((await getActor())!);
    expect(context.skus.find((s) => s.id === item.id)).toEqual({ id: item.id, name: "Floor Cleaner 1L", uom });
    const indent = await saveIndentAction({
      publicId: null,
      date: "2026-12-18",
      customer: context.customers[0]!.id,
      month: "2026-12",
      remarks: "",
      rows: [{ sku: item.id, past: 0, firm: 8, f1: 0, f2: 0, w: [2, 2, 2, 2] }],
      status: "Draft",
    });
    expect(indent.success).toBe(true);
  }, 60_000);
});
