import { describe, expect, it } from "vitest";

import {
  formatKnowledgePriceRange,
  formatPriceRange,
  formatRelativeTime,
  initialsFromName,
} from "./format";

describe("formatPriceRange", () => {
  it("formats min and max with the currency once", () => {
    expect(formatPriceRange({ min: 5000000, max: 20000000, currency: "IDR" })).toBe(
      "IDR 5.000.000 – 20.000.000",
    );
  });

  it("formats min only", () => {
    expect(formatPriceRange({ min: 5000000, currency: "IDR" })).toBe("Mulai IDR 5.000.000");
  });

  it("formats max only", () => {
    expect(formatPriceRange({ max: 20000000, currency: "IDR" })).toBe("Hingga IDR 20.000.000");
  });

  it("falls back when both are missing", () => {
    expect(formatPriceRange({})).toBe("Hubungi untuk harga");
    expect(formatPriceRange({ min: null, max: null })).toBe("Hubungi untuk harga");
  });

  it("defaults the currency to IDR", () => {
    expect(formatPriceRange({ min: 1000 })).toBe("Mulai IDR 1.000");
  });

  it("supports other currencies", () => {
    expect(formatPriceRange({ min: 100, max: 2500, currency: "USD" })).toBe(
      "USD 100 – 2.500",
    );
  });
});

describe("formatKnowledgePriceRange", () => {
  it("formats two prefixed entries without doubling the prefix", () => {
    expect(formatKnowledgePriceRange(["IDR 5000000", "IDR 20000000"])).toBe(
      "IDR 5.000.000 – 20.000.000",
    );
  });

  it("formats a single entry as a plain amount", () => {
    expect(formatKnowledgePriceRange(["IDR 5000000"])).toBe("IDR 5.000.000");
  });

  it("handles entries without a currency prefix", () => {
    expect(formatKnowledgePriceRange(["5000000", "20000000"])).toBe(
      "IDR 5.000.000 – 20.000.000",
    );
  });

  it("uses the given currency", () => {
    expect(formatKnowledgePriceRange(["USD 100", "USD 2500"], "USD")).toBe(
      "USD 100 – 2.500",
    );
  });

  it("returns raw strings joined when an entry is not numeric", () => {
    expect(formatKnowledgePriceRange(["IDR 180Jt", "IDR 5000000"])).toBe(
      "IDR 180Jt – IDR 5000000",
    );
    expect(formatKnowledgePriceRange(["Negotiable"])).toBe("Negotiable");
  });

  it("returns an empty string for empty or missing input", () => {
    expect(formatKnowledgePriceRange([])).toBe("");
    expect(formatKnowledgePriceRange(undefined)).toBe("");
  });
});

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

describe("formatRelativeTime", () => {
  const now = Date.parse("2026-12-24T12:00:00Z");
  it.each([
    ["2026-12-24T11:59:40Z", "Baru saja"],
    ["2026-12-24T11:55:00Z", "5 menit yang lalu"],
    ["2026-12-24T09:00:00Z", "3 jam yang lalu"],
    ["2026-12-23T11:00:00Z", "kemarin"],
    ["2026-12-20T12:00:00Z", "4 hari yang lalu"],
    ["2026-12-01T12:00:00Z", "1 Des 2026"],
    ["bukan tanggal", "–"],
  ])("formats %s", (value, expected) => {
    expect(formatRelativeTime(value, now)).toBe(expected);
  });
});
