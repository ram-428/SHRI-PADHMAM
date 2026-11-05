"use client";

import { useEffect, useState } from "react";
import { create } from "zustand";
import { persist } from "zustand/middleware";

import { buildSeed, type SeedBundle } from "./data";

type Collections = keyof SeedBundle;

type Row = { id: string } | { ref: string };

interface AppState extends SeedBundle {
  /** Insert or replace by id. */
  save: <K extends Collections>(key: K, item: SeedBundle[K][number]) => void;
  remove: <K extends Collections>(key: K, id: string) => void;
  reset: () => void;
}

const seed = buildSeed();

/**
 * Demo persistence only. Everything lives in localStorage so the screens behave
 * like a working app; the shape is ready to be swapped for API calls later.
 */
export const useAppStore = create<AppState>()(
  persist(
    (set) => ({
      ...seed,
      save: (key, item) =>
        set((state) => {
          const list = state[key] as unknown as ({ id: string } & Row)[];
          const id = (item as unknown as { id: string }).id;
          const exists = list.some((row) => row.id === id);
          const next = exists
            ? list.map((row) => (row.id === id ? (item as unknown as { id: string }) : row))
            : [...list, item as unknown as { id: string }];
          return { [key]: next } as unknown as Partial<AppState>;
        }),
      remove: (key, id) =>
        set((state) => ({
          [key]: (state[key] as unknown as { id: string }[]).filter((row) => row.id !== id),
        }) as unknown as Partial<AppState>),
      reset: () => set(buildSeed()),
    }),
    { name: "src.demo.v2", skipHydration: true, partialize: (state) => {
      const { save: _s, remove: _r, reset: _x, ...data } = state;
      void _s; void _r; void _x;
      return data;
    } },
  ),
);

/** Rehydrates from localStorage after mount so server and first client render match. */
export function useHydrated(): boolean {
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => {
    void Promise.resolve(useAppStore.persist.rehydrate()).then(() => setHydrated(true));
  }, []);
  return hydrated;
}

export function nextNumber(prefix: string, existing: string[], pad = 4): string {
  const year = new Date().getFullYear();
  const max = existing.reduce((m, no) => {
    const n = Number.parseInt(no.split("-").pop() ?? "0", 10);
    return Number.isFinite(n) ? Math.max(m, n) : m;
  }, 0);
  return `${prefix}-${year}-${String(max + 1).padStart(pad, "0")}`;
}

export function newId(prefix: string): string {
  return `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
}
