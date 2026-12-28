"use client";

import { CalendarIcon } from "lucide-react";
import { useRef, useState } from "react";

import { cn } from "@/lib/utils";
import { displayToIso, isoToDisplay } from "@/utils/format";

import { Input } from "./input";

interface DateInputProps {
  /** Stored value: "YYYY-MM-DD", or "" when empty. */
  value: string;
  /** Called with "YYYY-MM-DD" when a complete valid date is typed or picked, and "" when cleared or incomplete. */
  onChange: (iso: string) => void;
  disabled?: boolean;
  id?: string;
  className?: string;
  /** Hint shown while empty; defaults to the format. */
  placeholder?: string;
  "aria-label"?: string;
  "aria-invalid"?: boolean;
}

/** "04122026" → "04-12-2026" while typing: digits only, dashes added automatically. */
function mask(raw: string): string {
  const d = raw.replace(/\D/g, "").slice(0, 8);
  return [d.slice(0, 2), d.slice(2, 4), d.slice(4)].filter(Boolean).join("-");
}

/**
 * Date field that always reads and writes DD-MM-YYYY, whatever the browser's language is
 * (the browser's own date box follows the system locale). The calendar button opens the
 * native picker for people who prefer to click.
 */
export function DateInput({ value, onChange, disabled, id, className, placeholder = "DD-MM-YYYY", ...aria }: DateInputProps) {
  const [text, setText] = useState(isoToDisplay(value));
  const picker = useRef<HTMLInputElement>(null);

  // Follow the value when it is changed from outside (reset, edit another record, picker).
  // A half-typed date keeps its text while the stored value is still empty.
  const [seen, setSeen] = useState(value);
  if (value !== seen) {
    setSeen(value);
    const typedIso = displayToIso(text);
    if (typedIso !== value && !(value === "" && text !== "" && !typedIso)) {
      setText(isoToDisplay(value));
    }
  }

  return (
    <div className="relative">
      <Input
        id={id}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        maxLength={10}
        placeholder={placeholder}
        disabled={disabled}
        value={text}
        aria-label={aria["aria-label"]}
        aria-invalid={
          aria["aria-invalid"] || (text.length === 10 && !displayToIso(text)) || undefined
        }
        className={cn("pr-9", className)}
        onChange={(e) => {
          const next = mask(e.target.value);
          setText(next);
          onChange(displayToIso(next));
        }}
      />
      <button
        type="button"
        tabIndex={-1}
        disabled={disabled}
        aria-label="Open calendar"
        className="text-muted-foreground hover:text-foreground absolute inset-y-0 right-0 flex w-9 items-center justify-center disabled:pointer-events-none disabled:opacity-50"
        onClick={() => picker.current?.showPicker?.()}
      >
        <CalendarIcon className="size-4" aria-hidden="true" />
      </button>
      <input
        ref={picker}
        type="date"
        tabIndex={-1}
        aria-hidden="true"
        className="pointer-events-none absolute right-0 bottom-0 size-0 opacity-0"
        value={displayToIso(text) || ""}
        onChange={(e) => {
          setText(isoToDisplay(e.target.value));
          onChange(e.target.value);
        }}
      />
    </div>
  );
}
