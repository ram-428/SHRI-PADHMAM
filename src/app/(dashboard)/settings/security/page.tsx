import type { Metadata } from "next";

import { PageContainer } from "@/components/layout/page-container";
import { PageHeader } from "@/components/shared/page-header";
import { SecuritySettings } from "@/features/settings/components/security-settings";
import { getPasswordPolicy, getSecurityPolicy, getTwoFactorStatus } from "@/mocks/queries";

export const metadata: Metadata = { title: "Security" };

export default async function SecuritySettingsPage() {
  const [securityPolicy, passwordPolicy, twoFactor] = await Promise.all([
    getSecurityPolicy(),
    getPasswordPolicy(),
    getTwoFactorStatus(),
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
        canEditPolicy
        twoFactor={twoFactor}
      />
    </PageContainer>
  );
}
