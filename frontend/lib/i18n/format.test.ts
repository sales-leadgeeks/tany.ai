import { describe, expect, it } from "vitest";

import { i18nFor } from "@/tests/helpers/render";

const id = i18nFor("id").format;
const en = i18nFor("en").format;

describe("priceRange", () => {
  it.each([
    [{ min: 5000000, max: 20000000, currency: "IDR" }, "IDR 5.000.000 – 20.000.000", "IDR 5,000,000 – 20,000,000"],
    [{ min: 5000000, currency: "IDR" }, "Mulai IDR 5.000.000", "From IDR 5,000,000"],
    [{ max: 20000000, currency: "IDR" }, "Hingga IDR 20.000.000", "Up to IDR 20,000,000"],
    [{}, "Hubungi untuk harga", "Ask for a price"],
    [{ min: null, max: null }, "Hubungi untuk harga", "Ask for a price"],
    [{ min: 1000 }, "Mulai IDR 1.000", "From IDR 1,000"],
    [{ min: 100, max: 2500, currency: "USD" }, "USD 100 – 2.500", "USD 100 – 2,500"],
  ])("formats %j", (range, indonesian, english) => {
    expect(id.priceRange(range)).toBe(indonesian);
    expect(en.priceRange(range)).toBe(english);
  });
});

describe("knowledgePriceRange", () => {
  it.each([
    [["IDR 5000000", "IDR 20000000"], undefined, "IDR 5.000.000 – 20.000.000", "IDR 5,000,000 – 20,000,000"],
    [["IDR 5000000"], undefined, "IDR 5.000.000", "IDR 5,000,000"],
    [["5000000", "20000000"], undefined, "IDR 5.000.000 – 20.000.000", "IDR 5,000,000 – 20,000,000"],
    [["USD 100", "USD 2500"], "USD", "USD 100 – 2.500", "USD 100 – 2,500"],
    // Not numeric: shown as written.
    [["IDR 180Jt", "IDR 5000000"], undefined, "IDR 180Jt – IDR 5000000", "IDR 180Jt – IDR 5000000"],
    [["Negotiable"], undefined, "Negotiable", "Negotiable"],
    [[], undefined, "", ""],
    [undefined, undefined, "", ""],
  ])("formats %j", (range, currency, indonesian, english) => {
    expect(id.knowledgePriceRange(range, currency)).toBe(indonesian);
    expect(en.knowledgePriceRange(range, currency)).toBe(english);
  });
});

describe("relativeTime", () => {
  const now = Date.parse("2026-12-24T12:00:00Z");
  it.each([
    ["2026-12-24T11:59:40Z", "Baru saja", "Just now"],
    ["2026-12-24T11:55:00Z", "5 menit yang lalu", "5 minutes ago"],
    ["2026-12-24T09:00:00Z", "3 jam yang lalu", "3 hours ago"],
    ["2026-12-23T11:00:00Z", "kemarin", "yesterday"],
    ["2026-12-20T12:00:00Z", "4 hari yang lalu", "4 days ago"],
    ["2026-12-01T12:00:00Z", "1 Des 2026", "Dec 1, 2026"],
    ["bukan tanggal", "–", "–"],
  ])("formats %s", (value, indonesian, english) => {
    expect(id.relativeTime(value, now)).toBe(indonesian);
    expect(en.relativeTime(value, now)).toBe(english);
  });
});

describe("numbers and dates", () => {
  it("follows the conventions of the language", () => {
    expect([id.number(1234.5), en.number(1234.5)]).toEqual(["1.234,5", "1,234.5"]);
    expect([id.percent(0.905), en.percent(0.905)]).toEqual(["90,5%", "90.5%"]);
    expect([id.duration(1340), en.duration(1340)]).toEqual(["1,3 detik", "1.3 seconds"]);
    expect([id.duration(900), en.duration(900)]).toEqual(["900 ms", "900 ms"]);
    expect([id.usd(0.38), en.usd(0.38)]).toEqual(["US$0,38", "$0.38"]);
    expect([id.usd(0.00042), en.usd(0.00042)]).toEqual(["US$0,00042", "$0.00042"]);
    expect([id.usd(0), en.usd(0)]).toEqual(["US$0", "$0"]);
    expect([id.list(["A", "B", "C"]), en.list(["A", "B", "C"])]).toEqual(["A, B, dan C", "A, B, and C"]);
  });

  it("shows the owner's local time in both languages", () => {
    const evening = "2026-12-24T16:05:00Z";
    expect(id.dateTime(evening)).toBe("24 Des 2026, 23.05");
    expect(en.dateTime(evening)).toBe("Dec 24, 2026, 23:05");
    expect([id.time(evening), en.time(evening)]).toEqual(["23.05 WIB", "23:05 GMT+7"]);
    expect([id.day("2026-12-24T00:00:00Z"), en.day("2026-12-24T00:00:00Z")]).toEqual(["24 Des", "Dec 24"]);
    expect(id.date(null, "Belum pernah")).toBe("Belum pernah");
  });
});
