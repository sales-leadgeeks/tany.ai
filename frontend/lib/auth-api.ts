import "server-only";

import { cookies, headers } from "next/headers";

import { apiRequest, readApiResponse } from "./api-client";
import { getSetCookieHeaders } from "./auth-cookies";

export type LoginResponse = {
  accessToken: string;
  user: {
    id: string;
    email: string;
    name?: string | null;
    roles: string[];
  };
};

export type AuthRequestResult<T> = {
  data: T;
  setCookies: string[];
};

export async function loginRequest(email: string, password: string): Promise<AuthRequestResult<LoginResponse>> {
  return requestAuth<LoginResponse>("/api/auth/login", {
    method: "POST",
    body: { email, password },
  });
}

export async function refreshRequest(): Promise<AuthRequestResult<LoginResponse>> {
  return requestAuth<LoginResponse>("/api/auth/refresh", { method: "POST" });
}

export async function logoutRequest(): Promise<AuthRequestResult<null>> {
  return requestAuth<null>("/api/auth/logout", { method: "POST" });
}

/** Ends every session on every device. */
export async function logoutAllRequest(token: string): Promise<AuthRequestResult<null>> {
  return requestAuth<null>("/api/auth/logout-all", { method: "POST", token });
}

/** Changes the password. Every other session ends; the result is a new one. */
export async function changePasswordRequest(
  token: string,
  currentPassword: string,
  newPassword: string,
): Promise<AuthRequestResult<LoginResponse>> {
  return requestAuth<LoginResponse>("/api/auth/password", { method: "POST", token, body: { currentPassword, newPassword } });
}

async function requestAuth<T>(
  path: string,
  init: { method: string; body?: unknown; token?: string },
): Promise<AuthRequestResult<T>> {
  const requestHeaders = new Headers();
  const cookieHeader = (await cookies()).toString();
  if (cookieHeader) {
    requestHeaders.set("Cookie", cookieHeader);
  }
  // Lets the API limit attempts per visitor instead of per web server. It only
  // believes this when the web server is listed in TRUSTED_PROXIES.
  const forwardedFor = (await headers()).get("x-forwarded-for");
  if (forwardedFor) {
    requestHeaders.set("X-Forwarded-For", forwardedFor);
  }

  // Call the API directly. Looping back through this app would derive the target
  // from the request's Host header, which the client controls.
  const response = await apiRequest(path, { ...init, headers: requestHeaders });
  const data = await readApiResponse<T>(response);
  return { data, setCookies: getSetCookieHeaders(response) };
}
