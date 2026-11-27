import type { Metadata } from "next";

import { PageContainer } from "@/components/layout/page-container";
import { PageHeader } from "@/components/shared/page-header";
import { ProfileWorkspace } from "@/features/profile/components/profile-workspace";
import { requirePageActor } from "@/server/page-auth";

export const metadata: Metadata = { title: "My profile" };

export default async function ProfilePage() {
  const actor = await requirePageActor();
  return (
    <PageContainer>
      <PageHeader title="My profile" description="Your account details and assignments." />
      <ProfileWorkspace user={actor.user} />
    </PageContainer>
  );
}
