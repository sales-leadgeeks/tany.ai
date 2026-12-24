import { afterEach, describe, expect, it, vi } from "vitest";

import { getVisitorToken, hasVisitorToken, visitorHeaders } from "./visitor";

describe("visitor token", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it("is created once and then reused", () => {
    expect(hasVisitorToken()).toBe(false);
    const token = getVisitorToken();
    // 32 random bytes in the format the API accepts.
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(getVisitorToken()).toBe(token);
    expect(visitorHeaders()).toEqual({ "X-Visitor-Token": token });
    expect(hasVisitorToken()).toBe(true);
  });

  it("replaces a damaged value", () => {
    localStorage.setItem("tany_visitor_token", "nope");
    expect(getVisitorToken()).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it("stays stable while storage is blocked", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(getVisitorToken()).toBe(getVisitorToken());
  });
});
