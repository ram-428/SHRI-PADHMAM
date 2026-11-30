"use client";

import Image from "next/image";
import Link from "next/link";
import { useTransition } from "react";

import { BranchMenu, type BranchMenuItem } from "@/components/layout/branch-menu";
import { MobileNav } from "@/components/layout/mobile-nav";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { TopNav } from "@/components/layout/top-nav";
import { UserMenu } from "@/components/layout/user-menu";
import type { NavItem } from "@/constants/navigation";
import { BRAND_LOGO, BRAND_NAME } from "@/constants/brand";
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
        <MobileNav items={navItems} companyName={companyName} logoUrl={logoUrl ?? BRAND_LOGO} />

        <Link
          href={ROUTES.DASHBOARD}
          aria-label="Dashboard"
          className="flex shrink-0 items-center gap-2.5 rounded-md focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:outline-none"
        >
          {/* Transparent logo; in dark mode it sits on a white tile so the navy letters stay readable. */}
          <span className="flex size-12 shrink-0 items-center justify-center dark:rounded-xl dark:bg-white dark:p-1">
            <Image src={BRAND_LOGO} alt={BRAND_NAME} width={96} height={96} className="size-full object-contain" priority />
          </span>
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
