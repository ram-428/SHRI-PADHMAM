import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { PageContainer } from "@/components/layout/page-container";
import { ALL_SCREENS, getScreen } from "@/features/erp";
import { ErpScreen } from "@/features/erp/erp-screen";

export function generateStaticParams() {
  return ALL_SCREENS.map((s) => ({ screen: s.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ screen: string }> }): Promise<Metadata> {
  const { screen } = await params;
  return { title: getScreen(screen)?.title ?? "ERP" };
}

export default async function ErpPage({ params }: { params: Promise<{ screen: string }> }) {
  const { screen } = await params;
  if (!getScreen(screen)) notFound();
  return (
    <PageContainer>
      <ErpScreen slug={screen} />
    </PageContainer>
  );
}
