import type * as React from "react";

import { cn } from "@/lib/utils";

const NO_PLACEHOLDER_TYPES = new Set(["date", "datetime-local", "time", "file", "checkbox", "radio", "hidden", "password"]);

export function Input({ className, type = "text", placeholder, ...props }: React.ComponentProps<"input">) {
  return (
    <input
      type={type}
      placeholder={placeholder ?? (NO_PLACEHOLDER_TYPES.has(type) ? undefined : "Enter the value")}
      data-slot="input"
      className={cn(
        "border-input bg-surface flex h-10 w-full rounded-sm border px-3 py-1 text-sm shadow-xs transition-[border-color,box-shadow] duration-200",
        "placeholder:text-muted-foreground",
        "hover:border-ring/40",
        "focus-visible:border-ring focus-visible:ring-ring/25 focus-visible:ring-2 focus-visible:outline-none",
        "disabled:bg-muted disabled:cursor-not-allowed disabled:opacity-70",
        "aria-invalid:border-destructive aria-invalid:focus-visible:ring-destructive/25",
        "file:mr-3 file:border-0 file:bg-transparent file:text-sm file:font-medium",
        className,
      )}
      {...props}
    />
  );
}
