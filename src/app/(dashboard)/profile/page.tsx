import type { Metadata } from "next";

import { PageContainer } from "@/components/layout/page-container";
import { PageHeader } from "@/components/shared/page-header";
import { ProfileWorkspace } from "@/features/profile/components/profile-workspace";
import { MOCK_ACTOR } from "@/mocks/data";

export const metadata: Metadata = { title: "My profile" };

export default function ProfilePage() {
  return (
    <PageContainer>
      <PageHeader title="My profile" description="Your account details and assignments." />
      <ProfileWorkspace user={MOCK_ACTOR.user} />
    </PageContainer>
  );
}
