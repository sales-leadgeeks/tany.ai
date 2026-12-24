import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

import {
  appendSetCookieHeaders,
  getSetCookieHeaders,
  setAccessTokenCookieOnResponse,
} from "@/lib/auth-cookies";
import { ACCESS_TOKEN_COOKIE } from "@/lib/auth";
import { resolveApiUrl } from "@/lib/env";
import { verifyAccessToken } from "@/lib/jwt-verify";

const ADMIN_PREFIX = "/admin";
const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

function requestHost(request: NextRequest): string {
  const forwarded = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  return forwarded || request.headers.get("host") || request.nextUrl.host;
}

export async function middleware(request: NextRequest) {
  // Generate nonce untuk CSP
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  
  // HTTPS redirect di production. Loopback hosts are exempt so `npm run start`
  // and the container healthcheck work without a TLS proxy in front.
  if (
    process.env.NODE_ENV === "production" &&
    request.headers.get("x-forwarded-proto") !== "https"
  ) {
    const host = requestHost(request);
    if (!LOOPBACK_HOSTS.has(host.replace(/:\d+$/, ""))) {
      return NextResponse.redirect(`https://${host}${request.nextUrl.pathname}${request.nextUrl.search}`);
    }
  }

  const { pathname } = request.nextUrl;

  let token = request.cookies.get(ACCESS_TOKEN_COOKIE)?.value ?? "";

  let response: NextResponse;
  let refreshedCookies: string[] = [];
  let refreshedAccessToken: string | null = null;

  if (pathname.startsWith(ADMIN_PREFIX) || pathname === "/login") {
    const refreshed = await refreshNearExpiry(request, token);
    if (refreshed) {
      refreshedCookies = refreshed.setCookies;
      refreshedAccessToken = refreshed.accessToken;
      if (refreshed.accessToken) {
        token = refreshed.accessToken;
      }
    }
  }

  if (pathname.startsWith(ADMIN_PREFIX)) {
    response = await handleAdminRoute(request, token);
  } else if (pathname === "/login") {
    response = await handleLoginRoute(request, token);
  } else {
    response = NextResponse.next();
  }

  if (refreshedAccessToken) {
    setAccessTokenCookieOnResponse(response, refreshedAccessToken);
  }
  if (refreshedCookies.length > 0) {
    appendSetCookieHeaders(response, refreshedCookies);
  }

  // Set security headers dengan CSP
  const apiOrigin = process.env.NEXT_PUBLIC_API_URL || 
                   process.env.NEXT_PUBLIC_API_BASE_URL || 
                   "http://localhost:8080";
  
  let cspHeader: string;
  
  // Longgarkan CSP untuk halaman login (inline scripts needed)
  if (pathname.startsWith("/login") || pathname.startsWith("/admin/login")) {
    cspHeader = `
      default-src 'self';
      script-src 'self' 'unsafe-inline' 'unsafe-eval';
      style-src 'self' 'unsafe-inline';
      img-src 'self' data: blob: https:;
      font-src 'self' data:;
      connect-src 'self' ${apiOrigin} https://generativelanguage.googleapis.com https://*.apn.leapcell.dev;
      frame-ancestors 'none';
      base-uri 'self';
      form-action 'self';
      object-src 'none';
      ${process.env.NODE_ENV === "production" ? "upgrade-insecure-requests;" : ""}
    `.replace(/\n/g, "").replace(/\s{2,}/g, " ").trim();
  } else {
    // CSP ketat dengan nonce untuk halaman lainnya
    cspHeader = `
      default-src 'self';
      script-src 'self' 'nonce-${nonce}' 'strict-dynamic' ${process.env.NODE_ENV === "development" ? "'unsafe-eval'" : ""};
      style-src 'self' 'unsafe-inline';
      img-src 'self' data: blob: https:;
      font-src 'self' data:;
      connect-src 'self' ${apiOrigin} https://generativelanguage.googleapis.com https://*.apn.leapcell.dev;
      frame-ancestors 'none';
      base-uri 'self';
      form-action 'self';
      object-src 'none';
      ${process.env.NODE_ENV === "production" ? "upgrade-insecure-requests;" : ""}
    `.replace(/\n/g, "").replace(/\s{2,}/g, " ").trim();
  }

  response.headers.set("Content-Security-Policy", cspHeader);
  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("X-Frame-Options", "DENY");
  response.headers.set("X-XSS-Protection", "1; mode=block");
  response.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  response.headers.set("Permissions-Policy", "geolocation=(), microphone=(), camera=()");
  response.headers.set("x-nonce", nonce);

  return response;
}

export const config = {
  matcher: ["/(.*)"],
};

function createLoginRedirect(request: NextRequest): NextResponse {
  const redirectUrl = new URL("/login", request.url);
  const response = NextResponse.redirect(redirectUrl);
  response.cookies.delete(ACCESS_TOKEN_COOKIE);
  return response;
}

async function handleAdminRoute(request: NextRequest, token: string): Promise<NextResponse> {
  if (!token) {
    return createLoginRedirect(request);
  }

  const payload = await verifyAccessToken(token);
  if (!payload) {
    return createLoginRedirect(request);
  }

  const roles = Array.isArray(payload.roles) ? payload.roles.map((role) => String(role).toLowerCase()) : [];
  if (!roles.includes("admin")) {
    const forbidden = NextResponse.rewrite(new URL("/403", request.url), { status: 403 });
    forbidden.headers.set("x-middleware-cache", "no-cache");
    return forbidden;
  }

  return NextResponse.next();
}

async function handleLoginRoute(request: NextRequest, token: string): Promise<NextResponse> {
  if (!token) {
    return NextResponse.next();
  }
  const payload = await verifyAccessToken(token);
  if (!payload) {
    const response = NextResponse.next();
    response.cookies.delete(ACCESS_TOKEN_COOKIE);
    return response;
  }
  const roles = Array.isArray(payload?.roles) ? payload.roles.map((role) => String(role).toLowerCase()) : [];
  if (roles.includes("admin")) {
    return NextResponse.redirect(new URL(ADMIN_PREFIX, request.url));
  }
  return NextResponse.next();
}

type RefreshResult = {
  accessToken: string | null;
  setCookies: string[];
};

async function refreshNearExpiry(request: NextRequest, token: string): Promise<RefreshResult | null> {
  const cookie = request.headers.get("cookie");
  if (!cookie) {
    return null;
  }

  if (token) {
    const payload = await verifyAccessToken(token);
    const exp = typeof payload?.exp === "number" ? payload.exp : 0;
    if (exp > Math.floor(Date.now() / 1000) + 60) {
      return null;
    }
  }

  try {
    const upstream = await fetch(resolveApiUrl("/api/auth/refresh"), {
      method: "POST",
      headers: { Accept: "application/json", Cookie: cookie },
      cache: "no-store",
    });
    const setCookies = getSetCookieHeaders(upstream);
    if (!upstream.ok) {
      return { accessToken: null, setCookies };
    }

    const contentType = upstream.headers.get("content-type") ?? "";
    const payload = contentType.includes("application/json") ? await upstream.json() : null;
    const accessToken =
      payload && typeof payload === "object" && "accessToken" in payload && typeof payload.accessToken === "string"
        ? payload.accessToken
        : null;
    return { accessToken, setCookies };
  } catch {
    return null;
  }
}
