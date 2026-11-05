import type { ReactNode } from "react";

import type { PermissionKey } from "@/constants/permissions";
import { hasAllPermissions } from "@/lib/authorization";
import { MOCK_ACTOR } from "@/mocks/data";

interface PermissionGateProps {
  permission: PermissionKey | readonly PermissionKey[];
  children: ReactNode;
  fallback?: ReactNode;
}

/** Hides UI the sample actor cannot use. */
export function PermissionGate({ permission, children, fallback = null }: PermissionGateProps) {
  const required = Array.isArray(permission) ? permission : [permission as PermissionKey];
  return hasAllPermissions(MOCK_ACTOR, required) ? children : fallback;
}
