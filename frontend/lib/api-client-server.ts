"use server";

import { refreshRequest } from "./auth-api";
import { applySetCookieHeaders } from "./auth-cookies";
import { setAccessTokenCookie } from "./auth";
import { decodeJwt } from "./jwt";

export async function resolveServerAuthToken(): Promise<string | null> {
  const { getAccessToken } = await import("./auth");
  return getAccessToken();
}

export async function accessTokenNeedsRefresh(token: string): Promise<boolean> {
  const exp = decodeJwt(token)?.exp;
  if (!exp) {
    return true;
  }
  return exp <= Math.floor(Date.now() / 1000) + 60;
}

export async function refreshServerAuthToken(): Promise<string | null> {
  try {
    const response = await refreshRequest();
    const { accessToken } = response.data;

    // The API returns the rotated refresh cookie. Cookie writes can fail while
    // rendering a Server Component, but the new access token is still useful
    // for the current request and middleware will persist it on navigation.
    try {
      await applySetCookieHeaders(response.setCookies);
      await setAccessTokenCookie(accessToken);
    } catch {
      // Ignore response-cookie limitations during a read-only render.
    }
    return accessToken;
  } catch {
    return null;
  }
}
