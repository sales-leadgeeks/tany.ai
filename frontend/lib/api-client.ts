import { resolveApiUrl } from "./env";

export type ApiRequestInit = {
  method?: string;
  body?: unknown;
  /** Access token for endpoints that need one. */
  token?: string | null;
  headers?: HeadersInit;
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

/** Calls the API and returns the raw response. */
export async function apiRequest(path: string, init: ApiRequestInit = {}): Promise<Response> {
  const { method = "GET", body, token, headers, cache = "no-store", next } = init;

  const requestHeaders = new Headers(headers);
  if (!requestHeaders.has("Accept")) {
    requestHeaders.set("Accept", "application/json");
  }
  if (token) {
    requestHeaders.set("Authorization", `Bearer ${token}`);
  }
  let requestBody: BodyInit | undefined;
  if (body instanceof FormData) {
    requestBody = body;
  } else if (body !== undefined) {
    requestBody = JSON.stringify(body);
    requestHeaders.set("Content-Type", "application/json");
  }

  return fetch(resolveApiUrl(path), {
    method,
    headers: requestHeaders,
    body: requestBody,
    // Next.js rejects a request that sets both.
    ...(next ? { next } : { cache }),
  });
}

/** Calls a public API endpoint and returns the decoded body. */
export async function apiFetch<T = unknown>(path: string, init: ApiRequestInit = {}): Promise<T> {
  return readApiResponse<T>(await apiRequest(path, init));
}

/** Decodes a response, or throws an ApiError when the request failed. */
export async function readApiResponse<T>(response: Response): Promise<T> {
  const isJson = (response.headers.get("content-type") ?? "").includes("application/json");
  const payload = isJson ? await response.json() : await response.text();
  if (response.ok) {
    return payload as T;
  }
  if (isJson && payload && typeof payload === "object" && "error" in payload) {
    const body = (payload as { error: ApiErrorBody }).error;
    throw new ApiError(body.message ?? "request failed", response.status, body);
  }
  // A proxy in front of the API answers with HTML; never show that to people.
  throw new ApiError("request failed", response.status);
}
