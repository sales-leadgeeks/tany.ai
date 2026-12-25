import type { Locale } from "./config";
import type { Translate } from "./translator";

const DEFAULT_CURRENCY = "IDR";
const SEPARATOR = " – ";
const LANGUAGE_TAGS: Record<Locale, string> = { id: "id-ID", en: "en-US" };

// Fixed on purpose: the server and the browser must render the same text, and
// the owner's local time is what matters in the admin panel.
const TIME_ZONE = process.env.NEXT_PUBLIC_TIME_ZONE || "Asia/Jakarta";

type DateValue = string | Date | null | undefined;

export type PriceRangeInput = {
  min?: number | null;
  max?: number | null;
  currency?: string | null;
};

function isAmount(value: number | null | undefined): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

/** Everything that is written differently per language, apart from the texts. */
export function createFormat(locale: Locale, t: Translate) {
  const tag = LANGUAGE_TAGS[locale];
  const numbers = new Intl.NumberFormat(tag, { maximumFractionDigits: 2 });
  const compact = new Intl.NumberFormat(tag, { notation: "compact", maximumFractionDigits: 1 });
  const relative = new Intl.RelativeTimeFormat(tag, { numeric: "auto" });
  // 24 hours in every language: browsers disagree about the space before AM and PM.
  const clock = { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: TIME_ZONE } as const;
  const day = { day: "numeric", month: "short" } as const;

  const dates = {
    date: new Intl.DateTimeFormat(tag, { ...day, year: "numeric", timeZone: TIME_ZONE }),
    dateTime: new Intl.DateTimeFormat(tag, { ...day, year: "numeric", ...clock }),
    time: new Intl.DateTimeFormat(tag, { ...clock, timeZoneName: "short" }),
    // For values that are calendar days ("2026-01-07T00:00:00Z"), not moments.
    day: new Intl.DateTimeFormat(tag, { ...day, timeZone: "UTC" }),
  };
  const dateFormatter = (formatter: Intl.DateTimeFormat) => (value: DateValue, fallback = "–") => {
    if (!value) return fallback;
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? fallback : formatter.format(date);
  };
  const date = dateFormatter(dates.date);
  const number = (value: number) => numbers.format(value);
  const decimals = (value: number, minimum: number, maximum: number) =>
    value.toLocaleString(tag, { minimumFractionDigits: minimum, maximumFractionDigits: maximum });
  const amount = (value: number, currency: string) => `${currency} ${number(value)}`;

  return {
    date,
    dateTime: dateFormatter(dates.dateTime),
    time: dateFormatter(dates.time),
    day: dateFormatter(dates.day),
    number,

    /** "20 jt", "20M". For the axis of a scale, where the exact number stands next to it. */
    compact: (value: number) => compact.format(value),

    percent: (fraction: number) => `${decimals(fraction * 100, 0, 1)}%`,

    duration: (milliseconds: number) =>
      milliseconds >= 1000
        ? t("common.seconds", { value: decimals(milliseconds / 1000, 0, 1) })
        : `${Math.round(milliseconds)} ms`,

    list: (items: string[]) => new Intl.ListFormat(tag).format(items),

    /** "5 menit yang lalu". Depends on the current time, so only use it on the client. */
    relativeTime(value: string, now = Date.now()): string {
      const minutes = Math.floor((now - new Date(value).getTime()) / 60_000);
      if (Number.isNaN(minutes)) return "–";
      if (minutes < 1) return t("common.justNow");
      if (minutes < 60) return relative.format(-minutes, "minute");
      if (minutes < 24 * 60) return relative.format(-Math.floor(minutes / 60), "hour");
      const days = Math.floor(minutes / (24 * 60));
      return days < 7 ? relative.format(-days, "day") : date(value);
    },

    /** Costs per call are fractions of a cent, so small amounts keep more digits. */
    usd(value: number): string {
      const digits = value === 0 ? 0 : value < 0.01 ? 5 : value < 1 ? 3 : 2;
      return `${locale === "id" ? "US$" : "$"}${decimals(value, Math.min(digits, 2), digits)}`;
    },

    /**
     * A numeric service price range with the currency code shown once. Only for
     * numeric prices; the price and budget labels of projects are free text.
     */
    priceRange({ min, max, currency }: PriceRangeInput): string {
      const code = currency?.trim() || DEFAULT_CURRENCY;
      if (isAmount(min) && isAmount(max)) return `${amount(min, code)}${SEPARATOR}${number(max)}`;
      if (isAmount(min)) return t("common.price.from", { amount: amount(min, code) });
      if (isAmount(max)) return t("common.price.upTo", { amount: amount(max, code) });
      return t("common.price.ask");
    },

    /**
     * The knowledge base's `priceRange` entries, e.g. ["IDR 5000000", "IDR 20000000"].
     * One entry renders as a plain amount (the API collapses min-only, max-only and
     * equal prices into one); two entries render as a range. Entries that are not
     * numeric are joined as they are.
     */
    knowledgePriceRange(priceRange: string[] | undefined, currency?: string): string {
      if (!priceRange || priceRange.length === 0) return "";
      const code = currency?.trim() || DEFAULT_CURRENCY;
      const amounts: number[] = [];
      for (const entry of priceRange) {
        const stripped = entry.trim().replace(/^[A-Za-z]{3}\s*/, "");
        if (!/^\d+(\.\d+)?$/.test(stripped)) return priceRange.join(SEPARATOR);
        amounts.push(Number(stripped));
      }
      return `${code} ${amounts.map(number).join(SEPARATOR)}`;
    },
  };
}

export type Format = ReturnType<typeof createFormat>;
