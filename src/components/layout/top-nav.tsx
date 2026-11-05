"use client";

import { ChevronDownIcon } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";

import { LeafIcon } from "@/components/layout/nav-icons";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import type { NavGroup, NavItem, NavLeaf } from "@/constants/navigation";
import { cn } from "@/lib/utils";

const BASE =
  "flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold whitespace-nowrap text-[color:var(--hdr-fg)] transition-colors outline-none hover:bg-[color:var(--hdr-hover)] hover:text-[color:var(--hdr-fg)] focus-visible:ring-2 focus-visible:ring-white/50";
const ACTIVE = "bg-sidebar-active text-sidebar-active-foreground hover:bg-sidebar-active";

function within(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** A link is active only when no other, more specific link also matches (e.g. /purchase-planning vs /purchase-planning/indents). */
function matches(pathname: string, href: string, all: readonly string[]) {
  return within(pathname, href) && !all.some((other) => other.length > href.length && within(pathname, other));
}

/** Horizontal navigation for the app header; groups open as dropdown menus. */
export function TopNav({ items }: { items: readonly NavItem[] }) {
  const pathname = usePathname();
  const router = useRouter();
  const all = items.flatMap((item) => (item.kind === "link" ? [item.href] : item.children.map((c) => c.href)));

  return (
    <nav aria-label="Main navigation" className="hidden min-w-0 flex-1 items-center gap-1 overflow-x-auto lg:flex nav-scroll">
      {items.map((item) =>
        item.kind === "link" ? (
          <Link key={item.href} href={item.href} className={cn(BASE, matches(pathname, item.href, all) && ACTIVE)} aria-current={matches(pathname, item.href, all) ? "page" : undefined}>
            {item.label}
          </Link>
        ) : (
          <GroupMenu key={item.id} group={item} active={item.children.some((c) => matches(pathname, c.href, all))} pathname={pathname} all={all} onNavigate={(href) => router.push(href)} />
        ),
      )}
    </nav>
  );
}

function GroupMenu({ group, active, pathname, all, onNavigate }: { group: NavGroup; active: boolean; pathname: string; all: readonly string[]; onNavigate: (href: string) => void }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className={cn(BASE, active && ACTIVE, "data-[state=open]:bg-[color:var(--hdr-hover)]")}>
        {group.label}
        <ChevronDownIcon className="size-3.5 opacity-80" aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="min-w-52">
        {group.children.map((leaf: NavLeaf) => {
          return (
            <DropdownMenuItem key={leaf.href} onSelect={() => onNavigate(leaf.href)} className={cn(matches(pathname, leaf.href, all) && "text-primary font-semibold")}>
              <LeafIcon leaf={leaf} className="size-4" />
              {leaf.label}
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
