"use client";

import { BuildingIcon, CheckIcon, ChevronDownIcon, SettingsIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ROUTES } from "@/constants/routes";
import { selectBranchAction } from "@/features/branches/actions";
import { cn } from "@/lib/utils";
import { useBranchStore } from "@/stores/branch-store";

export interface BranchMenuItem {
  readonly publicId: string;
  readonly code: string;
  readonly name: string;
  readonly city: string | null;
  readonly active: boolean;
}

interface BranchMenuProps {
  branches: readonly BranchMenuItem[];
  currentPublicId: string;
}

export function BranchMenu({ branches, currentPublicId }: BranchMenuProps) {
  const selectedName = useBranchStore((s) => s.branch);
  const setBranch = useBranchStore((s) => s.setBranch);
  const router = useRouter();
  const [, startTransition] = useTransition();
  /** Switch branch: screens update at once, then the server reloads branch-specific lists. */
  const choose = (b: BranchMenuItem) => {
    const previous = selectedName;
    setBranch(b.name);
    startTransition(async () => {
      const result = await selectBranchAction({ publicId: b.publicId });
      if (!result.success) {
        setBranch(previous);
        toast.error(result.message);
        return;
      }
      router.refresh();
    });
  };
  const selected =
    branches.find((b) => b.name === selectedName) ??
    branches.find((b) => b.publicId === currentPublicId) ??
    branches[0];

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label="Select branch"
          className="user-chip focus-visible:ring-sidebar-accent-foreground/40 flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-[color:var(--hdr-fg)] transition-colors focus-visible:ring-2 focus-visible:outline-none"
        >
          <span className="bg-primary text-primary-foreground flex size-5 shrink-0 items-center justify-center rounded-full">
            <BuildingIcon className="size-3" aria-hidden="true" />
          </span>
          <span className="hidden min-w-0 text-left sm:block">
            <span className="block max-w-36 truncate text-sm font-medium tracking-tight text-[color:var(--hdr-fg)]">
              {selected?.name ?? "Select branch"}
            </span>
          </span>
          <ChevronDownIcon
            className="size-4 shrink-0 text-[color:var(--hdr-fg)] opacity-70"
            aria-hidden="true"
          />
        </button>
      </DropdownMenuTrigger>

      <DropdownMenuContent className="w-72" align="end">
        <DropdownMenuLabel className="text-muted-foreground text-xs font-semibold tracking-wide uppercase">
          Branches ({branches.length})
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <div className="max-h-72 overflow-y-auto">
          {branches.map((b) => {
            const isSelected = b.publicId === selected?.publicId;
            return (
              <DropdownMenuItem
                key={b.publicId}
                disabled={!b.active}
                onSelect={() => choose(b)}
                className="gap-3 py-2"
              >
                <span
                  className={cn(
                    "bg-muted text-muted-foreground flex size-8 shrink-0 items-center justify-center rounded-md text-[0.65rem] font-semibold",
                    isSelected && "bg-primary text-primary-foreground",
                  )}
                >
                  {b.code}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{b.name}</span>
                  <span className="text-muted-foreground block truncate text-xs">
                    {b.active ? (b.city ?? "—") : "Inactive"}
                  </span>
                </span>
                {isSelected ? (
                  <CheckIcon className="text-primary size-4 shrink-0" aria-hidden="true" />
                ) : null}
              </DropdownMenuItem>
            );
          })}
        </div>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href={ROUTES.BRANCHES}>
            <SettingsIcon />
            Manage branches
          </Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
