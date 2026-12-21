// @vitest-environment node
import { MongoMemoryServer } from "mongodb-memory-server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { NAVIGATION, visibleNavigation } from "@/constants/navigation";
import {
  ALL_PERMISSION_KEYS,
  PERMISSION_CATALOG,
  PERMISSIONS,
  masterPermission,
  type PermissionKey,
} from "@/constants/permissions";
import { MASTER_SLUGS } from "@/features/masters/definitions";
import type { ActorContext } from "@/types/session";

/** Each master has its own permission, so a role can be given one master and not the others. */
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
  process.env.MONGODB_DB = "erp_master_permissions_test";
  process.env.ADMIN_EMAIL = "admin@test.local";
  process.env.ADMIN_PASSWORD = "Admin#Pass2026";
}, 120_000);

afterAll(async () => {
  const { resetDbForTests } = await import("@/server/db");
  await resetDbForTests();
  await mongo?.stop();
});

describe("permission catalog", () => {
  it("has a separate set of permissions for every master, and no shared Master Data one", () => {
    const modules = new Set(PERMISSION_CATALOG.map((d) => d.module as string));
    expect(modules.has("masters")).toBe(false);
    const separate = MASTER_SLUGS.filter((slug) => slug !== "branches" && slug !== "companies");
    for (const slug of separate)
      expect(ALL_PERMISSION_KEYS).toContain(masterPermission(slug, "view"));
    expect(ALL_PERMISSION_KEYS).toContain(PERMISSIONS.MASTER["number-settings"].EDIT);
    // The Branch master follows the Branches permission.
    expect(masterPermission("branches", "view")).toBe(PERMISSIONS.BRANCHES.VIEW);
    // Company Profile lives under Settings, and is never created or deleted.
    expect(masterPermission("companies", "view")).toBe(PERMISSIONS.COMPANY.VIEW);
    expect(masterPermission("companies", "edit")).toBe(PERMISSIONS.COMPANY.EDIT);
    expect(ALL_PERMISSION_KEYS).not.toContain(masterPermission("companies", "create"));
    expect(ALL_PERMISSION_KEYS).not.toContain("master_companies:view");
    expect(ALL_PERMISSION_KEYS).not.toContain(masterPermission("number-settings", "delete"));
  });

  it("shows only the masters a role can view in the menu", () => {
    const granted: readonly PermissionKey[] = [PERMISSIONS.MASTER.uoms.VIEW];
    const menu = visibleNavigation(NAVIGATION, (p) => granted.includes(p));
    const masters = menu.find((i) => i.kind === "group" && i.label === "Masters");
    expect(masters?.kind === "group" && masters.children.map((c) => c.label)).toEqual([
      "Unit of Measure Master",
    ]);
  });
});

describe("master access", () => {
  const limited = (actor: ActorContext, keys: readonly PermissionKey[]): ActorContext => ({
    ...actor,
    user: { ...actor.user, role: { ...actor.user.role, isSuperAdmin: false } },
    permissions: new Set(keys),
  });
  const uom = { name: "Test Unit", symbol: "TU", decimals: "3" };

  it("lets a role change only the masters it was given", async () => {
    const { signInAction } = await import("@/features/auth/actions");
    const { getActor } = await import("@/server/session");
    const { saveMaster, deleteMaster, listMaster } = await import("@/server/services/masters");
    expect(
      (await signInAction({ email: "admin@test.local", password: "Admin#Pass2026" })).success,
    ).toBe(true);
    const admin = (await getActor())!;

    const uomsOnly = limited(admin, [
      PERMISSIONS.MASTER.uoms.VIEW,
      PERMISSIONS.MASTER.uoms.CREATE,
      PERMISSIONS.MASTER.uoms.EDIT,
    ]);
    const saved = await saveMaster(uomsOnly, { slug: "uoms", id: null, active: true, values: uom });
    expect((await listMaster("uoms", "HO")).some((r) => r.id === saved.id)).toBe(true);

    // Another master, and deleting without the delete permission, are refused.
    await expect(
      saveMaster(uomsOnly, { slug: "suppliers", id: null, active: true, values: {} }),
    ).rejects.toThrow(/permission/i);
    await expect(deleteMaster(uomsOnly, "uoms", saved.id)).rejects.toThrow(/permission/i);
    await expect(
      saveMaster(limited(admin, [PERMISSIONS.MASTER.items.EDIT]), {
        slug: "uoms",
        id: saved.id,
        active: true,
        values: uom,
      }),
    ).rejects.toThrow(/permission/i);

    const withDelete = limited(admin, [PERMISSIONS.MASTER.uoms.DELETE]);
    await deleteMaster(withDelete, "uoms", saved.id);
    expect((await listMaster("uoms", "HO")).some((r) => r.id === saved.id)).toBe(false);
  }, 60_000);

  it("gives a role that had the old Master Data permission every master, once", async () => {
    const { db } = await import("@/server/db");
    const { migrateMasterPermissions } = await import("@/server/seed");
    const col = await db();
    const now = new Date();
    await col.roles.insertOne({
      publicId: "role_legacy00001",
      slug: "legacy",
      name: "Legacy",
      description: null,
      isSystem: false,
      isSuperAdmin: false,
      status: "ACTIVE",
      permissions: ["dashboard:view", "masters:view", "masters:edit"],
      createdAt: now,
      updatedAt: now,
    });
    await migrateMasterPermissions(col);
    await migrateMasterPermissions(col); // running again changes nothing
    const role = (await col.roles.findOne({ publicId: "role_legacy00001" }))!;
    expect(role.permissions.some((k) => k.startsWith("masters:"))).toBe(false);
    expect(role.permissions).toContain("dashboard:view");
    expect(role.permissions).toContain(PERMISSIONS.MASTER.items.VIEW);
    expect(role.permissions).toContain(PERMISSIONS.MASTER.suppliers.EDIT);
    expect(role.permissions).not.toContain(PERMISSIONS.MASTER.items.CREATE);
    expect(role.permissions).not.toContain(PERMISSIONS.MASTER.items.DELETE);
    expect(new Set(role.permissions).size).toBe(role.permissions.length);
  });
});
