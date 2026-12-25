import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { fetchKnowledgeBase } from "./knowledge";

let incoming = new Headers();
vi.mock("next/headers", () => ({ headers: async () => incoming }));

const api = vi.fn<(url: string, init: RequestInit & { next?: object }) => Promise<Response>>();
const sent = (call = 0) => new Headers(api.mock.calls[call][1].headers);

beforeEach(() => {
  api.mockReset();
  api.mockImplementation(async () => Response.json({}));
  vi.stubGlobal("fetch", api);
  vi.stubEnv("KNOWLEDGE_CACHE_SECONDS", "");
  incoming = new Headers({ host: "budi.example", "x-forwarded-proto": "https" });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("fetchKnowledgeBase", () => {
  it("keeps one copy for a minute", async () => {
    await fetchKnowledgeBase();
    expect(api.mock.calls[0][1].next).toEqual({ revalidate: 60, tags: ["knowledge-base"] });
    // Anything that differs per visitor would give each of them a copy of their own.
    expect([sent().get("origin"), sent().get("x-copy-hour"), sent().get("x-request-id")]).toEqual([null, null, null]);
  });

  it.each([["0"], ["-5"], ["soon"]])("understands KNOWLEDGE_CACHE_SECONDS=%s", async (seconds) => {
    vi.stubEnv("KNOWLEDGE_CACHE_SECONDS", seconds);
    await fetchKnowledgeBase();
    const { next, cache } = api.mock.calls[0][1];
    expect(seconds === "0" ? cache : (next as { revalidate: number }).revalidate).toBe(seconds === "0" ? "no-store" : 60);
  });

  it("asks for the site of the visitor, and forgets a deleted one within an hour", async () => {
    vi.useFakeTimers({ now: Date.parse("2026-12-25T10:05:00Z") });
    vi.stubEnv("MULTI_TENANT", "true");
    await fetchKnowledgeBase();
    vi.setSystemTime(Date.parse("2026-12-25T10:55:00Z"));
    await fetchKnowledgeBase();
    vi.setSystemTime(Date.parse("2026-12-25T11:01:00Z"));
    await fetchKnowledgeBase();
    expect(sent().get("origin")).toBe("https://budi.example");
    const stored = [0, 1, 2].map((call) => sent(call).get("x-copy-hour"));
    expect(stored[0]).toBe(stored[1]);
    expect(stored[2]).not.toBe(stored[1]);
  });
});
