import { create } from "zustand";

import { MOCK_ACTOR } from "@/mocks/data";

interface BranchState {
  /** Name of the branch whose data every screen shows. */
  readonly branch: string;
  readonly setBranch: (name: string) => void;
}

export const useBranchStore = create<BranchState>((set) => ({
  branch: MOCK_ACTOR.user.branch.name,
  setBranch: (name) => set({ branch: name }),
}));
