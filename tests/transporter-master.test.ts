// @vitest-environment node
import { MongoMemoryServer } from "mongodb-memory-server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

/** Transporter Master: real actions against an in-memory MongoDB. */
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
  process.env.MONGODB_DB = "erp_transporter_test";
  process.env.ADMIN_EMAIL = "admin@test.local";
  process.env.ADMIN_PASSWORD = "Admin#Pass2026";
}, 120_000);

afterAll(async () => {
  const { resetDbForTests } = await import("@/server/db");
  await resetDbForTests();
  await mongo?.stop();
});

const errorOf = (r: {
  success: boolean;
  errors?: readonly { message: string }[];
  message?: string;
}) => (r.success ? null : (r.errors?.[0]?.message ?? r.message));

describe("transporter master", () => {
  const values = { name: "Sri Balaji Transport", truckNo: "TN 22 AB 4567", driverName: "Kumar", driverMobile: "9000000002" };

  it("validates, saves as Active and deletes", async () => {
    const { signInAction } = await import("@/features/auth/actions");
    expect((await signInAction({ email: "admin@test.local", password: "Admin#Pass2026" })).success).toBe(true);
    const { saveMasterAction, deleteMasterAction } = await import("@/features/masters/actions");
    const { listMaster } = await import("@/server/services/masters");
    const save = (over: Partial<typeof values> = {}) =>
      saveMasterAction({ slug: "transporters", id: null, active: true, values: { ...values, ...over } });

    expect(errorOf(await save({ driverName: "" }))).toContain("Driver Name is required");
    expect(errorOf(await save({ driverMobile: "12345" }))).toContain("exactly 10 digits");
    expect(errorOf(await save())).toBeNull();
    expect(errorOf(await save())).toContain("already exist");

    const [row] = await listMaster("transporters", "HO");
    expect(row).toMatchObject({ ...values, id: "TRN0001" });
    expect(row!.active).not.toBe(false);
    expect(errorOf(await deleteMasterAction({ slug: "transporters", id: row!.id }))).toBeNull();
    expect(await listMaster("transporters", "HO")).toHaveLength(0);
  });
});
