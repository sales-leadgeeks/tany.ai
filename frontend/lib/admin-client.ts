import "server-only";

import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { apiRequest, type ApiRequestInit, readApiResponse } from "./api-client";
import { getAccessToken, REQUEST_PATH_HEADER, setAccessTokenCookie } from "./auth";
import { refreshRequest } from "./auth-api";
import { applySetCookieHeaders } from "./auth-cookies";
import { REQUEST_ID_HEADER, requestIdOf } from "./request-id";
import { safeAdminPath } from "./safe-path";

// This module handles the access token, which must never reach the browser. It
// must not become a "use server" file either: that would turn every export into
// an endpoint that anyone's browser can call.

/**
 * Calls the API as the signed-in admin. When the API no longer accepts the
 * session, a page goes to the login form, and an action or Route Handler renews
 * the session once.
 */
export async function adminRequest(path: string, init: Omit<ApiRequestInit, "token"> = {}): Promise<Response> {
  const token = await getAccessToken();
  const requestHeaders = new Headers(init.headers);
  requestHeaders.set(REQUEST_ID_HEADER, requestIdOf(await headers()));
  const request = { ...init, headers: requestHeaders };
  const response = await apiRequest(path, { ...request, token });
  if (response.status !== 401) {
    return response;
  }
  if (!(await canSetCookies())) {
    const requested = safeAdminPath((await headers()).get(REQUEST_PATH_HEADER));
    redirect(`/login?ended=1&next=${encodeURIComponent(requested)}`);
  }
  const renewed = await renewAccessToken();
  return renewed ? apiRequest(path, { ...request, token: renewed }) : response;
}

export async function adminFetch<T = unknown>(path: string, init: Omit<ApiRequestInit, "token"> = {}): Promise<T> {
  return readApiResponse<T>(await adminRequest(path, init));
}

// proxy.ts already renews sessions for page requests, so this only matters in
// Route Handlers and when a session expires between the proxy and the API call.
async function renewAccessToken(): Promise<string | null> {
  try {
    const { data, setCookies } = await refreshRequest();
    await applySetCookieHeaders(setCookies);
    await setAccessTokenCookie(data.accessToken);
    return data.accessToken;
  } catch {
    return null;
  }
}

/**
 * Cookies are read-only while a page renders. Refreshing there would use up the
 * refresh token without being able to store its successor, and presenting the
 * old one again looks like theft to the API. Next.js has no API to ask, so this
 * writes the current value back.
 */
async function canSetCookies(): Promise<boolean> {
  try {
    await setAccessTokenCookie((await getAccessToken()) ?? "");
    return true;
  } catch {
    return false;
  }
}
