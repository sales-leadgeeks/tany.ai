import { cookies } from "next/headers";

import { ApiError } from "./api-client";
import { getSetCookieHeaders } from "./auth-cookies";
import { resolveApiUrl } from "./env";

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
  return requestAuth<null>("/api/auth/logout", {
    method: "POST",
  });
}

async function requestAuth<T>(path: string, init: { method: string; body?: unknown }): Promise<AuthRequestResult<T>> {
  const cookieStore = await cookies();
  const requestHeaders = new Headers({ Accept: "application/json" });
  const cookieHeader = cookieStore.toString();
  if (cookieHeader) {
    requestHeaders.set("Cookie", cookieHeader);
  }

  let requestBody: string | undefined;
  if (init.body !== undefined) {
    requestBody = JSON.stringify(init.body);
    requestHeaders.set("Content-Type", "application/json");
  }

  // Call the API directly. Looping back through this app would derive the target
  // from the request's Host header, which the client controls.
  const response = await fetch(resolveApiUrl(path), {
    method: init.method,
    headers: requestHeaders,
    body: requestBody,
    cache: "no-store",
  });

  const contentType = response.headers.get("content-type") ?? "";
  const isJson = contentType.includes("application/json");
  const payload = isJson ? await response.json() : null;

  if (!response.ok) {
    const body = isJson && payload && typeof payload === "object" && "error" in payload
      ? (payload as { error?: { message?: string; code?: string; details?: unknown } }).error
      : undefined;
    throw new ApiError(body?.message ?? "request failed", response.status, body);
  }

  return { data: payload as T, setCookies: getSetCookieHeaders(response) };
}
