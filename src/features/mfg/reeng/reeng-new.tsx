"use client";

import { useRouter } from "next/navigation";

import { PageTitle } from "@/components/mfg/kit";
import { Card } from "@/components/ui/card";
import { ROUTES } from "@/constants/routes";

import { listHref } from "../use-filters";
import { CostingPicker } from "./costing-picker";
import { ReengWorkspace } from "./reeng-workspace";

/** One workflow, two entry points: pick a costing here, or arrive from a costing. */
export function ReengNew({ costingId }: { costingId?: string }) {
  const router = useRouter();

  if (costingId) {
    return <ReengWorkspace key={costingId} costingId={costingId} mode="create" />;
  }

  return (
    <>
      <PageTitle
        back={{ href: listHref(ROUTES.REENGINEERING), label: "Back to Re-Engineering List" }}
        title="New Re-Engineering"
        description="Select the saved costing to re-engineer. Nothing needs to be re-entered."
      />
      <Card className="max-w-3xl p-5">
        <CostingPicker onContinue={(id) => router.push(`${ROUTES.REENGINEERING_NEW}?costing=${id}`)} />
      </Card>
    </>
  );
}
