import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

import { appendSetCookieHeaders, getSetCookieHeaders, setAccessTokenCookieOnResponse } from "@/lib/auth-cookies";
import { ACCESS_TOKEN_COOKIE, REQUEST_PATH_HEADER } from "@/lib/auth";
import { PUBLIC_API_URL, resolveApiUrl } from "@/lib/env";
import { DEFAULT_LOCALE, homePath, LOCALE_HEADER, LOCALES } from "@/lib/i18n/config";
import { verifyAccessToken } from "@/lib/jwt-verify";
import { logError } from "@/lib/log";
import { REQUEST_ID_HEADER, requestIdOf } from "@/lib/request-id";
import { canUseAdminPanel } from "@/lib/roles";
import { safeAdminPath } from "@/lib/safe-path";

const ADMIN_PREFIX = "/admin";
const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

export const config = {
  // Static files need neither authentication nor a nonce. Route handlers under
  // /api check the session themselves.
  matcher: ["/((?!api/|_next/static|_next/image|favicon.ico).*)"],
};

export async function proxy(request: NextRequest) {
  const httpsRedirect = redirectToHttps(request);
  if (httpsRedirect) {
    return httpsRedirect;
  }

  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const csp = contentSecurityPolicy(nonce, !isLoopback(request));
  // Next.js reads the nonce from the request's CSP header while rendering.
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  const requestId = requestIdOf(request.headers);
  requestHeaders.set(REQUEST_ID_HEADER, requestId);
  requestHeaders.set("Content-Security-Policy", csp);

  const { pathname } = request.nextUrl;
  if (pathname === `/${DEFAULT_LOCALE}`) {
    // One address per page, so search engines do not see duplicates.
    return NextResponse.redirect(new URL("/", request.url), 308);
  }
  // Only the address may decide this, not a header sent by the client.
  requestHeaders.delete(LOCALE_HEADER);
  const locale = LOCALES.find((candidate) => pathname === homePath(candidate) || pathname.startsWith(`/${candidate}/`));
  if (locale) {
    requestHeaders.set(LOCALE_HEADER, locale);
  }
  requestHeaders.set(REQUEST_PATH_HEADER, `${pathname}${request.nextUrl.search}`);
  const isAdminRoute = pathname === ADMIN_PREFIX || pathname.startsWith(`${ADMIN_PREFIX}/`);
  let token = request.cookies.get(ACCESS_TOKEN_COOKIE)?.value ?? "";
  let refreshed: RefreshResult | null = null;
  if (isAdminRoute || pathname === "/login") {
    refreshed = await refreshNearExpiry(request, token, requestId);
    if (refreshed?.accessToken) {
      token = refreshed.accessToken;
      // The page rendered by this request must see the new token too.
      request.cookies.set(ACCESS_TOKEN_COOKIE, token);
      requestHeaders.set("cookie", request.cookies.toString());
    }
  }

  let response: NextResponse;
  if (isAdminRoute) {
    response = await handleAdminRoute(request, requestHeaders, token);
  } else if (pathname === "/login") {
    response = await handleLoginRoute(request, requestHeaders, token);
  } else if (locale && pathname === homePath(locale)) {
    // Every language shares one page, which reads the language from the header.
    response = NextResponse.rewrite(new URL(`/${request.nextUrl.search}`, request.url), { request: { headers: requestHeaders } });
  } else {
    response = NextResponse.next({ request: { headers: requestHeaders } });
  }

  if (refreshed?.accessToken) {
    setAccessTokenCookieOnResponse(response, refreshed.accessToken);
  }
  if (refreshed) {
    appendSetCookieHeaders(response, refreshed.setCookies);
  }

  response.headers.set("Content-Security-Policy", csp);
  response.headers.set(REQUEST_ID_HEADER, requestId);
  response.headers.set("Permissions-Policy", "geolocation=(), microphone=(), camera=()");
  return response;
}

function publicHost(request: NextRequest): string {
  const forwardedHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  return forwardedHost || request.headers.get("host") || request.nextUrl.host;
}

/**
 * Loopback hosts are exempt from HTTPS so `npm run start` and the container
 * healthcheck work without a TLS proxy in front.
 */
function isLoopback(request: NextRequest): boolean {
  return isLoopbackHost(publicHost(request).replace(/:\d+$/, ""));
}

/** Every name under .localhost means this machine (RFC 6761). It stands for other sites in development. */
function isLoopbackHost(host: string): boolean {
  return LOOPBACK_HOSTS.has(host) || host.endsWith(".localhost");
}

function redirectToHttps(request: NextRequest): NextResponse | null {
  if (
    process.env.NODE_ENV !== "production" ||
    request.headers.get("x-forwarded-proto") === "https" ||
    isLoopback(request)
  ) {
    return null;
  }
  return NextResponse.redirect(`https://${publicHost(request)}${request.nextUrl.pathname}${request.nextUrl.search}`);
}

function contentSecurityPolicy(nonce: string, upgradeRequests: boolean): string {
  const production = process.env.NODE_ENV === "production";
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${production ? "" : " 'unsafe-eval'"}`,
    // React and the animation library set style attributes, which cannot carry a nonce.
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https:",
    "font-src 'self'",
    `connect-src 'self' ${new URL(PUBLIC_API_URL).origin}${production ? "" : " ws:"}`,
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
    ...(production && upgradeRequests ? ["upgrade-insecure-requests"] : []),
  ].join("; ");
}

async function handleAdminRoute(request: NextRequest, headers: Headers, token: string): Promise<NextResponse> {
  const payload = token ? await verifyAccessToken(token) : null;
  if (!payload) {
    // Bring the visitor back to the page they asked for after signing in.
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("next", safeAdminPath(`${request.nextUrl.pathname}${request.nextUrl.search}`));
    const response = NextResponse.redirect(loginUrl);
    response.cookies.delete(ACCESS_TOKEN_COOKIE);
    return response;
  }
  if (!canUseAdminPanel(payload.roles)) {
    return NextResponse.rewrite(new URL("/403", request.url), { status: 403, request: { headers } });
  }
  return NextResponse.next({ request: { headers } });
}

async function handleLoginRoute(request: NextRequest, headers: Headers, token: string): Promise<NextResponse> {
  // The API rejected a token that looks valid here, because its session was ended
  // on another device. Sending the visitor back to /admin would loop.
  const ended = request.nextUrl.searchParams.has("ended");
  const payload = token && !ended ? await verifyAccessToken(token) : null;
  if (canUseAdminPanel(payload?.roles)) {
    return NextResponse.redirect(new URL(safeAdminPath(request.nextUrl.searchParams.get("next")), request.url));
  }
  const response = NextResponse.next({ request: { headers } });
  if (token && !payload) {
    response.cookies.delete(ACCESS_TOKEN_COOKIE);
  }
  return response;
}

type RefreshResult = {
  accessToken: string | null;
  setCookies: string[];
};

async function refreshNearExpiry(request: NextRequest, token: string, requestId: string): Promise<RefreshResult | null> {
  const cookie = request.headers.get("cookie");
  if (!cookie) {
    return null;
  }
  if (token) {
    const payload = await verifyAccessToken(token);
    if ((payload?.exp ?? 0) > Date.now() / 1000 + 60) {
      return null;
    }
  }

  try {
    const upstream = await fetch(resolveApiUrl("/api/auth/refresh"), {
      method: "POST",
      headers: {
        Accept: "application/json",
        Cookie: cookie,
        "X-Forwarded-For": request.headers.get("x-forwarded-for") ?? "",
        [REQUEST_ID_HEADER]: requestId,
      },
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });
    const setCookies = getSetCookieHeaders(upstream);
    if (!upstream.ok) {
      return { accessToken: null, setCookies };
    }
    const payload: unknown = await upstream.json();
    const accessToken =
      payload && typeof payload === "object" && "accessToken" in payload && typeof payload.accessToken === "string"
        ? payload.accessToken
        : null;
    return { accessToken, setCookies };
  } catch (error) {
    logError("session_refresh_failed", error, { request_id: requestId });
    return null;
  }
}
