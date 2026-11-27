"use client";

import type { ReactNode } from "react";

import { usePermissionSnapshot } from "@/components/providers/permissions-provider";
import type { PermissionKey } from "@/constants/permissions";
import { snapshotAllows } from "@/lib/authorization";

interface PermissionGateProps {
  permission: PermissionKey | readonly PermissionKey[];
  children: ReactNode;
  fallback?: ReactNode;
}

/** Hides UI the signed-in user cannot use. The server still re-checks every action. */
export function PermissionGate({ permission, children, fallback = null }: PermissionGateProps) {
  const snapshot = usePermissionSnapshot();
  const required = Array.isArray(permission) ? permission : [permission as PermissionKey];
  return required.every((p) => snapshotAllows(snapshot, p)) ? children : fallback;
}
