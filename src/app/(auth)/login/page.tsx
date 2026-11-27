import type { Metadata } from "next";

import { CALLBACK_URL_PARAM } from "@/constants/auth";
import { AuthPageHeading } from "@/features/auth/components/auth-page-heading";
import { LoginForm } from "@/features/auth/components/login-form";
import { isSafeRelativePath } from "@/lib/login-href";
import { db } from "@/server/db";

export const metadata: Metadata = { title: "Sign in" };

/** Shown only when production has no sign-in account yet. */
async function firstAdminNotice(): Promise<string | null> {
  if (process.env.NODE_ENV !== "production") return null;
  if (!process.env.MONGODB_URI?.trim()) {
    return "Add MONGODB_URI in the hosting environment, then redeploy.";
  }
  if (process.env.ADMIN_PASSWORD?.trim()) return null;
  try {
    if ((await (await db()).users.estimatedDocumentCount()) > 0) return null;
  } catch (error) {
    console.error("[login] database", error instanceof Error ? error.message : error);
    return "The database could not be reached. Check MONGODB_URI in the hosting environment.";
  }
  return "Add ADMIN_EMAIL and ADMIN_PASSWORD in the hosting environment, then redeploy. The first sign-in account is created from those two values.";
}

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const raw = params[CALLBACK_URL_PARAM];
  const candidate = Array.isArray(raw) ? raw[0] : raw;
  const next = isSafeRelativePath(candidate) ? candidate : undefined;
  const notice = await firstAdminNotice();

  return (
    <div className="space-y-6">
      <AuthPageHeading title="Welcome Back" />
      {notice ? (
        <p role="status" className="border-primary/20 bg-primary/8 text-foreground rounded-xl border px-3 py-2.5 text-sm">
          {notice}
        </p>
      ) : null}
      <LoginForm redirectTo={next} />
    </div>
  );
}
