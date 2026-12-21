"use client";

import {
  BuildingIcon,
  CheckIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  MapPinIcon,
  SettingsIcon,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Spinner } from "@/components/ui/spinner";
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
  const [switchingTo, setSwitchingTo] = useState<string | null>(null);
  // The refresh keeps this client state; hide the loader once the server reports the new branch.
  if (switchingTo && currentPublicId === switchingTo) setSwitchingTo(null);
  /** Switch branch: show a page loader until the server reloads that branch's records. */
  const choose = (b: BranchMenuItem) => {
    if (b.publicId === currentPublicId || switchingTo) return;
    const previous = selectedName;
    setSwitchingTo(b.publicId);
    setBranch(b.name);
    startTransition(async () => {
      const result = await selectBranchAction({ publicId: b.publicId });
      if (!result.success) {
        setBranch(previous);
        setSwitchingTo(null);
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
    <>
      {switchingTo ? (
        <div
          className="bg-background/60 fixed inset-0 z-[70] flex items-center justify-center"
          aria-busy="true"
          aria-live="polite"
        >
          <div className="bg-card flex items-center gap-3 rounded-xl border px-5 py-4 shadow-lg">
            <Spinner className="size-5" label="Loading" />
            <p className="text-sm font-medium">Loading…</p>
          </div>
        </div>
      ) : null}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            aria-label="Select branch"
            disabled={Boolean(switchingTo)}
            className="branch-chip group focus-visible:ring-ring/40 flex cursor-pointer items-center gap-2.5 p-1.5 pr-3 transition-colors focus-visible:ring-2 focus-visible:outline-none disabled:cursor-wait"
          >
            <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-[linear-gradient(135deg,#4f9bff,#1e4b8f)] text-white">
              <BuildingIcon className="size-4" aria-hidden="true" />
            </span>
            <span className="hidden min-w-0 text-left leading-tight sm:block">
              <span className="block text-[0.5625rem] font-semibold tracking-wider uppercase opacity-60">
                Branch
              </span>
              <span className="block max-w-36 truncate text-xs font-semibold text-[color:var(--hdr-active-fg)]">
                {selected?.name ?? "Select branch"}
              </span>
            </span>
            <ChevronDownIcon
              className="size-4 shrink-0 opacity-60 transition-transform group-data-[state=open]:rotate-180"
              aria-hidden="true"
            />
          </button>
        </DropdownMenuTrigger>

        <DropdownMenuContent className="w-80 p-0" align="end" sideOffset={10}>
          <DropdownMenuLabel className="border-border flex items-center justify-between gap-3 border-b bg-[#eef5fe] px-4 py-3 dark:bg-[#1a3358]">
            <span className="text-sm font-semibold text-[#1e4b8f] dark:text-[#d6e6fb]">
              Switch branch
            </span>
            <span className="rounded-full bg-white px-2 py-0.5 text-[0.7rem] font-semibold text-[#1e4b8f] dark:bg-white/10 dark:text-[#d6e6fb]">
              {branches.length} {branches.length === 1 ? "branch" : "branches"}
            </span>
          </DropdownMenuLabel>
          <div className="max-h-80 space-y-1 overflow-y-auto p-2">
            {branches.map((b) => {
              const isSelected = b.publicId === selected?.publicId;
              return (
                <DropdownMenuItem
                  key={b.publicId}
                  disabled={!b.active}
                  onSelect={() => choose(b)}
                  className={cn(
                    "cursor-pointer gap-3 border border-transparent px-2.5 py-2",
                    isSelected && "border-[#2f6fe0]/30 bg-[#2f6fe0]/8",
                  )}
                >
                  <span
                    className={cn(
                      "flex size-9 shrink-0 items-center justify-center rounded-lg bg-[#2f6fe0]/10 text-[0.7rem] font-bold text-[#1e4b8f] dark:text-[#a8d0ff]",
                      isSelected && "bg-[#2f6fe0] text-white dark:text-white",
                    )}
                  >
                    {b.code}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span
                      className={cn(
                        "block truncate text-sm font-medium",
                        isSelected && "font-semibold",
                      )}
                    >
                      {b.name}
                    </span>
                    <span className="text-muted-foreground flex items-center gap-1 text-xs">
                      {b.active && b.city ? (
                        <MapPinIcon className="size-3!" aria-hidden="true" />
                      ) : null}
                      <span className="truncate">{b.active ? (b.city ?? "—") : "Inactive"}</span>
                    </span>
                  </span>
                  {isSelected ? (
                    <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-[#2f6fe0]">
                      <CheckIcon className="size-3! text-white!" aria-hidden="true" />
                    </span>
                  ) : null}
                </DropdownMenuItem>
              );
            })}
          </div>
          <DropdownMenuSeparator className="mx-0 my-0" />
          <div className="p-2">
            <DropdownMenuItem asChild className="cursor-pointer px-2.5 py-2 font-medium">
              <Link href={ROUTES.BRANCHES}>
                <SettingsIcon />
                Manage branches
                <ChevronRightIcon className="ml-auto" />
              </Link>
            </DropdownMenuItem>
          </div>
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );
}
