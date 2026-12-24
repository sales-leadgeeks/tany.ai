import { cookies } from "next/headers";
import type { NextResponse } from "next/server";

import { decodeJwt } from "./jwt";

type HeadersWithGetSetCookie = Headers & {
  getSetCookie?: () => string[];
};

type ForwardedCookie = {
  name: string;
  value: string;
  domain?: string;
  expires?: Date;
  httpOnly?: boolean;
  maxAge?: number;
  path?: string;
  sameSite?: "lax" | "strict" | "none";
  secure?: boolean;
};

export function getSetCookieHeaders(response: Response): string[] {
  const headers = response.headers as HeadersWithGetSetCookie;
  const values = headers.getSetCookie?.() ?? [];
  if (values.length > 0) {
    return values;
  }

  const combined = response.headers.get("set-cookie");
  return combined ? splitSetCookieHeader(combined) : [];
}

export function appendSetCookieHeaders(response: NextResponse, setCookies: string[]): void {
  for (const value of setCookies) {
    response.headers.append("set-cookie", value);
  }
}

export async function applySetCookieHeaders(setCookies: string[]): Promise<void> {
  if (setCookies.length === 0) {
    return;
  }

  const cookieStore = await cookies();
  for (const header of setCookies) {
    const cookie = parseSetCookie(header);
    if (cookie) {
      cookieStore.set(cookie);
    }
  }
}

export function setAccessTokenCookieOnResponse(response: NextResponse, token: string): void {
  const payload = decodeJwt(token);
  const maxAge = payload?.exp ? Math.max(0, payload.exp - Math.floor(Date.now() / 1000)) : undefined;
  const allowInsecureCookie = process.env.ALLOW_INSECURE_AUTH_COOKIE === "true";

  response.cookies.set({
    name: "ta_access",
    value: token,
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production" && !allowInsecureCookie,
    path: "/",
    ...(maxAge === undefined ? {} : { maxAge }),
  });
}

function parseSetCookie(header: string): ForwardedCookie | null {
  const [pair, ...attributes] = header.split(";");
  const separator = pair.indexOf("=");
  if (separator <= 0) {
    return null;
  }

  const cookie: ForwardedCookie = {
    name: pair.slice(0, separator).trim(),
    value: pair.slice(separator + 1).trim(),
  };

  for (const attribute of attributes) {
    const [rawName, ...rawValue] = attribute.trim().split("=");
    const name = rawName.toLowerCase();
    const value = rawValue.join("=").trim();

    switch (name) {
      case "domain":
        cookie.domain = value;
        break;
      case "expires": {
        const expires = new Date(value);
        if (!Number.isNaN(expires.getTime())) {
          cookie.expires = expires;
        }
        break;
      }
      case "httponly":
        cookie.httpOnly = true;
        break;
      case "max-age": {
        const maxAge = Number.parseInt(value, 10);
        if (Number.isFinite(maxAge)) {
          cookie.maxAge = maxAge;
        }
        break;
      }
      case "path":
        cookie.path = value;
        break;
      case "samesite":
        if (value.toLowerCase() === "strict" || value.toLowerCase() === "none") {
          cookie.sameSite = value.toLowerCase() as "strict" | "none";
        } else {
          cookie.sameSite = "lax";
        }
        break;
      case "secure":
        cookie.secure = true;
        break;
      default:
        break;
    }
  }

  return cookie;
}

function splitSetCookieHeader(value: string): string[] {
  return value.split(/,(?=\s*[^;,=\s]+=[^;,]*)/g);
}
