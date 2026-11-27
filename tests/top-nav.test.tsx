import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { TopNav } from "@/components/layout/top-nav";
import type { NavItem } from "@/constants/navigation";

vi.mock("next/navigation", () => ({ usePathname: () => "/dashboard", useRouter: () => ({ push: vi.fn() }) }));

const items: NavItem[] = [
  {
    kind: "group",
    id: "erp-masters",
    label: "Masters",
    icon: "masters",
    children: [
      { kind: "link", label: "Company Master", href: "/master/companies", icon: "costing-list", section: "Organization & Administration" },
      { kind: "link", label: "Branch Master", href: "/master/branches", icon: "costing-list" },
      { kind: "link", label: "Item Master", href: "/master/items", icon: "costing-list", section: "Purchasing & Inventory" },
    ],
  },
];

describe("Masters menu", () => {
  afterEach(cleanup);

  it("expands a section inside the same dropdown", () => {
    render(<TopNav items={items} />);
    fireEvent.keyDown(screen.getByRole("button", { name: /Masters/ }), { key: "Enter" });
    expect(screen.queryByRole("menuitem", { name: "Company Master" })).toBeNull();

    fireEvent.click(screen.getByRole("menuitem", { name: /Organization & Administration/ }));
    expect(screen.getByRole("menuitem", { name: "Company Master" })).toBeTruthy();
    expect(screen.getByRole("menuitem", { name: "Branch Master" })).toBeTruthy();
    expect(screen.getByRole("menu")).toBeTruthy(); // the dropdown stayed open

    fireEvent.click(screen.getByRole("menuitem", { name: /Purchasing & Inventory/ }));
    expect(screen.getByRole("menuitem", { name: "Item Master" })).toBeTruthy();
    expect(screen.queryByRole("menuitem", { name: "Company Master" })).toBeNull(); // one section at a time
  });
});
