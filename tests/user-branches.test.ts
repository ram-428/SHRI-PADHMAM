// @vitest-environment node
import { MongoMemoryServer } from "mongodb-memory-server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

/** Users with several branches: real actions against an in-memory MongoDB. */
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
  process.env.MONGODB_DB = "erp_branches_test";
  process.env.ADMIN_EMAIL = "admin@test.local";
  process.env.ADMIN_PASSWORD = "Admin#Pass2026";
}, 120_000);

afterAll(async () => {
  const { resetDbForTests } = await import("@/server/db");
  await resetDbForTests();
  await mongo?.stop();
});

describe("users with several branches", () => {
  it("shows every assigned branch in the header and lets the user switch to it", async () => {
    const { signInAction } = await import("@/features/auth/actions");
    expect((await signInAction({ email: "admin@test.local", password: "Admin#Pass2026" })).success).toBe(true);
    const { getActor, actorFor } = await import("@/server/session");
    const { createUser, listUsers } = await import("@/server/services/users");
    const { selectableBranches, mayUseBranch } = await import("@/server/branch-context");
    const { db } = await import("@/server/db");
    const col = await db();
    const admin = (await getActor())!;
    const home = admin.user.branch.publicId;
    const now = new Date();
    for (const [publicId, code] of [["brn_second00", "SP2"], ["brn_third000", "SP3"]] as const) {
      const base = (await col.branches.findOne({ publicId: home }))!;
      const { _id, ...copy } = base as typeof base & { _id?: unknown };
      void _id;
      await col.branches.insertOne({ ...copy, publicId, code, name: code, isHeadOffice: false, createdAt: now });
    }
    // A role that cannot view branches, so only assigned ones can be opened.
    const role = (await col.roles.find({ isSuperAdmin: false }).toArray()).find(
      (r) => !r.permissions.some((p) => String(p).startsWith("branches:")),
    )!;

    const created = await createUser(admin, {
      employeeCode: "EMP900",
      firstName: "Two",
      lastName: "Branches",
      email: "two@test.local",
      phone: "",
      joinDate: "",
      branchPublicId: home,
      extraBranchPublicIds: ["brn_second00"],
      rolePublicId: role.publicId,
    });
    const actor = (await actorFor((await col.users.findOne({ publicId: created.publicId }))!, null))!;
    expect((await selectableBranches(actor)).map((b) => b.publicId).sort()).toEqual([home, "brn_second00"].sort());
    expect(mayUseBranch(actor, "brn_second00")).toBe(true);
    expect(mayUseBranch(actor, "brn_third000")).toBe(false);

    const inSecond = await listUsers({}, "brn_second00");
    expect(inSecond.items.map((u) => u.email)).toEqual(["two@test.local"]);
    expect(inSecond.items[0]!.branches).toHaveLength(2);
  });
});
