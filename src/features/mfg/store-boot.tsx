"use client";

import { useHydrated } from "./store";

/** Pulls any saved demo data out of localStorage once the app has mounted. */
export function StoreBoot() {
  useHydrated();
  return null;
}
