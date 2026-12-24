import { resolveApiUrl } from "./env";

export type ApiRequestInit = {
  method?: string;
  body?: unknown;
  token?: string | null;
  headers?: HeadersInit;
  withAuth?: boolean;
  cache?: RequestCache;
  /** Next.js data cache options; replaces cache when set. */
  next?: NextFetchRequestConfig;
};

export type ApiErrorBody = {
  code?: string;
  message?: string;
  details?: unknown;
};

export class ApiError extends Error {
  status: number;
  code?: string;
  details?: unknown;

  constructor(message: string, status: number, body?: ApiErrorBody) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = body?.code;
    this.details = body?.details;
  }
}

export function isApiError(error: unknown): error is ApiError {
  return error instanceof ApiError;
}

/**
 * Calls the API and returns the raw response. On the server it attaches the
 * admin session and refreshes it once when it has expired.
 */
export async function apiRequest(path: string, init: ApiRequestInit = {}): Promise<Response> {
  const { method = "GET", body, token, headers, withAuth = true, cache = "no-store", next } = init;

  const requestHeaders = new Headers(headers ?? {});
  if (!requestHeaders.has("Accept")) {
    requestHeaders.set("Accept", "application/json");
  }

  let requestBody: BodyInit | undefined;
  if (body !== undefined) {
    if (body instanceof FormData || body instanceof URLSearchParams) {
      requestBody = body;
    } else {
      requestBody = JSON.stringify(body);
      if (!requestHeaders.has("Content-Type")) {
        requestHeaders.set("Content-Type", "application/json");
      }
    }
  }

  const send = (authToken: string | null): Promise<Response> => {
    const requestHeadersWithAuth = new Headers(requestHeaders);
    if (authToken) {
      requestHeadersWithAuth.set("Authorization", `Bearer ${authToken}`);
    }
    return fetch(resolveApiUrl(path), {
      method,
      headers: requestHeadersWithAuth,
      body: requestBody,
      // Next.js rejects a request that sets both.
      ...(next ? { next } : { cache }),
    });
  };

  let bearer = await resolveAuthToken(token, withAuth);
  if (!withAuth || token !== undefined || typeof window !== "undefined") {
    return send(bearer);
  }

  const { accessTokenNeedsRefresh, refreshServerAuthToken } = await import("./api-client-server");
  if (bearer && (await accessTokenNeedsRefresh(bearer))) {
    bearer = (await refreshServerAuthToken()) ?? bearer;
  }
  const response = await send(bearer);
  if (response.status !== 401) {
    return response;
  }
  const refreshed = await refreshServerAuthToken();
  return refreshed && refreshed !== bearer ? send(refreshed) : response;
}

export async function apiFetch<T = unknown>(path: string, init: ApiRequestInit = {}): Promise<T> {
  const response = await apiRequest(path, init);
  const isJson = (response.headers.get("content-type") ?? "").includes("application/json");
  const payload = isJson ? await response.json() : await response.text();

  if (!response.ok) {
    if (isJson && payload && typeof payload === "object" && "error" in payload) {
      const body = (payload as { error: ApiErrorBody }).error;
      throw new ApiError(body.message ?? "request failed", response.status, body);
    }
    // A proxy in front of the API answers with HTML; never show that to people.
    throw new ApiError("request failed", response.status);
  }

  return payload as T;
}

async function resolveAuthToken(
  token: string | null | undefined,
  withAuth: boolean,
): Promise<string | null> {
  if (token !== undefined) {
    return token;
  }
  if (!withAuth) {
    return null;
  }
  if (typeof window !== "undefined") {
    return null;
  }
  const { resolveServerAuthToken } = await import("./api-client-server");
  return resolveServerAuthToken();
}
