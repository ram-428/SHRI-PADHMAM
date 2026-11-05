import type { Metadata } from "next";

import { AuthPageHeading } from "@/features/auth/components/auth-page-heading";
import { VerifyTwoFactorForm } from "@/features/two-factor/components/verify-two-factor-form";
import { MOCK_LOGIN_CHALLENGE } from "@/mocks/data";

export const metadata: Metadata = { title: "Verify sign-in" };

export default function VerifyTwoFactorPage() {
  return (
    <div className="space-y-6">
      <AuthPageHeading title="Verify your sign-in" />
      <VerifyTwoFactorForm challenge={MOCK_LOGIN_CHALLENGE} />
    </div>
  );
}
