import { NextResponse, type NextRequest } from "next/server";

import { SESSION_COOKIE_NAME } from "@/constants/auth";
import { ROUTES } from "@/constants/routes";

/**
 * Reached when the session cookie no longer matches a live session (expired,
 * signed out elsewhere, user deactivated). Clears the cookie so the proxy stops
 * treating the browser as signed in, then shows the sign-in page.
 */
export function GET(request: NextRequest) {
  const response = NextResponse.redirect(new URL(ROUTES.LOGIN, request.url));
  response.cookies.set(SESSION_COOKIE_NAME, "", { httpOnly: true, sameSite: "lax", path: "/", secure: process.env.NODE_ENV === "production", maxAge: 0 });
  return response;
}
