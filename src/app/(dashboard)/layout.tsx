import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { Suspense, type ReactNode } from "react";

import { AppHeader } from "@/components/layout/app-header";
import { NavigationProgress } from "@/components/layout/navigation-progress";
import { PageContainer } from "@/components/layout/page-container";
import { PermissionsProvider } from "@/components/providers/permissions-provider";
import { LoadingState } from "@/components/shared/loading-state";
import { Card } from "@/components/ui/card";
import { publicEnv } from "@/config/public-env";
import { SESSION_COOKIE_NAME } from "@/constants/auth";
import { NAVIGATION } from "@/constants/navigation";
import { ROUTES } from "@/constants/routes";
import { toPermissionSnapshot } from "@/lib/authorization";
import { StoreBoot } from "@/features/mfg/store-boot";
import { MOCK_ACTOR, MOCK_BRANCHES } from "@/mocks/data";

function PageFallback() {
  return (
    <PageContainer>
      <Card>
        <LoadingState />
      </Card>
    </PageContainer>
  );
}

/** The app shell. Dashboard pages are only rendered after sign-in. */
export default async function DashboardLayout({ children }: { children: ReactNode }) {
  const cookieStore = await cookies();
  if (!cookieStore.get(SESSION_COOKIE_NAME)?.value) {
    redirect(ROUTES.LOGIN);
  }

  const actor = MOCK_ACTOR;
  const companyName = publicEnv.NEXT_PUBLIC_APP_NAME;

  return (
    <PermissionsProvider value={toPermissionSnapshot(actor)}>
      <StoreBoot />
      <NavigationProgress />
      <div className="app-canvas flex min-h-dvh">
        <div className="flex min-w-0 flex-1 flex-col">
          <AppHeader
            user={actor.user}
            navItems={NAVIGATION}
            companyName={companyName}
            logoUrl={null}
            branches={MOCK_BRANCHES.map((b) => ({
              publicId: b.publicId,
              code: b.code,
              name: b.name,
              city: b.city,
              active: b.status === "ACTIVE",
            }))}
          />
          <main id="main-content" className="flex-1">
            <Suspense fallback={<PageFallback />}>{children}</Suspense>
          </main>
        </div>
      </div>
    </PermissionsProvider>
  );
}
