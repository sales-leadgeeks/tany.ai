const PRICE = /^([A-Za-z]{3})\s*(\d+(?:\.\d+)?)$/;

export type PriceSpan = { from: number; to: number };
export type PriceScale = {
  currency: string;
  end: number;
  ticks: number[];
  /** Position of each price on the scale, 0 to 1; null for a price that has none. */
  spans: (PriceSpan | null)[];
};

function parse(prices: string[] | undefined): { currency: string; min: number; max: number } | null {
  if (!prices?.length) return null;
  const amounts = prices.map((price) => PRICE.exec(price.trim()));
  if (amounts.some((match) => !match)) return null;
  const values = amounts.map((match) => Number(match![2]));
  return { currency: amounts[0]![1], min: Math.min(...values), max: Math.max(...values) };
}

/** 1, 2 or 5 times a power of ten, so that the ticks are round numbers. */
function roundStep(rough: number): number {
  const power = 10 ** Math.floor(Math.log10(rough));
  return [1, 2, 5, 10].map((factor) => factor * power).find((step) => step >= rough) ?? 10 * power;
}

/**
 * One scale for all prices of a list, so that they can be compared at a glance. There is
 * none when fewer than two services have a price, or when they use several currencies.
 */
export function createPriceScale(priceRanges: (string[] | undefined)[]): PriceScale | null {
  const prices = priceRanges.map(parse);
  const known = prices.filter((price) => price !== null);
  if (known.length < 2 || known.some(({ currency }) => currency !== known[0].currency)) return null;
  const highest = Math.max(...known.map(({ max }) => max));
  if (highest <= 0) return null;
  const step = roundStep(highest / 4);
  const count = Math.ceil(highest / step);
  const end = count * step;
  return {
    currency: known[0].currency,
    end,
    ticks: Array.from({ length: count + 1 }, (_, index) => index * step),
    spans: prices.map((price) => price && { from: price.min / end, to: price.max / end }),
  };
}
