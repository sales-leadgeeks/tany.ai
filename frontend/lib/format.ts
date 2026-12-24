const DEFAULT_CURRENCY = "IDR";
const SEPARATOR = " – ";

const numberFormatter = new Intl.NumberFormat("id-ID", {
  maximumFractionDigits: 2,
});

// Fixed on purpose: the server and the browser must render the same text, and
// the owner's local time is what matters in the admin panel.
const TIME_ZONE = process.env.NEXT_PUBLIC_TIME_ZONE || "Asia/Jakarta";

const dateFormatter = new Intl.DateTimeFormat("id-ID", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: TIME_ZONE,
});

const dateTimeFormatter = new Intl.DateTimeFormat("id-ID", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: TIME_ZONE,
});

const timeFormatter = new Intl.DateTimeFormat("id-ID", {
  hour: "2-digit",
  minute: "2-digit",
  timeZone: TIME_ZONE,
  timeZoneName: "short",
});

// For values that are calendar days ("2026-01-07T00:00:00Z"), not moments.
const dayFormatter = new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", timeZone: "UTC" });

const relativeFormatter = new Intl.RelativeTimeFormat("id-ID", { numeric: "auto" });

function format(formatter: Intl.DateTimeFormat, value: string | Date | null | undefined, fallback: string): string {
  if (!value) return fallback;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? fallback : formatter.format(date);
}

export function formatDate(value: string | Date | null | undefined, fallback = "–"): string {
  return format(dateFormatter, value, fallback);
}

export function formatDateTime(value: string | Date | null | undefined, fallback = "–"): string {
  return format(dateTimeFormatter, value, fallback);
}

export function formatTime(value: string | Date | null | undefined, fallback = "–"): string {
  return format(timeFormatter, value, fallback);
}

export function formatDay(value: string | Date | null | undefined, fallback = "–"): string {
  return format(dayFormatter, value, fallback);
}

/** "5 menit yang lalu". Depends on the current time, so only use it on the client. */
export function formatRelativeTime(value: string, now = Date.now()): string {
  const minutes = Math.floor((now - new Date(value).getTime()) / 60_000);
  if (Number.isNaN(minutes)) return "–";
  if (minutes < 1) return "Baru saja";
  if (minutes < 60) return relativeFormatter.format(-minutes, "minute");
  if (minutes < 24 * 60) return relativeFormatter.format(-Math.floor(minutes / 60), "hour");
  const days = Math.floor(minutes / (24 * 60));
  return days < 7 ? relativeFormatter.format(-days, "day") : formatDate(value);
}

export function formatPercent(fraction: number): string {
  return `${(fraction * 100).toLocaleString("id-ID", { maximumFractionDigits: 1 })}%`;
}

export function formatDuration(milliseconds: number): string {
  return milliseconds >= 1000
    ? `${(milliseconds / 1000).toLocaleString("id-ID", { maximumFractionDigits: 1 })} detik`
    : `${Math.round(milliseconds)} ms`;
}

export function formatNumber(value: number): string {
  return numberFormatter.format(value);
}

/** Costs per call are fractions of a cent, so small amounts keep more digits. */
export function formatUsd(value: number): string {
  const digits = value === 0 ? 0 : value < 0.01 ? 5 : value < 1 ? 3 : 2;
  return `US$${value.toLocaleString("id-ID", { minimumFractionDigits: Math.min(digits, 2), maximumFractionDigits: digits })}`;
}

export type PriceRangeInput = {
  min?: number | null;
  max?: number | null;
  currency?: string | null;
};

function isAmount(value: number | null | undefined): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function formatAmount(value: number, currency: string): string {
  return `${currency} ${numberFormatter.format(value)}`;
}

/**
 * Formats a numeric service price range with the currency code shown once.
 * Only for numeric service prices; project price_label/budget_label are free text.
 */
export function formatPriceRange({ min, max, currency }: PriceRangeInput): string {
  const code = currency?.trim() || DEFAULT_CURRENCY;
  const hasMin = isAmount(min);
  const hasMax = isAmount(max);

  if (hasMin && hasMax) {
    return `${code} ${numberFormatter.format(min)}${SEPARATOR}${numberFormatter.format(max)}`;
  }
  if (hasMin) return `Mulai ${formatAmount(min, code)}`;
  if (hasMax) return `Hingga ${formatAmount(max, code)}`;
  return "Hubungi untuk harga";
}

/**
 * Formats the knowledge-base `priceRange` entries (e.g. ["IDR 5000000", "IDR 20000000"]).
 * One entry renders as a plain amount (the backend collapses min-only, max-only and
 * min == max into a single entry); two entries render as a range. Entries that are not
 * numeric make the function return the raw strings joined with " – ".
 */
export function formatKnowledgePriceRange(
  priceRange: string[] | undefined,
  currency?: string,
): string {
  if (!priceRange || priceRange.length === 0) return "";

  const code = currency?.trim() || DEFAULT_CURRENCY;
  const amounts: number[] = [];

  for (const entry of priceRange) {
    const stripped = entry.trim().replace(/^[A-Za-z]{3}\s*/, "");
    if (!/^\d+(\.\d+)?$/.test(stripped)) {
      return priceRange.join(SEPARATOR);
    }
    amounts.push(Number(stripped));
  }

  if (amounts.length === 1) return formatAmount(amounts[0], code);
  return `${code} ${amounts.map((n) => numberFormatter.format(n)).join(SEPARATOR)}`;
}

export function initialsFromName(name: string): string {
  if (!name) return "TA";
  const tokens = name.trim().split(/\s+/);
  if (tokens.length === 1) {
    return tokens[0].slice(0, 2).toUpperCase();
  }
  return (tokens[0][0] + tokens[1][0]).toUpperCase();
}
