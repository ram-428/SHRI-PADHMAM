"use client";

import Link from "next/link";
import { useTransition } from "react";

import { BranchMenu, type BranchMenuItem } from "@/components/layout/branch-menu";
import { MobileNav } from "@/components/layout/mobile-nav";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { TopNav } from "@/components/layout/top-nav";
import { UserMenu } from "@/components/layout/user-menu";
import type { NavItem } from "@/constants/navigation";
import { ROUTES } from "@/constants/routes";
import { signOutAction } from "@/features/auth/actions";
import { NotificationBell } from "@/features/notifications/components/notification-bell";
import type { SessionUser } from "@/types/session";

interface AppHeaderProps {
  user: SessionUser;
  navItems: readonly NavItem[];
  companyName: string;
  logoUrl?: string | null;
  branches: readonly BranchMenuItem[];
  /** Branch currently selected (header choice or the user's own). */
  selectedBranchPublicId: string;
}

export function AppHeader({ user, navItems, companyName, logoUrl, branches, selectedBranchPublicId }: AppHeaderProps) {
  const [, startTransition] = useTransition();
  const handleSignOut = () => {
    startTransition(async () => {
      const result = await signOutAction({});
      if (!result.success) {
        return;
      }
      // A full load picks up the expired cookie. A client transition can keep
      // the cached dashboard and bounce straight back in production.
      window.location.assign(ROUTES.LOGIN);
    });
  };

  return (
    <header className="app-chrome-header sticky top-0 z-30 shrink-0 px-3 py-2 sm:px-4">
      <div className="flex min-h-12 items-center gap-3">
        <MobileNav items={navItems} companyName={companyName} logoUrl={logoUrl} />

        <Link
          href={ROUTES.DASHBOARD}
          aria-label="Dashboard"
          className="flex shrink-0 items-center gap-2.5 rounded-md focus-visible:ring-2 focus-visible:ring-white/50 focus-visible:outline-none"
        >
          <svg viewBox="0 0 40 40" className="size-9" role="img" aria-hidden="true">
            <rect width="40" height="40" rx="10" className="fill-primary" />
            <path
              d="M20 8 31 14v12L20 32 9 26V14z"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinejoin="round"
              className="text-primary-foreground"
            />
            <circle cx="20" cy="20" r="4" className="fill-primary-foreground" />
          </svg>
          <span className="hidden text-sm leading-tight font-bold tracking-wide text-[color:var(--hdr-fg)] uppercase sm:block">
            Shri
            <br />
            Padhmam
          </span>
        </Link>

        <TopNav items={navItems} />
        <div className="min-w-0 flex-1 lg:hidden" />

        <div className="flex shrink-0 items-center gap-2">
          <BranchMenu branches={branches} currentPublicId={selectedBranchPublicId} />
          <ThemeToggle className="text-[color:var(--hdr-fg)] hover:bg-[color:var(--hdr-hover)] hover:text-[color:var(--hdr-fg)]" />
          <NotificationBell className="text-[color:var(--hdr-fg)] hover:bg-[color:var(--hdr-hover)] hover:text-[color:var(--hdr-fg)]" />
          <UserMenu user={user} onSignOut={handleSignOut} />
        </div>
      </div>
    </header>
  );
}
