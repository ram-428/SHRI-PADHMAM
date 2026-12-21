"use client";

import { ChevronDownIcon, ChevronRightIcon } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";

import { LeafIcon, sectionIcon } from "@/components/layout/nav-icons";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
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
  const router = useRouter();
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
            onNavigate={(href) => router.push(href)}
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
  onNavigate,
}: {
  group: NavGroup;
  active: boolean;
  pathname: string;
  all: readonly string[];
  onNavigate: (href: string) => void;
}) {
  const sections = sectionsOf(group.children);
  const currentSection =
    sections.find(
      (sec) => sec.section && sec.leaves.some((leaf) => matches(pathname, leaf.href, all)),
    )?.section ?? null;
  // One titled section is expanded at a time, inside this same dropdown (accordion style).
  const [expanded, setExpanded] = useState<string | null>(currentSection);

  return (
    <DropdownMenu onOpenChange={(open) => open && setExpanded(currentSection)}>
      <DropdownMenuTrigger className={cn(BASE, active ? ACTIVE : IDLE)}>
        {group.label}
        <ChevronDownIcon className="size-3.5 opacity-80" aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="max-h-[75vh] min-w-64 overflow-y-auto">
        {sections.map(({ section, leaves }) => {
          const leafItems = (indent: boolean) =>
            leaves.map((leaf) => (
              <DropdownMenuItem
                key={leaf.href}
                onSelect={() => onNavigate(leaf.href)}
                className={cn(
                  indent && "pl-7",
                  matches(pathname, leaf.href, all) && "text-primary font-semibold",
                )}
              >
                <LeafIcon leaf={leaf} className="size-4" />
                {leaf.label}
              </DropdownMenuItem>
            ));
          if (!section) return leafItems(false);
          const isOpen = expanded === section;
          const SectionIcon = sectionIcon(section);
          return (
            <div key={section}>
              <DropdownMenuItem
                aria-expanded={isOpen}
                // Keep the dropdown open; just expand or collapse this section.
                onSelect={(event) => {
                  event.preventDefault();
                  setExpanded(isOpen ? null : section);
                }}
                className={cn("font-semibold", section === currentSection && "text-primary")}
              >
                <ChevronRightIcon
                  className={cn("size-4 transition-transform", isOpen && "rotate-90")}
                  aria-hidden="true"
                />
                <SectionIcon className="size-4 shrink-0" aria-hidden="true" />
                {section}
              </DropdownMenuItem>
              {isOpen ? leafItems(true) : null}
            </div>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
