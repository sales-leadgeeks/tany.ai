import { beforeEach, describe, expect, it, vi } from "vitest";

import { adminFetch } from "./admin-client";
import { refreshRequest } from "./auth-api";

const jar = new Map<string, string>();
let readOnly = false;

vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-request-path": "/admin/skills?q=go" }),
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name) } : undefined),
    set: ({ name, value }: { name: string; value: string }) => {
      if (readOnly) throw new Error("Cookies can only be modified in a Server Action or Route Handler.");
      jar.set(name, value);
    },
  }),
}));
vi.mock("./auth-api", () => ({ refreshRequest: vi.fn() }));

const refresh = vi.mocked(refreshRequest);
const fetchMock = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();
const sentTokens = () => fetchMock.mock.calls.map(([, init]) => new Headers(init.headers).get("Authorization"));

describe("adminFetch", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubGlobal("fetch", fetchMock);
    jar.clear();
    jar.set("ta_access", "old");
    readOnly = false;
    fetchMock.mockImplementation(async (_url, init) =>
      new Headers(init.headers).get("Authorization") === "Bearer new"
        ? Response.json({ data: 1 })
        : Response.json({ error: { message: "invalid or expired token" } }, { status: 401 }),
    );
    refresh.mockResolvedValue({
      data: { accessToken: "new", user: { id: "1", email: "a@example.com", roles: ["admin"] } },
      setCookies: ["__Host-refresh=next; Path=/; HttpOnly; Secure"],
    });
  });

  it("renews an expired session once and stores both tokens", async () => {
    await expect(adminFetch("/api/admin/skills")).resolves.toEqual({ data: 1 });
    expect(sentTokens()).toEqual(["Bearer old", "Bearer new"]);
    expect(jar.get("ta_access")).toBe("new");
    expect(jar.get("__Host-refresh")).toBe("next");
  });

  it("sends a page to the login form without using up the refresh token", async () => {
    readOnly = true;
    await expect(adminFetch("/api/admin/skills")).rejects.toMatchObject({
      digest: expect.stringContaining("/login?ended=1&next=%2Fadmin%2Fskills%3Fq%3Dgo"),
    });
    expect(refresh).not.toHaveBeenCalled();
  });

  it("reports the original error when the session cannot be renewed", async () => {
    refresh.mockRejectedValue(new Error("invalid refresh token"));
    await expect(adminFetch("/api/admin/skills")).rejects.toMatchObject({ status: 401, message: "invalid or expired token" });
    expect(fetchMock).toHaveBeenCalledOnce();
  });
});
