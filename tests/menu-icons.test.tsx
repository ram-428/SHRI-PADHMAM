import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { TopNav } from "@/components/layout/top-nav";
import { NAVIGATION } from "@/constants/navigation";

vi.mock("next/navigation", () => ({ usePathname: () => "/dashboard", useRouter: () => ({ push: vi.fn() }) }));
afterEach(cleanup);

const hasIcon = (el: HTMLElement) => el.querySelector("svg") !== null;

describe("menu icons", () => {
  it("the header shows menu names only; dropdowns keep just their arrow", () => {
    render(<TopNav items={NAVIGATION} />);
    const nav = screen.getByRole("navigation", { name: "Main navigation" });
    const links = within(nav).getAllByRole("link");
    const dropdowns = within(nav).getAllByRole("button");
    expect(links.length + dropdowns.length).toBe(NAVIGATION.length);
    expect(links.filter(hasIcon).map((t) => t.textContent)).toEqual([]);
    for (const dropdown of dropdowns) expect(dropdown.querySelectorAll("svg").length).toBe(1);
  });

  it("every item inside every dropdown shows an icon, including section headings", () => {
    const missing: string[] = [];
    for (const item of NAVIGATION) {
      if (item.kind !== "group") continue;
      render(<TopNav items={[item]} />);
      fireEvent.keyDown(screen.getByRole("button", { name: new RegExp(item.label) }), { key: "Enter" });
      const seen = new Set<string>();
      const check = () =>
        screen.getAllByRole("menuitem").forEach((entry) => {
          seen.add(entry.textContent ?? "");
          if (!hasIcon(entry)) missing.push(`${item.label} › ${entry.textContent}`);
        });
      check(); // top level of the dropdown
      // The menu shows one titled section at a time: open each in turn.
      for (const section of new Set(item.children.map((c) => c.section).filter(Boolean) as string[])) {
        fireEvent.click(screen.getByRole("menuitem", { name: new RegExp(section.replace("&", "\\&")) }));
        check();
      }
      for (const child of item.children) expect(seen.has(child.label), `${item.label} › ${child.label} is in the menu`).toBe(true);
      cleanup();
    }
    expect(missing).toEqual([]);
  });
});
