import { NextResponse, type NextRequest } from "next/server";

import { SESSION_COOKIE_NAME } from "@/constants/auth";
import { PUBLIC_ROUTES, ROUTES } from "@/constants/routes";
import { isSafeRelativePath, loginHref } from "@/lib/login-href";

function isPublicPath(pathname: string): boolean {
  return PUBLIC_ROUTES.some((route) => pathname === route || pathname.startsWith(`${route}/`));
}

/** Send guests to sign-in. Signed-in visitors skip the login page. */
export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const signedIn = Boolean(request.cookies.get(SESSION_COOKIE_NAME)?.value);

  if (!signedIn && !isPublicPath(pathname)) {
    const returnPath = pathname === ROUTES.HOME ? null : `${pathname}${search}`;
    return NextResponse.redirect(new URL(loginHref(returnPath), request.url));
  }

  if (signedIn && (pathname === ROUTES.HOME || pathname === ROUTES.LOGIN)) {
    const next = request.nextUrl.searchParams.get("next");
    const destination = isSafeRelativePath(next) ? next : ROUTES.DASHBOARD;
    return NextResponse.redirect(new URL(destination, request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|.*\\.(?:png|jpg|jpeg|gif|webp|svg|ico|css|js|map)$).*)"],
};
