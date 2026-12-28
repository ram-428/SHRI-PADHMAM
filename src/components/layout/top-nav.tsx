"use client";

import { ChevronDownIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";


import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { NavGroup, NavItem, NavLeaf } from "@/constants/navigation";
import { cn } from "@/lib/utils";

// Names only; a line under the name marks the hovered, open, focused and current menu.
const BASE =
  "relative flex shrink-0 cursor-pointer appearance-none items-center gap-1.5 border-0 bg-transparent px-2 py-2.5 text-[0.8125rem] font-medium whitespace-nowrap transition-colors outline-none after:absolute after:inset-x-2 after:bottom-1 after:h-0.5 after:rounded-full after:bg-[linear-gradient(90deg,var(--hdr-line-from),var(--hdr-line-to))] after:transition-transform xl:px-4 xl:after:inset-x-4";
const IDLE =
  "text-[color:var(--hdr-fg)] after:scale-x-0 hover:text-[color:var(--hdr-active-fg)] hover:after:scale-x-100 focus-visible:text-[color:var(--hdr-active-fg)] focus-visible:after:scale-x-100 data-[state=open]:text-[color:var(--hdr-active-fg)] data-[state=open]:after:scale-x-100";
const ACTIVE = "font-semibold text-[color:var(--hdr-active-fg)] after:scale-x-100";

function within(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** A link is active only when no other, more specific link also matches (e.g. /purchase-planning vs /purchase-planning/indents). */
function matches(pathname: string, href: string, all: readonly string[]) {
  return (
    within(pathname, href) &&
    !all.some((other) => other.length > href.length && within(pathname, other))
  );
}

/** Horizontal navigation for the app header; groups open as dropdown menus. */
export function TopNav({ items }: { items: readonly NavItem[] }) {
  const pathname = usePathname();
  const all = items.flatMap((item) =>
    item.kind === "link" ? [item.href] : item.children.map((c) => c.href),
  );

  return (
    <nav
      aria-label="Main navigation"
      className="nav-scroll hidden max-w-full min-w-0 items-center gap-1 justify-self-start overflow-x-auto lg:flex"
    >
      {items.map((item) =>
        item.kind === "link" ? (
          <Link
            key={item.href}
            href={item.href}
            className={cn(BASE, matches(pathname, item.href, all) ? ACTIVE : IDLE)}
            aria-current={matches(pathname, item.href, all) ? "page" : undefined}
          >
            {item.label}
          </Link>
        ) : (
          <GroupMenu
            key={item.id}
            group={item}
            active={item.children.some((c) => matches(pathname, c.href, all))}
            pathname={pathname}
            all={all}
          />
        ),
      )}
    </nav>
  );
}

/** Splits a group's links into sections: a link with `section` starts a new one. */
function sectionsOf(leaves: readonly NavLeaf[]): { section: string | null; leaves: NavLeaf[] }[] {
  const out: { section: string | null; leaves: NavLeaf[] }[] = [];
  for (const leaf of leaves) {
    if (leaf.section || out.length === 0) out.push({ section: leaf.section ?? null, leaves: [] });
    out[out.length - 1]!.leaves.push(leaf);
  }
  return out;
}

function GroupMenu({
  group,
  active,
  pathname,
  all,
}: {
  group: NavGroup;
  active: boolean;
  pathname: string;
  all: readonly string[];
}) {
  const sections = sectionsOf(group.children);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger className={cn(BASE, active ? ACTIVE : IDLE)}>
        {group.label}
        <ChevronDownIcon className="size-3.5 opacity-80" aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="min-w-56">
        {sections.map(({ section, leaves }) => {
          const leafItems = leaves.map((leaf) => {
            const isActive = matches(pathname, leaf.href, all);
            return (
              <DropdownMenuItem key={leaf.href} asChild>
                <Link
                  href={leaf.href}
                  aria-current={isActive ? "page" : undefined}
                  className={cn(
                    "cursor-pointer",
                    isActive && "text-primary font-semibold",
                  )}
                >
                  {leaf.label}
                </Link>
              </DropdownMenuItem>
            );
          });

          if (!section) return leafItems;

          const isActiveSection = leaves.some((leaf) => matches(pathname, leaf.href, all));

          return (
            <DropdownMenuSub key={section}>
              <DropdownMenuSubTrigger
                className={cn("font-semibold", isActiveSection && "text-primary")}
              >
                {section}
              </DropdownMenuSubTrigger>
              <DropdownMenuSubContent className="min-w-56">
                {leafItems}
              </DropdownMenuSubContent>
            </DropdownMenuSub>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
