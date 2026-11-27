import type { Metadata } from "next";

import { PageContainer } from "@/components/layout/page-container";
import { PageHeader } from "@/components/shared/page-header";
import { SecuritySettings } from "@/features/settings/components/security-settings";
import { PERMISSIONS } from "@/constants/permissions";
import { hasPermission } from "@/lib/authorization";
import { requirePageActor } from "@/server/page-auth";
import { getPasswordPolicy, getSecurityPolicy, getTwoFactorStatus } from "@/server/services/settings";

export const metadata: Metadata = { title: "Security" };

export default async function SecuritySettingsPage() {
  const actor = await requirePageActor();
  const [securityPolicy, passwordPolicy, twoFactor] = await Promise.all([
    getSecurityPolicy(),
    getPasswordPolicy(),
    getTwoFactorStatus(actor),
  ]);

  return (
    <PageContainer>
      <PageHeader
        title="Security"
        description="Password, two-factor authentication, password policy, and inactive-account policy."
      />
      <SecuritySettings
        forced={false}
        passwordPolicy={passwordPolicy.policy}
        passwordPolicySettings={passwordPolicy}
        policy={securityPolicy}
        canEditPolicy={hasPermission(actor, PERMISSIONS.SECURITY.EDIT)}
        twoFactor={twoFactor}
      />
    </PageContainer>
  );
}
