// @vitest-environment node
import { MongoMemoryServer } from "mongodb-memory-server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import type { MasterDoc } from "@/server/models";
import type { ActorContext } from "@/types/session";

/** Each branch sees only its own masters and its own activity. */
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
  process.env.MONGODB_DB = "erp_branch_masters_test";
  process.env.ADMIN_EMAIL = "admin@test.local";
  process.env.ADMIN_PASSWORD = "Admin#Pass2026";
}, 120_000);

afterAll(async () => {
  const { resetDbForTests } = await import("@/server/db");
  await resetDbForTests();
  await mongo?.stop();
});

describe("branch-specific data", () => {
  it("keeps masters, activity and branch deletion per branch", async () => {
    const { signInAction } = await import("@/features/auth/actions");
    const { selectBranchAction } = await import("@/features/branches/actions");
    const { getActor } = await import("@/server/session");
    const { db } = await import("@/server/db");
    const { deleteMaster, listMaster, saveMaster } = await import("@/server/services/masters");
    const { getAdminSummary } = await import("@/server/services/dashboard");
    const { getAssignmentOptions } = await import("@/server/services/users");
    const { assignMastersToBranches } = await import("@/server/masters-seed");
    expect(
      (await signInAction({ email: "admin@test.local", password: "Admin#Pass2026" })).success,
    ).toBe(true);
    const admin = (await getActor())!;

    const now = new Date();
    await (await db()).branches.insertOne({
      publicId: "brn_second0001",
      code: "BR2",
      name: "Second Unit",
      type: "BRANCH",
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
    } as never);

    // The Add User form: a Super Admin can pick any active branch; others only the one they work in.
    const everyone = (await getAssignmentOptions(admin)).branches.map((b) => b.code).sort();
    expect(everyone).toEqual(["BR2", "HO"]);
    const notSuper: ActorContext = {
      ...admin,
      user: { ...admin.user, role: { ...admin.user.role, isSuperAdmin: false } },
    };
    expect((await getAssignmentOptions(notSuper)).branches.map((b) => b.code)).toEqual(["HO"]);

    // Head Office has the sample masters; the second branch starts with none.
    expect((await listMaster("items", "HO")).length).toBeGreaterThan(0);
    expect(await listMaster("items", "BR2")).toEqual([]);
    const headUoms = await listMaster("uoms", "HO");

    // Working in the second branch: its own records, even with a name Head Office already uses.
    expect((await selectBranchAction({ publicId: "brn_second0001" })).success).toBe(true);
    const created = await saveMaster(admin, {
      slug: "uoms",
      id: null,
      active: true,
      values: { name: "Litre", symbol: "L", decimals: "3" },
    });
    expect((await listMaster("uoms", "BR2")).map((u) => u.id)).toEqual([created.id]);
    expect(await listMaster("uoms", "HO")).toHaveLength(headUoms.length); // Head Office is unchanged
    // Another branch's records can be neither opened, changed nor deleted from here: use a code
    // that exists in Head Office only (each branch numbers its own records).
    const headOnly = headUoms.find((u) => u.id !== created.id)!;
    await expect(
      saveMaster(admin, {
        slug: "uoms",
        id: headOnly.id,
        active: true,
        values: { name: "Edited", symbol: "ED", decimals: "3" },
      }),
    ).rejects.toThrow();
    await expect(deleteMaster(admin, "uoms", headOnly.id)).rejects.toThrow();
    expect((await listMaster("uoms", "HO")).find((u) => u.id === headOnly.id)?.name).toBe(
      headOnly.name,
    );

    // The dashboard's recent activity shows only the selected branch's.
    const second = await getAdminSummary({ publicId: "brn_second0001", code: "BR2" });
    const mark = `${created.id} · Litre`;
    expect(second.activity.some((a) => a.summary?.includes(mark))).toBe(true);
    const head = await getAdminSummary({ publicId: admin.user.branch.publicId, code: "HO" });
    expect(head.activity.some((a) => a.summary?.includes(mark))).toBe(false);

    // A branch that still has master records cannot be deleted.
    await expect(deleteMaster(admin, "branches", "BR2")).rejects.toThrow(/belong to this branch/);

    // Records saved before masters were kept per branch go to Head Office.
    const customers = (await db()).master("customers");
    await customers.insertOne({
      id: "CUS9999",
      name: "Legacy Customer",
      active: true,
      createdAt: now,
      updatedAt: now,
    } as MasterDoc);
    await assignMastersToBranches(await db());
    expect((await customers.findOne({ id: "CUS9999" }))?.branch).toBe("HO");
    expect((await listMaster("customers", "BR2")).some((c) => c.id === "CUS9999")).toBe(false);

    await selectBranchAction({ publicId: admin.user.branch.publicId });
  }, 60_000);
});
