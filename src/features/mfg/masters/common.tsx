"use client";

import { MoreHorizontalIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

export const GSTIN_RE = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const MOBILE_RE = /^(\+91[\s-]?)?[6-9]\d{9}$/;
export const PIN_RE = /^[1-9]\d{5}$/;

export const validGstin = (v: string) => v === "" || GSTIN_RE.test(v.toUpperCase());
export const validEmail = (v: string) => v === "" || EMAIL_RE.test(v);
export const validMobile = (v: string) => v === "" || MOBILE_RE.test(v.replace(/\s/g, ""));
export const validPin = (v: string) => v === "" || PIN_RE.test(v);

export function RowMenu({ label, items }: { label: string; items: { label: string; icon?: ReactNode; onSelect: () => void }[] }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={label}>
          <MoreHorizontalIcon />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {items.map((i) => (
          <DropdownMenuItem key={i.label} onSelect={i.onSelect}>
            {i.icon} {i.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function profitLabel(type: string, value: number): string {
  return type === "Percentage" ? `${value}%` : `₹${value} / ${type === "Per Kg" ? "Kg" : "Box"}`;
}

/** Records are never hard-deleted when transactions may reference them. */
export function dirty(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) !== JSON.stringify(b);
}
