"use client";

import { useEffect } from "react";

import { useErpStore } from "@/features/erp/erp-data";

import { useHydrated } from "./store";

/** Pulls any saved demo data out of localStorage once the app has mounted. */
export function StoreBoot() {
  useHydrated();
  useEffect(() => {
    void Promise.resolve(useErpStore.persist.rehydrate());
  }, []);
  return null;
}
