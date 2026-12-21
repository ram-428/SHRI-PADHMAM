"use client";

import { useEffect, useState } from "react";

import { useErpStore } from "./erp-data";
import type { ErpSnapshot } from "@/server/services/erp";
import { useBranchStore } from "@/stores/branch-store";
import { useMasterOptions } from "@/stores/master-options-store";
import type { MasterSource } from "./types";

interface StoreBootProps {
  /** ERP tables saved in MongoDB, loaded by the dashboard layout. */
  erp: ErpSnapshot;
  /** The signed-in user's branch and the active branch names. */
  branch: string;
  branches: readonly string[];
  /** ERP dropdown values from the Masters. */
  masterOptions: Record<MasterSource, readonly string[]>;
}

/**
 * Seeds the client stores from server data before the first screen renders, so
 * every ERP screen starts from what is saved in the database.
 */
export function StoreBoot({ erp, branch, branches, masterOptions }: StoreBootProps) {
  useState(() => {
    useErpStore.getState().hydrate(erp);
    useBranchStore.getState().init(branch, branches);
    useMasterOptions.getState().setOptions(masterOptions);
    return true;
  });
  // A header branch change reloads the layout; replace the previous branch's tables and dropdowns.
  useEffect(() => {
    useErpStore.getState().hydrate(erp);
    useMasterOptions.getState().setOptions(masterOptions);
  }, [erp, masterOptions]);
  // The selected branch can change (header dropdown → server refresh); follow it.
  useEffect(() => {
    useBranchStore.getState().init(branch, branches);
  }, [branch, branches]);
  return null;
}
