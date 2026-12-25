// @vitest-environment node
import { SignJWT } from "jose";
import { NextResponse } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ensureAdminUser, ForbiddenError, getCurrentUser, MissingAccessTokenError, requireAdminOrRedirect, requireInstallationAdmin, setAccessTokenCookie } from "./auth";
import { changePasswordRequest, loginRequest, logoutAllRequest, refreshRequest } from "./auth-api";
import { applySetCookieHeaders, getSetCookieHeaders, setAccessTokenCookieOnResponse } from "./auth-cookies";

const SECRET = "test-secret-that-is-long-enough-123456";
const jar = new Map<string, Record<string, unknown>>();
let incoming = new Headers();

vi.mock("next/headers", () => ({
  headers: async () => incoming,
  cookies: async () => ({
    get: (name: string) => jar.get(name),
    set: (cookie: { name: string }) => void jar.set(cookie.name, cookie),
    toString: () => [...jar.values()].map(({ name, value }) => `${name}=${value}`).join("; "),
  }),
}));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`redirect ${url}`);
  },
}));

async function signIn(roles: unknown, expiresIn = 900, secret = SECRET): Promise<string> {
  const value = await new SignJWT({ email: "a@example.com", roles })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject("1")
    .setExpirationTime(Math.floor(Date.now() / 1000) + expiresIn)
    .sign(new TextEncoder().encode(secret));
  jar.set("ta_access", { name: "ta_access", value });
  return value;
}

beforeEach(() => {
  jar.clear();
  incoming = new Headers();
  vi.stubEnv("JWT_SECRET", SECRET);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("who may see what", () => {
  it("nobody without a session", async () => {
    expect(await getCurrentUser()).toBeNull();
    await expect(ensureAdminUser()).rejects.toThrow(MissingAccessTokenError);
    await expect(requireAdminOrRedirect()).rejects.toThrow("redirect /login");
  });

  it("nobody with a token that expired or was signed by somebody else", async () => {
    await signIn(["admin"], -10);
    expect(await getCurrentUser()).toBeNull();
    await signIn(["admin"], 900, "another-secret-that-is-long-enough-1");
    expect(await getCurrentUser()).toBeNull();
  });

  it.each([[["editor"]], [[]], ["admin"], [undefined]])("no panel for the roles %j", async (roles) => {
    await signIn(roles);
    await expect(ensureAdminUser()).rejects.toThrow(ForbiddenError);
    await expect(requireAdminOrRedirect()).rejects.toThrow("redirect /403");
  });

  it("the panel for the admin of a site, without the pages of the installation", async () => {
    await signIn(["tenant_admin"]);
    expect(await ensureAdminUser()).toMatchObject({ id: "1", email: "a@example.com" });
    await expect(requireInstallationAdmin()).rejects.toThrow("redirect /403");
    await signIn(["admin"]);
    expect(await requireInstallationAdmin()).toMatchObject({ roles: ["admin"] });
  });
});

describe("the access token cookie", () => {
  it("cannot be read by scripts, only travels over HTTPS and ends with the token", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const token = await signIn(["admin"], 600);
    await setAccessTokenCookie(token);
    expect(jar.get("ta_access")).toMatchObject({ httpOnly: true, secure: true, sameSite: "lax", path: "/" });
    expect(jar.get("ta_access")?.maxAge).toBeGreaterThan(590);

    const response = NextResponse.next();
    setAccessTokenCookieOnResponse(response, token);
    const header = response.headers.get("set-cookie") ?? "";
    for (const attribute of ["HttpOnly", "Secure", "SameSite=lax", "Path=/", "Max-Age="]) expect(header).toContain(attribute);
  });

  it("allows HTTP only when that is asked for", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("ALLOW_INSECURE_AUTH_COOKIE", "true");
    await setAccessTokenCookie(await signIn(["admin"]));
    expect(jar.get("ta_access")).toMatchObject({ secure: false });
  });
});

describe("cookies of the API", () => {
  it("keep every attribute on their way to the browser", async () => {
    await applySetCookieHeaders([
      "__Host-refresh=abc=def; Path=/; Max-Age=3600; HttpOnly; Secure; SameSite=Strict",
      "old=; Expires=Thu, 01 Jan 1970 00:00:00 GMT; Domain=example.com; SameSite=weird; Partitioned",
      "nonsense",
    ]);
    expect(jar.get("__Host-refresh")).toEqual({ name: "__Host-refresh", value: "abc=def", path: "/", maxAge: 3600, httpOnly: true, secure: true, sameSite: "strict" });
    expect(jar.get("old")).toEqual({ name: "old", value: "", expires: new Date(0), domain: "example.com", sameSite: "lax" });
    expect(jar.size).toBe(2);
  });

  it("are told apart when a server joins them with commas", () => {
    const headers = new Headers({ "set-cookie": "a=1; Expires=Thu, 01 Jan 2026 00:00:00 GMT, b=2; Path=/" });
    const response = { headers: { get: (name: string) => headers.get(name) } } as unknown as Response;
    expect(getSetCookieHeaders(response)).toEqual(["a=1; Expires=Thu, 01 Jan 2026 00:00:00 GMT", " b=2; Path=/"]);
  });
});

describe("requests about the session", () => {
  const api = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();
  const sent = () => {
    const [url, init] = api.mock.calls[0];
    return { path: new URL(url).pathname, headers: new Headers(init.headers), body: init.body, method: init.method };
  };

  beforeEach(() => {
    api.mockReset();
    api.mockImplementation(async () => Response.json({ accessToken: "new" }, { headers: { "Set-Cookie": "__Host-refresh=next; HttpOnly" } }));
    vi.stubGlobal("fetch", api);
  });

  it("carry the cookies, the address of the visitor and the request ID", async () => {
    jar.set("__Host-refresh", { name: "__Host-refresh", value: "abc" });
    incoming = new Headers({ "x-forwarded-for": "203.0.113.7", "x-request-id": "req-1" });
    expect(await refreshRequest()).toEqual({ data: { accessToken: "new" }, setCookies: ["__Host-refresh=next; HttpOnly"] });
    const { path, headers, method } = sent();
    expect([method, path]).toEqual(["POST", "/api/auth/refresh"]);
    expect([headers.get("cookie"), headers.get("x-forwarded-for"), headers.get("x-request-id")]).toEqual(["__Host-refresh=abc", "203.0.113.7", "req-1"]);
  });

  it("send secrets in the body, never in the address", async () => {
    await loginRequest("a@example.com", "rahasia");
    expect(sent()).toMatchObject({ path: "/api/auth/login", body: JSON.stringify({ email: "a@example.com", password: "rahasia" }) });
    api.mockClear();
    await changePasswordRequest("token", "lama", "baru");
    expect(sent().body).toBe(JSON.stringify({ currentPassword: "lama", newPassword: "baru" }));
    expect(api.mock.calls[0][0]).not.toContain("?");
  });

  it("fail when the API says so", async () => {
    api.mockImplementation(async () => Response.json({ error: { message: "nope", code: "UNAUTHORIZED" } }, { status: 401 }));
    await expect(logoutAllRequest("token")).rejects.toMatchObject({ status: 401, code: "UNAUTHORIZED" });
  });
});
