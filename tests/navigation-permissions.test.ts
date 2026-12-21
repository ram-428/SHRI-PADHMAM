import { describe, expect, it } from "vitest";

import { NAVIGATION, navigationLeaves, visibleNavigation } from "@/constants/navigation";
import { PERMISSIONS, type PermissionKey } from "@/constants/permissions";

const labels = (permissions: readonly PermissionKey[] | "all") => {
  const can =
    permissions === "all"
      ? () => true
      : (permission: PermissionKey) => permissions.includes(permission);
  return visibleNavigation(NAVIGATION, can).map((item) => item.label);
};

describe("navigation permissions", () => {
  it("tags every menu item with the view permission that opens it", () => {
    expect(navigationLeaves(NAVIGATION).every((leaf) => leaf.permission)).toBe(true);
  });

  it("hides Master Data and Customer Indent when those view permissions are not granted", () => {
    const menu = labels([
      PERMISSIONS.DASHBOARD.VIEW,
      PERMISSIONS.PROFILE.VIEW,
      PERMISSIONS.SETTINGS.VIEW,
    ]);

    expect(menu).toEqual(["Dashboard", "Settings"]);
    expect(menu).not.toContain("Masters");
    expect(menu).not.toContain("Customer Indent");
    expect(menu).not.toContain("Purchase");
    expect(menu).not.toContain("Administration");
  });

  it("shows Master Data and Customer Indent only when their view permissions are granted", () => {
    expect(labels([PERMISSIONS.MASTER.uoms.VIEW])).toEqual(["Masters"]);
    expect(labels([PERMISSIONS.COMPANY.VIEW])).toEqual(["Settings"]);
    expect(labels([PERMISSIONS.CUSTOMER_INDENT.VIEW])).toEqual(["Customer Indent"]);
    expect(labels([PERMISSIONS.PURCHASE_ORDER.VIEW])).toEqual(["Purchase"]);
  });

  it("keeps only the administration and settings items the role can view", () => {
    const granted: readonly PermissionKey[] = [PERMISSIONS.USERS.VIEW, PERMISSIONS.PROFILE.VIEW];
    const menu = visibleNavigation(NAVIGATION, (permission) => granted.includes(permission));
    const administration = menu.find(
      (item) => item.kind === "group" && item.label === "Administration",
    );
    const settings = menu.find((item) => item.kind === "group" && item.label === "Settings");

    expect(
      administration?.kind === "group" && administration.children.map((child) => child.label),
    ).toEqual(["Users"]);
    expect(settings?.kind === "group" && settings.children.map((child) => child.label)).toEqual([
      "Profile",
    ]);
  });

  it("shows the full menu when every permission is allowed", () => {
    expect(labels("all")).toEqual(NAVIGATION.map((item) => item.label));
  });
});
