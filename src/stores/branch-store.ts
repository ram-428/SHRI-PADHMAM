import { create } from "zustand";

interface BranchState {
  /** Name of the branch whose data every screen shows. Starts as the user's own branch. */
  readonly branch: string;
  /** Names of the active branches (from the database), used by the ERP Branch column. */
  readonly branches: readonly string[];
  readonly setBranch: (name: string) => void;
  readonly init: (branch: string, branches: readonly string[]) => void;
}

export const useBranchStore = create<BranchState>((set) => ({
  branch: "",
  branches: [],
  setBranch: (name) => set({ branch: name }),
  /** The server decides the selected branch (header choice or the user's own); keep the store in step. */
  init: (branch, branches) => set({ branch, branches }),
}));
