import { describe, expect, it } from "vitest";

import { initialsFromName } from "./format";

describe("initialsFromName", () => {
  it("uses the first two letters of a single word", () => {
    expect(initialsFromName("tany")).toBe("TA");
    expect(initialsFromName("Budi")).toBe("BU");
  });

  it("uses the first letters of the first two words", () => {
    expect(initialsFromName("Budi Santoso")).toBe("BS");
    expect(initialsFromName("  ani  maya  lestari ")).toBe("AM");
  });

  it("returns TA for empty input", () => {
    expect(initialsFromName("")).toBe("TA");
  });
});
