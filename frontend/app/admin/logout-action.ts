"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { logoutRequest } from "@/lib/auth-api";
import { applySetCookieHeaders } from "@/lib/auth-cookies";
import { clearAccessTokenCookie } from "@/lib/auth";
import { logError } from "@/lib/log";
import { requestIdOf } from "@/lib/request-id";

export async function logoutAction(): Promise<void> {
  try {
    const response = await logoutRequest();
    await applySetCookieHeaders(response.setCookies);
  } catch (error) {
    // The local session still ends; the refresh token expires on its own.
    logError("logout_revocation_failed", error, { request_id: requestIdOf(await headers()) });
  }
  await clearAccessTokenCookie();
  // Redirect from the action itself: returning would re-render the current
  // admin page without a token and log a 401 for every fetch on it.
  redirect("/login");
}
