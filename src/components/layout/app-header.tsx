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
    <header className="app-chrome-header sticky top-0 z-30 shrink-0 px-3 pt-2.5 pb-3 sm:px-4">
      {/* Equal side columns keep the menu pill in the middle of the page. */}
      <div className="flex min-h-14 items-center justify-between gap-3 lg:grid lg:grid-cols-[minmax(max-content,1fr)_minmax(0,auto)_minmax(max-content,1fr)]">
        {/* The logo sits in from the edge; further on screens wide enough to keep the whole menu visible. */}
        <div className="flex items-center gap-3 lg:pl-4 xl:pl-23">
          <MobileNav items={navItems} companyName={companyName} logoUrl={logoUrl ?? BRAND_LOGO} />

          <Link
            href={ROUTES.DASHBOARD}
            aria-label="Dashboard"
            className="flex shrink-0 items-center gap-2.5 rounded-md focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:outline-none"
          >
            {/* Transparent logo; in dark mode it sits on a white tile so the navy letters stay readable. */}
            <span className="flex size-14 shrink-0 items-center justify-center dark:rounded-xl dark:bg-white dark:p-1">
              <Image src={BRAND_LOGO} alt={BRAND_NAME} width={112} height={112} className="size-full object-contain" priority />
            </span>
          </Link>
        </div>

        <TopNav items={navItems} />

        <div className="flex shrink-0 items-center gap-2 justify-self-end">
          <BranchMenu branches={branches} currentPublicId={selectedBranchPublicId} />
          <ThemeToggle className="text-[color:var(--hdr-fg)] hover:bg-[color:var(--hdr-hover)] hover:text-[color:var(--hdr-fg)]" />
          <NotificationBell className="text-[color:var(--hdr-fg)] hover:bg-[color:var(--hdr-hover)] hover:text-[color:var(--hdr-fg)]" />
          <UserMenu user={user} onSignOut={handleSignOut} />
        </div>
      </div>
    </header>
  );
}
