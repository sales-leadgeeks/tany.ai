// @vitest-environment node
import { SignJWT } from "jose";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { proxy } from "./proxy";

const SECRET = "test-secret-that-is-long-enough-123456";

function token(roles: string[], expiresInSeconds = 900): Promise<string> {
  return new SignJWT({ email: "a@example.com", roles, ver: 0 })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject("1")
    .setExpirationTime(Math.floor(Date.now() / 1000) + expiresInSeconds)
    .sign(new TextEncoder().encode(SECRET));
}

/** Runs the proxy for a page of https://site.example. */
async function visit(path: string, { cookie = "", headers = {} }: { cookie?: string; headers?: Record<string, string> } = {}) {
  const response = await proxy(
    new NextRequest(`https://site.example${path}`, {
      headers: { host: "site.example", "x-forwarded-proto": "https", ...(cookie ? { cookie } : {}), ...headers },
    }),
  );
  // Next.js passes changed request headers to the page this way.
  const forwarded = (name: string) => response.headers.get(`x-middleware-request-${name}`);
  return { response, forwarded, location: response.headers.get("location"), rewrite: response.headers.get("x-middleware-rewrite") };
}

const api = vi.fn<typeof fetch>();

beforeEach(() => {
  vi.stubEnv("JWT_SECRET", SECRET);
  vi.stubEnv("NODE_ENV", "production");
  vi.stubGlobal("fetch", api);
  api.mockReset();
  api.mockRejectedValue(new Error("no request expected"));
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("the admin panel", () => {
  it("sends visitors without a session to the login, and back afterwards", async () => {
    const { location, response } = await visit("/admin/leads?q=sari");
    expect(location).toBe("https://site.example/login?next=%2Fadmin%2Fleads%3Fq%3Dsari");
    expect(response.headers.get("content-security-policy")).toBeTruthy();
  });

  it.each([
    ["a token signed by somebody else", "eyJhbGciOiJIUzI1NiJ9.eyJyb2xlcyI6WyJhZG1pbiJdLCJleHAiOjk5OTk5OTk5OTl9.c2lnbmF0dXJl"],
    ["garbage", "not-a-token"],
  ])("does not accept %s, and forgets it", async (_name, value) => {
    const { location, response } = await visit("/admin", { cookie: `ta_access=${value}` });
    expect(location).toContain("/login");
    expect(response.headers.get("set-cookie")).toMatch(/ta_access=;/);
  });

  it("shows accounts without the role a 403", async () => {
    const { response, rewrite } = await visit("/admin", { cookie: `ta_access=${await token(["editor"])}` });
    expect(response.status).toBe(403);
    expect(rewrite).toBe("https://site.example/403");
  });

  it.each([["admin"], ["tenant_admin"]])("lets the role %s in", async (role) => {
    const { location, forwarded } = await visit("/admin/skills?x=1", { cookie: `ta_access=${await token([role])}` });
    expect(location).toBeNull();
    expect(forwarded("x-request-path")).toBe("/admin/skills?x=1");
    expect(api).not.toHaveBeenCalled();
  });

  it("does not mistake other addresses for the panel", async () => {
    expect((await visit("/administrator")).location).toBeNull();
  });
});

describe("an expiring session", () => {
  const session = async (seconds: number) => `ta_access=${await token(["admin"], seconds)}; __Host-refresh=old`;

  it("is renewed before the page renders", async () => {
    const fresh = await token(["admin"]);
    api.mockResolvedValue(Response.json({ accessToken: fresh }, { headers: { "Set-Cookie": "__Host-refresh=new; HttpOnly" } }));
    const { response, forwarded, location } = await visit("/admin", {
      cookie: await session(30),
      headers: { "x-forwarded-for": "203.0.113.7", "x-request-id": "req-1" },
    });
    expect(location).toBeNull();
    const [url, init] = api.mock.calls[0];
    expect(String(url)).toMatch(/\/api\/auth\/refresh$/);
    expect(init?.headers).toMatchObject({ "X-Forwarded-For": "203.0.113.7", "x-request-id": "req-1" });
    // The page of this very request gets the new token, and so does the browser.
    expect(forwarded("cookie")).toContain(fresh);
    const cookies = response.headers.getSetCookie().join("\n");
    expect(cookies).toContain(`ta_access=${fresh}`);
    expect(cookies).toContain("__Host-refresh=new");
  });

  it("is left alone while it lasts", async () => {
    await visit("/admin", { cookie: await session(600) });
    expect(api).not.toHaveBeenCalled();
  });

  it("goes on when the API cannot be reached, and says so in the log", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const { location } = await visit("/admin", { cookie: await session(30) });
    expect(location).toBeNull();
    expect(log.mock.calls[0][0]).toContain("session_refresh_failed");
  });

  it("ends when the API refuses to renew it", async () => {
    api.mockResolvedValue(new Response("{}", { status: 401, headers: { "Set-Cookie": "__Host-refresh=; Max-Age=0" } }));
    const { location, response } = await visit("/admin", { cookie: "__Host-refresh=stolen" });
    expect(location).toContain("/login");
    expect(response.headers.getSetCookie().join()).toContain("__Host-refresh=; Max-Age=0");
  });
});

describe("the login page", () => {
  it("is skipped by those who are signed in, without leaving the site", async () => {
    const cookie = `ta_access=${await token(["admin"])}`;
    expect((await visit("/login?next=%2Fadmin%2Fleads", { cookie })).location).toBe("https://site.example/admin/leads");
    expect((await visit("/login?next=https%3A%2F%2Fevil.example", { cookie })).location).toBe("https://site.example/admin");
    // The API ended this session, so going back would loop.
    expect((await visit("/login?ended=1", { cookie })).location).toBeNull();
  });
});

describe("languages", () => {
  it("come from the address, never from the client", async () => {
    expect((await visit("/")).forwarded("x-locale")).toBe("id");
    const english = await visit("/en?x=1", { headers: { "x-locale": "id" } });
    expect(english.forwarded("x-locale")).toBe("en");
    expect(english.rewrite).toBe("https://site.example/?x=1");
    expect((await visit("/login", { headers: { "x-locale": "en" } })).forwarded("x-locale")).toBeNull();
    const duplicate = await visit("/id");
    expect([duplicate.response.status, duplicate.location]).toEqual([308, "https://site.example/"]);
  });
});

describe("every response", () => {
  it("has a policy with a fresh nonce that the page knows", async () => {
    const [first, second] = [await visit("/"), await visit("/")];
    const nonce = first.forwarded("x-nonce");
    const policy = first.response.headers.get("content-security-policy");
    expect(policy).toContain(`'nonce-${nonce}' 'strict-dynamic'`);
    expect(policy).toContain("frame-ancestors 'none'");
    expect(policy).toContain("upgrade-insecure-requests");
    expect(policy).not.toContain("unsafe-eval");
    expect(second.forwarded("x-nonce")).not.toBe(nonce);
  });

  it("carries the request ID", async () => {
    const { response, forwarded } = await visit("/", { headers: { "x-request-id": "edge-1" } });
    expect([response.headers.get("x-request-id"), forwarded("x-request-id")]).toEqual(["edge-1", "edge-1"]);
  });

  it("uses HTTPS, except on this machine", async () => {
    const insecure = { "x-forwarded-proto": "http" };
    expect((await visit("/en?x=1", { headers: insecure })).location).toBe("https://site.example/en?x=1");
    expect((await visit("/", { headers: { ...insecure, "x-forwarded-host": "www.site.example" } })).location).toBe("https://www.site.example/");
    for (const host of ["localhost:3000", "127.0.0.1", "budi.localhost:3001"]) {
      expect((await visit("/", { headers: { ...insecure, host } })).location, host).toBeNull();
    }
  });
});
