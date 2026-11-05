"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect } from "react";

/**
 * Filter state lives in the URL so a search survives opening a transaction and
 * coming back. The last query string for each list is also remembered per tab.
 */
export function useFilters<T extends Record<string, string>>(defaults: T) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  const values = { ...defaults } as T;
  for (const key of Object.keys(defaults)) {
    const raw = params.get(key);
    if (raw !== null) (values as Record<string, string>)[key] = raw;
  }

  const query = params.toString();
  useEffect(() => {
    try {
      sessionStorage.setItem(`list:${pathname}`, query ? `?${query}` : "");
    } catch {
      // storage unavailable — the back link simply loses its filters
    }
  }, [pathname, query]);

  const set = useCallback(
    (patch: Partial<T>) => {
      const next = new URLSearchParams(params.toString());
      for (const [key, value] of Object.entries(patch)) {
        if (value === undefined || value === "" || value === (defaults as Record<string, string>)[key]) next.delete(key);
        else next.set(key, String(value));
      }
      const qs = next.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [params, pathname, router],
  );

  const reset = useCallback(() => router.replace(pathname, { scroll: false }), [pathname, router]);

  return { values, set, reset, resetKey: query };
}

/** The list URL including whatever search/filters the user last had. */
export function listHref(path: string): string {
  try {
    return `${path}${sessionStorage.getItem(`list:${path}`) ?? ""}`;
  } catch {
    return path;
  }
}
