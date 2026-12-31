// @vitest-environment node
import { MongoMemoryServer } from "mongodb-memory-server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

/** Contractor Master: real actions against an in-memory MongoDB. */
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
  process.env.MONGODB_DB = "erp_contractor_test";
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

describe("contractor master", () => {
  const values = {
    name: "ABC Engineering Works", gst: "33aaaaa0000a1z5", jobWork: "Cutting and Machining", contactPerson: "Mr. Ravi Kumar",
    phone: "9876543210", email: "ravi@abc.test", address1: "12 Industrial Estate", address2: "", city: "Puducherry",
    district: "", state: "Puducherry", pincode: "605001", country: "India", remarks: "",
  };

  it("validates, generates the code, keeps Active/Inactive and deletes", async () => {
    const { signInAction } = await import("@/features/auth/actions");
    expect((await signInAction({ email: "admin@test.local", password: "Admin#Pass2026" })).success).toBe(true);
    const { saveMasterAction, deleteMasterAction } = await import("@/features/masters/actions");
    const { listMaster } = await import("@/server/services/masters");
    const save = (over: Partial<typeof values> = {}, active = true) =>
      saveMasterAction({ slug: "contractors", id: null, active, values: { ...values, ...over } });

    expect(errorOf(await save({ name: "" }))).toContain("Contractor Name is required");
    expect(errorOf(await save({ address1: "" }))).toContain("Address – Line 1 is required");
    expect(errorOf(await save({ city: "" }))).toContain("City / Town is required");
    expect(errorOf(await save({ state: "" }))).toContain("State / Union Territory is required");
    expect(errorOf(await save({ pincode: "12" }))).toContain("PIN Code");
    expect(errorOf(await save({ phone: "12345" }))).toContain("exactly 10 digits");
    expect(errorOf(await save({ email: "nope" }))).toContain("valid email");
    expect(errorOf(await save({ gst: "BAD-GST" }))).toContain("GSTIN");

    // Contact details, GST and job work are optional.
    expect(errorOf(await save({ gst: "", contactPerson: "", phone: "", email: "", jobWork: "" }))).toBeNull();
    expect(errorOf(await save({ name: "abc engineering works" }))).toContain("already exists");
    expect(errorOf(await save({ name: "Apex Processing", jobWork: "Anything Typed In" }, false))).toBeNull();

    const rows = (await listMaster("contractors", "HO")).sort((a, b) => a.id.localeCompare(b.id));
    expect(rows.map((r) => r.id)).toEqual(["CON0001", "CON0002"]);
    expect(rows[0]).toMatchObject({ name: "ABC Engineering Works", state: "Puducherry" });
    expect(rows[1]).toMatchObject({ jobWork: "Anything Typed In", active: false });

    // GST is stored in capitals.
    expect(errorOf(await save({ name: "Gamma Works" }))).toBeNull();
    expect((await listMaster("contractors", "HO")).find((r) => r.name === "Gamma Works")!.gst).toBe("33AAAAA0000A1Z5");

    expect(errorOf(await deleteMasterAction({ slug: "contractors", id: "CON0001" }))).toBeNull();
    expect((await listMaster("contractors", "HO")).map((r) => r.id)).not.toContain("CON0001");
  });
});
