/**
 * Locale and time zone are fixed rather than inferred from the runtime. A server
 * rendering in UTC and a browser rendering in local time would otherwise produce
 * different text for the same value and trigger a hydration mismatch.
 */
export const DEFAULT_LOCALE = "en-IN";
export const DEFAULT_TIME_ZONE = "Asia/Kolkata";

// Dates are shown as DD-MM-YYYY everywhere (en-GB gives 04/12/2026, the slashes are swapped for dashes).
const dateFormatter = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  timeZone: DEFAULT_TIME_ZONE,
});

const dateTimeFormatter = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: true,
  timeZone: DEFAULT_TIME_ZONE,
});

const numberFormatter = new Intl.NumberFormat(DEFAULT_LOCALE);

export const EMPTY_VALUE_PLACEHOLDER = "—";

/** Calendar dates are stored as "YYYY-MM-DD" and shown as "DD-MM-YYYY". */
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DISPLAY_DATE = /^(\d{2})-(\d{2})-(\d{4})$/;
const ISO_DATE_TIME = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/;

/** "2026-12-04" → "04-12-2026"; anything that is not a stored calendar date → "". */
export function isoToDisplay(iso: string | null | undefined): string {
  const m = ISO_DATE.exec(iso ?? "");
  return m ? `${m[3]}-${m[2]}-${m[1]}` : "";
}

/** "04-12-2026" → "2026-12-04"; "" when it is not a real calendar date (e.g. 31-02-2026). */
export function displayToIso(text: string): string {
  const m = DISPLAY_DATE.exec(text);
  if (!m) return "";
  const [day, month, year] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const d = new Date(Date.UTC(year, month - 1, day));
  if (
    year < 1900 ||
    d.getUTCFullYear() !== year ||
    d.getUTCMonth() !== month - 1 ||
    d.getUTCDate() !== day
  )
    return "";
  return `${m[3]}-${m[2]}-${m[1]}`;
}

/**
 * Shows a date as DD-MM-YYYY. Accepts a stored "YYYY-MM-DD" (no time-zone shift), a local
 * "YYYY-MM-DDTHH:mm" stamp, an ISO timestamp, or a Date.
 */
export function formatDate(value: Date | string | null | undefined): string {
  if (!value) {
    return EMPTY_VALUE_PLACEHOLDER;
  }
  if (typeof value === "string") {
    const plain = isoToDisplay(value);
    if (plain) return plain;
  }
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime())
    ? EMPTY_VALUE_PLACEHOLDER
    : dateFormatter.format(date).replace(/\//g, "-");
}

/** "DD-MM-YYYY, hh:mm am". A zone-less "YYYY-MM-DDTHH:mm" stamp (from a form) is shown as typed. */
export function formatDateTime(value: Date | string | null | undefined): string {
  if (!value) {
    return EMPTY_VALUE_PLACEHOLDER;
  }
  if (
    typeof value === "string" &&
    ISO_DATE_TIME.test(value) &&
    !/(Z|[+-]\d{2}:?\d{2})$/.test(value)
  ) {
    const m = ISO_DATE_TIME.exec(value)!;
    const hour = Number(m[4]);
    return `${m[3]}-${m[2]}-${m[1]}, ${String(hour % 12 || 12).padStart(2, "0")}:${m[5]} ${hour < 12 ? "am" : "pm"}`;
  }
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime())
    ? EMPTY_VALUE_PLACEHOLDER
    : dateTimeFormatter.format(date).replace(/\//g, "-");
}

export function formatNumber(value: number | null | undefined): string {
  return value === null || value === undefined
    ? EMPTY_VALUE_PLACEHOLDER
    : numberFormatter.format(value);
}

export function formatFullName(firstName: string, lastName: string): string {
  return `${firstName} ${lastName}`.trim();
}

/** Initials for avatar fallbacks; never returns more than two characters. */
export function getInitials(firstName: string, lastName: string): string {
  const first = firstName.trim().charAt(0);
  const last = lastName.trim().charAt(0);
  const initials = `${first}${last}`.toUpperCase();
  return initials || "?";
}

export function truncate(value: string, maxLength: number): string {
  return value.length <= maxLength ? value : `${value.slice(0, maxLength - 1)}…`;
}

/** Fallback breadcrumb label for a path segment with no configured title. */
export function titleCaseSegment(segment: string): string {
  return segment
    .split("-")
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}
