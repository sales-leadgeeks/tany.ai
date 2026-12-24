import { describe, expect, it } from "vitest";

import { safeAdminPath } from "./safe-path";

describe("safeAdminPath", () => {
  it("keeps admin paths and their query", () => {
    expect(safeAdminPath("/admin/leads?q=siti&page=2")).toBe("/admin/leads?q=siti&page=2");
    expect(safeAdminPath("/admin")).toBe("/admin");
  });

  it.each([
    null,
    "",
    "/",
    "/login",
    "/administrator",
    "https://evil.example/admin",
    "//evil.example/admin",
    "/\\evil.example/admin",
    "javascript:alert(1)",
    "/admin/../login",
    "http://[",
  ])("falls back for %s", (value) => {
    expect(safeAdminPath(value)).toBe("/admin");
  });
});
