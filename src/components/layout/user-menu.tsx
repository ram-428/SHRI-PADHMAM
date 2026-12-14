"use client";

import { LogOutIcon, ShieldIcon, UserIcon } from "lucide-react";
import Link from "next/link";

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ROUTES } from "@/constants/routes";
import type { SessionUser } from "@/types/session";
import { formatFullName, getInitials } from "@/utils/format";

interface UserMenuProps {
  user: SessionUser;
  onSignOut?: () => void;
}

export function UserMenu({ user, onSignOut }: UserMenuProps) {
  const fullName = formatFullName(user.firstName, user.lastName);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        {/* Just the avatar: name, email and role are inside the menu it opens. */}
        <button
          type="button"
          className="focus-visible:ring-sidebar-accent-foreground/40 flex shrink-0 cursor-pointer rounded-full transition-opacity hover:opacity-85 focus-visible:ring-2 focus-visible:outline-none"
          aria-label="Open user menu"
        >
          <Avatar className="size-9">
            {user.avatarUrl ? <AvatarImage src={user.avatarUrl} alt={fullName} /> : null}
            <AvatarFallback className="bg-[#2f6fe0] text-xs font-semibold text-white">
              {getInitials(user.firstName, user.lastName)}
            </AvatarFallback>
          </Avatar>
        </button>
      </DropdownMenuTrigger>

      <DropdownMenuContent className="w-60" align="end">
        <DropdownMenuLabel>
          <span className="text-foreground block truncate text-sm font-medium">{fullName}</span>
          <span className="text-muted-foreground block truncate text-xs font-normal">
            {user.email}
          </span>
          <span className="text-muted-foreground mt-1 block truncate text-xs font-normal">
            {user.branch.name} · {user.role.name}
          </span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href={ROUTES.PROFILE}>
            <UserIcon />
            My profile
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href={ROUTES.SETTINGS_SECURITY}>
            <ShieldIcon />
            Security
          </Link>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" onSelect={onSignOut} disabled={!onSignOut}>
          <LogOutIcon />
          Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
