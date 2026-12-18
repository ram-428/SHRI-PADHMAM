"use client";

import { ChevronDownIcon } from "lucide-react";
import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { createPortal } from "react-dom";

import { cn } from "@/lib/utils";

export interface SearchOption {
  readonly value: string;
  readonly label: string;
}

interface SearchSelectProps {
  value: string;
  options: readonly SearchOption[];
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  ariaLabel?: string;
  id?: string;
  /** Grow and shrink with the placeholder or the text in the field. */
  fitText?: boolean;
}

/**
 * Searchable single-select: type any part of a name, SAP description, FER or
 * code to filter, then pick with the mouse or arrow keys + Enter.
 */
export function SearchSelect({
  value,
  options,
  onChange,
  placeholder = "Type to search or select…",
  disabled,
  ariaLabel,
  id,
  fitText = false,
}: SearchSelectProps) {
  const current = options.find((o) => o.value === value)?.label ?? "";
  const [query, setQuery] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [highlight, setHighlight] = useState(0);
  const listId = useId();
  const wrapper = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const listRef = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<{ host: HTMLElement; style: CSSProperties } | null>(null);

  const indexOfValue = (list: readonly SearchOption[]) => {
    const index = list.findIndex((option) => option.value === value);
    return index >= 0 ? index : 0;
  };

  /**
   * The list is drawn outside any scrolling container (a popup's form body would
   * otherwise cut it off). Inside a dialog it is placed in the dialog itself so it
   * stays clickable; it opens upwards when there is not enough room below.
   */
  useLayoutEffect(() => {
    if (!open || disabled) return;
    const position = () => {
      const el = input.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const dialog = el.closest<HTMLElement>('[role="dialog"]');
      const below = window.innerHeight - r.bottom;
      const up = below < 240 && r.top > below;
      const maxHeight = Math.max(120, Math.min(260, (up ? r.top : below) - 12));
      const base = dialog ? dialog.getBoundingClientRect() : { top: 0, left: 0 };
      const style: CSSProperties = {
        position: dialog ? "absolute" : "fixed",
        left: r.left - base.left,
        width: r.width,
        maxHeight,
        ...(up
          ? { top: r.top - base.top - 4, transform: "translateY(-100%)" }
          : { top: r.bottom - base.top + 4 }),
      };
      setPlace({ host: dialog ?? document.body, style });
    };
    // Follow the field when the page or popup scrolls — but not when the list itself is
    // scrolled, or re-positioning would snap the list back to the highlighted option.
    const onScroll = (event: Event) => {
      if (listRef.current?.contains(event.target as Node)) return;
      position();
    };
    position();
    window.addEventListener("resize", position);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      window.removeEventListener("resize", position);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [open, disabled]);

  // Bring the highlighted option into view when the list opens or the highlight moves
  // (keyboard) — never on every re-position, so mouse-wheel scrolling is not undone.
  const placed = place !== null;
  useEffect(() => {
    if (!open || !placed) return;
    optionRefs.current[highlight]?.scrollIntoView?.({ block: "nearest" });
  }, [open, highlight, placed]);

  const shown = useMemo(() => {
    const q = (query ?? "").toLocaleLowerCase().trim();
    return options
      .filter((o) => `${o.label} ${o.value}`.toLocaleLowerCase().includes(q))
      .slice(0, 150);
  }, [options, query]);

  const close = () => {
    setOpen(false);
    setQuery(null);
  };
  const choose = (next: string) => {
    onChange(next);
    close();
  };

  return (
    <div
      ref={wrapper}
      className={cn("relative min-w-0", fitText ? "w-max max-w-full" : "w-full")}
      onBlur={(e) => {
        if (!wrapper.current?.contains(e.relatedTarget as Node | null)) close();
      }}
    >
      <input
        ref={input}
        id={id}
        type="text"
        role="combobox"
        aria-label={ariaLabel}
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        autoComplete="off"
        disabled={disabled}
        placeholder={placeholder}
        value={query ?? current}
        onMouseDown={() => {
          // Focus alone must not open the list: the edit dialog focuses the first
          // field, which would pop Item Category open as soon as Edit is clicked.
          if (disabled || open) return;
          setHighlight(indexOfValue(shown));
          setOpen(true);
        }}
        onChange={(e) => {
          setQuery(e.target.value);
          setHighlight(0);
          setOpen(true);
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape") return close();
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            if (!open) {
              setHighlight(indexOfValue(shown));
              setOpen(true);
              return;
            }
            if (shown.length)
              setHighlight(
                (h) => (h + (e.key === "ArrowDown" ? 1 : -1) + shown.length) % shown.length,
              );
          }
          if (e.key === "Enter" && open) {
            e.preventDefault();
            const pick = shown[highlight];
            if (pick) choose(pick.value);
          }
        }}
        className={cn(
          "border-input bg-surface text-foreground hover:border-ring/40 focus-visible:border-ring focus-visible:ring-ring/25 disabled:bg-muted flex h-10 rounded-sm border py-1 pr-9 pl-3 text-sm shadow-xs transition-[border-color,box-shadow] focus-visible:ring-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-70",
          fitText ? "w-auto max-w-full min-w-32 [field-sizing:content]" : "w-full",
        )}
      />
      <ChevronDownIcon
        className="text-muted-foreground pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2"
        aria-hidden="true"
      />
      {open && !disabled && place
        ? createPortal(
            <div
              ref={listRef}
              id={listId}
              role="listbox"
              style={fitText ? { ...place.style, minWidth: "18rem" } : place.style}
              onMouseDown={(e) => e.preventDefault()}
              className="border-border bg-surface z-[100] overflow-auto rounded-lg border shadow-lg"
            >
              {shown.length === 0 ? (
                <p className="text-muted-foreground px-3 py-2.5 text-xs">No matching records</p>
              ) : (
                shown.map((o, i) => (
                  <button
                    key={o.value}
                    ref={(node) => {
                      optionRefs.current[i] = node;
                    }}
                    type="button"
                    role="option"
                    aria-selected={o.value === value}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => choose(o.value)}
                    className={cn(
                      "block w-full px-3 py-2 text-left text-sm break-words",
                      i === highlight && "bg-primary/10",
                      o.value === value && "font-semibold",
                    )}
                  >
                    {o.label}
                  </button>
                ))
              )}
            </div>,
            place.host,
          )
        : null}
    </div>
  );
}
