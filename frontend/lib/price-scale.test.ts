import { describe, expect, it } from "vitest";

import { createPriceScale } from "./price-scale";

describe("createPriceScale", () => {
  it("puts all prices on one scale with round steps", () => {
    const scale = createPriceScale([["IDR 5000000", "IDR 20000000"], ["IDR 2500000"], undefined]);
    expect(scale).toMatchObject({ currency: "IDR", end: 20_000_000, ticks: [0, 5_000_000, 10_000_000, 15_000_000, 20_000_000] });
    expect(scale?.spans).toEqual([{ from: 0.25, to: 1 }, { from: 0.125, to: 0.125 }, null]);
  });

  it("ends at or after the highest price", () => {
    const scale = createPriceScale([["USD 90"], ["USD 730.5"]]);
    expect(scale?.end).toBe(800);
    expect(scale?.ticks).toEqual([0, 200, 400, 600, 800]);
  });

  it.each([
    ["one price has nothing to be compared with", [["IDR 100"], undefined]],
    ["currencies differ", [["IDR 100"], ["USD 100"]]],
    ["prices are words", [["Hubungi kami"], ["IDR 100"]]],
    ["everything is free", [["IDR 0"], ["IDR 0"]]],
  ])("does not exist when %s", (_, prices) => {
    expect(createPriceScale(prices as (string[] | undefined)[])).toBeNull();
  });
});
