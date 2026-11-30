import type { ReactNode } from "react";

import Image from "next/image";

import { AuthAtmosphere } from "@/components/layout/auth-atmosphere";
import { BRAND_LOGO, BRAND_NAME } from "@/constants/brand";

/**
 * Login-only auth frame: a moving canvas and one rounded card. There is
 * no sign-up column — staff accounts are created by an administrator.
 */
export function AuthShell({ children }: { children: ReactNode }) {
  return (
    <div className="auth-stage relative flex min-h-dvh items-center justify-center overflow-hidden px-4 py-10">
      <AuthAtmosphere />

      <div className="relative z-10 w-full max-w-[26rem]">
        <div className="pointer-events-none absolute top-1/2 left-1/2 size-[30rem] -translate-x-1/2 -translate-y-1/2">
          <div className="auth-card-halo size-full rounded-full" />
        </div>
        <div className="bg-card text-card-foreground relative overflow-hidden rounded-[1.75rem] px-8 py-10 shadow-[0_32px_80px_-24px_color-mix(in_oklch,var(--sidebar)_75%,transparent)] sm:px-10">
          <Image src={BRAND_LOGO} alt={BRAND_NAME} width={160} height={160} className="mx-auto mb-5 size-24 object-contain" priority />
          {children}
        </div>
      </div>
    </div>
  );
}
