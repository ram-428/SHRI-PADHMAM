import type { LucideIcon } from "lucide-react";

import { EMPTY_VALUE_PLACEHOLDER } from "@/utils/format";
import { cn } from "@/lib/utils";

export interface ViewFieldItem {
  readonly label: string;
  readonly value: string | null | undefined;
  readonly icon: LucideIcon;
  /** Spans the whole row (long text such as a description or address). */
  readonly fullWidth?: boolean;
}

/**
 * Read-only detail layout shared by the View popups: no boxes, just the field name
 * (with its icon, in the accent colour) above the value as plain text.
 */
export function ViewFields({
  items,
  columns = 2,
}: {
  items: readonly ViewFieldItem[];
  columns?: 2 | 3;
}) {
  return (
    <div
      className={cn(
        "grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2",
        columns === 3 && "lg:grid-cols-3",
      )}
    >
      {items.map(({ label, value, icon: Icon, fullWidth }) => (
        <div
          key={label}
          className={cn(
            "space-y-1",
            fullWidth && (columns === 3 ? "sm:col-span-2 lg:col-span-3" : "sm:col-span-2"),
          )}
        >
          <p className="flex items-center gap-1.5 text-xs font-semibold text-[#1e4b8f] dark:text-[#d6e6fb]">
            <Icon className="size-3.5 shrink-0" aria-hidden="true" />
            {label}
          </p>
          <p className="text-foreground text-[13px] font-medium break-words whitespace-pre-wrap">
            {value?.trim() ? value : EMPTY_VALUE_PLACEHOLDER}
          </p>
        </div>
      ))}
    </div>
  );
}
