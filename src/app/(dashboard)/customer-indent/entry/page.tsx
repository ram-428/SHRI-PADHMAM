import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { PageContainer } from "@/components/layout/page-container";
import { PERMISSIONS } from "@/constants/permissions";
import { IndentEntry } from "@/features/customer-indent/components/indent-entry";
import { hasPermission } from "@/lib/authorization";
import { NotFoundError } from "@/lib/errors";
import { requirePagePermission } from "@/server/page-auth";
import { getEntryContext, getIndent } from "@/server/services/customer-indents";

export const metadata: Metadata = { title: "Indent Entry" };

type Params = Record<string, string | string[] | undefined>;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default async function IndentEntryPage({ searchParams }: { searchParams: Promise<Params> }) {
  const actor = await requirePagePermission(PERMISSIONS.CUSTOMER_INDENT.VIEW);
  const params = await searchParams;
  const id = first(params.id);

  const detail = id
    ? await getIndent(actor, id).catch((error: unknown) => {
        if (error instanceof NotFoundError) notFound();
        throw error;
      })
    : null;
  const context = await getEntryContext(actor);
  const today = new Date().toISOString().slice(0, 10);
  const customer = first(params.customer);
  const start = {
    customer: context.customers.some((c) => c.id === customer) ? customer : "",
    month: /^\d{4}-(0[1-9]|1[0-2])$/.test(first(params.month))
      ? first(params.month)
      : today.slice(0, 7),
  };

  return (
    <PageContainer>
      <IndentEntry
        // A different record or starting point is a fresh form.
        key={`${detail?.publicId ?? "new"}|${start.customer}|${start.month}`}
        context={context}
        detail={detail}
        mode={first(params.mode) === "edit" ? "edit" : "view"}
        start={start}
        today={today}
        canCreate={hasPermission(actor, PERMISSIONS.CUSTOMER_INDENT.CREATE)}
        canEdit={hasPermission(actor, PERMISSIONS.CUSTOMER_INDENT.EDIT)}
      />
    </PageContainer>
  );
}
