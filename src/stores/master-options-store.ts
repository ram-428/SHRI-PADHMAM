import { create } from "zustand";

import type { MasterSource } from "@/features/erp/types";

/** Dropdown values for ERP screens, loaded from the Masters by the dashboard layout. */
interface MasterOptionsState {
  readonly options: Readonly<Record<MasterSource, readonly string[]>>;
  readonly setOptions: (options: Record<MasterSource, readonly string[]>) => void;
}

export const useMasterOptions = create<MasterOptionsState>((set) => ({
  options: { materials: [], skus: [], customers: [], suppliers: [], machines: [], uoms: [] },
  setOptions: (options) => set({ options }),
}));
