import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { TopNav } from "@/components/layout/top-nav";
import { NAVIGATION, visibleNavigation } from "@/constants/navigation";
import { PERMISSIONS, type PermissionKey } from "@/constants/permissions";

vi.mock("next/navigation", () => ({
  usePathname: () => "/dashboard",
  useRouter: () => ({ push: vi.fn() }),
}));

afterEach(cleanup);

describe("header menu permissions", () => {
  it("does not render Master Data or Customer Indent without those view permissions", () => {
    const granted: readonly PermissionKey[] = [
      PERMISSIONS.DASHBOARD.VIEW,
      PERMISSIONS.PROFILE.VIEW,
    ];
    render(
      <TopNav
        items={visibleNavigation(NAVIGATION, (permission) => granted.includes(permission))}
      />,
    );

    const nav = screen.getByRole("navigation", { name: "Main navigation" });
    expect(nav.textContent).toContain("Dashboard");
    expect(nav.textContent).not.toContain("Masters");
    expect(nav.textContent).not.toContain("Customer Indent");
    expect(nav.textContent).not.toContain("Purchase");
    expect(screen.queryByRole("button", { name: /Masters/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Customer Indent/ })).toBeNull();
  });

  it("renders Master Data and Customer Indent when those view permissions are granted", () => {
    const granted: readonly PermissionKey[] = [
      PERMISSIONS.MASTER.uoms.VIEW,
      PERMISSIONS.CUSTOMER_INDENT.VIEW,
    ];
    render(
      <TopNav
        items={visibleNavigation(NAVIGATION, (permission) => granted.includes(permission))}
      />,
    );

    expect(screen.getByRole("button", { name: /Masters/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Customer Indent/ })).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Dashboard" })).toBeNull();
  });
});
