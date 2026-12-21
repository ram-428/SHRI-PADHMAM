import { Suspense, type ReactNode } from "react";

import { AppHeader } from "@/components/layout/app-header";
import { NavigationProgress } from "@/components/layout/navigation-progress";
import { PageContainer } from "@/components/layout/page-container";
import { PermissionsProvider } from "@/components/providers/permissions-provider";
import { LoadingState } from "@/components/shared/loading-state";
import { Card } from "@/components/ui/card";
import { NAVIGATION, visibleNavigation } from "@/constants/navigation";
import { permissionChecker, toPermissionSnapshot } from "@/lib/authorization";
import { StoreBoot } from "@/features/erp/store-boot";
import { getSelectedBranch, selectableBranches } from "@/server/branch-context";
import { requirePageActor } from "@/server/page-auth";
import { loadErpSnapshot } from "@/server/services/erp";
import { getErpMasterOptions } from "@/server/services/masters";
import { getCompanyBrand } from "@/server/services/settings";

function PageFallback() {
  return (
    <PageContainer>
      <Card>
        <LoadingState />
      </Card>
    </PageContainer>
  );
}

/** The app shell. Every request re-checks the session against the database. */
export default async function DashboardLayout({ children }: { children: ReactNode }) {
  const actor = await requirePageActor();
  const [brand, branches, selected, erp, masterOptions] = await Promise.all([
    getCompanyBrand(),
    selectableBranches(actor),
    getSelectedBranch(actor),
    loadErpSnapshot(actor),
    // The dropdown values come from the selected branch's own masters.
    getSelectedBranch(actor).then((branch) => getErpMasterOptions(branch.code)),
  ]);

  return (
    <PermissionsProvider value={toPermissionSnapshot(actor)}>
      <StoreBoot
        erp={erp}
        branch={selected.name}
        branches={branches.map((b) => b.name)}
        masterOptions={masterOptions}
      />
      <NavigationProgress />
      <div className="app-canvas flex min-h-dvh">
        <div className="flex min-w-0 flex-1 flex-col">
          <AppHeader
            user={actor.user}
            navItems={visibleNavigation(NAVIGATION, permissionChecker(actor))}
            companyName={brand.name ?? "Shri Padhmam"}
            logoUrl={null}
            branches={branches}
            selectedBranchPublicId={selected.publicId}
          />
          <main id="main-content" className="flex-1">
            <Suspense fallback={<PageFallback />}>{children}</Suspense>
          </main>
        </div>
      </div>
    </PermissionsProvider>
  );
}
