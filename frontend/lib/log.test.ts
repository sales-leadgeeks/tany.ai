import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { logError, redact } from "./log";
import { requestIdOf } from "./request-id";

describe("logError", () => {
  const write = vi.spyOn(console, "error");
  beforeEach(() => void write.mockImplementation(() => {}));
  afterEach(() => write.mockReset());

  it("writes one line of JSON with the request and the cause", () => {
    const error = new TypeError("fetch failed", { cause: new Error("connect ECONNREFUSED 10.0.0.5:8080") });
    logError("action_failed", error, { request_id: "req-1" });
    const line = write.mock.calls[0][0] as string;
    expect(line).not.toContain("\n");
    expect(JSON.parse(line)).toMatchObject({
      level: "ERROR",
      msg: "action_failed",
      request_id: "req-1",
      error: "fetch failed",
      cause: "connect ECONNREFUSED 10.0.0.5:8080",
    });
  });

  it("masks personal data everywhere, including the stack", () => {
    logError("x", new Error("no user sari@example.com"), { detail: "call 081234567890" });
    expect(write.mock.calls[0][0]).not.toMatch(/sari|0812/);
  });
});

describe("redact", () => {
  it.each([
    ["postgres://app:secret@db.example.com/x", "postgres://[credentials]@db.example.com/x"],
    ["Authorization: Bearer abc.def", "Authorization: Bearer [token]"],
    ["hubungi +62 812-3456-7890 ya", "hubungi [phone] ya"],
    ["2026-12-24T16:05:00Z", "2026-12-24T16:05:00Z"],
    ["/admin/services/019b0c4e-7f7c-7d3a-9a33-0a1b2c3d4e5f", "/admin/services/019b0c4e-7f7c-7d3a-9a33-0a1b2c3d4e5f"],
  ])("%s", (text, expected) => {
    expect(redact(text)).toBe(expected);
  });
});

describe("requestIdOf", () => {
  it("keeps a harmless ID and replaces anything else", () => {
    expect(requestIdOf(new Headers({ "X-Request-ID": "edge-1.a_b" }))).toBe("edge-1.a_b");
    for (const bad of ["", "a b", "<x>", "a".repeat(129)]) {
      expect(requestIdOf(new Headers({ "X-Request-ID": bad }))).toMatch(/^[0-9a-f-]{36}$/);
    }
  });
});
