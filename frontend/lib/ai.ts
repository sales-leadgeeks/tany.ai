import type { MessageKey, Translate } from "./i18n/translator";
import type { AIEffort } from "./types/admin";

const PROVIDER_NAMES: Record<string, string> = {
  gemini: "Google Gemini",
  openai: "OpenAI",
  anthropic: "Anthropic",
  ollama: "Ollama",
  leapcell: "Leapcell",
};

export function providerLabel(t: Translate, name: string): string {
  return name === "mock" ? t("insights.ai.mock") : (PROVIDER_NAMES[name] ?? name);
}

/** Colours belong to a provider, so a filter never repaints the others. */
export function providerColor(name: string): string {
  const slot = Object.keys(PROVIDER_NAMES).indexOf(name);
  return `var(--chart-${slot === -1 || slot > 4 ? 5 : slot + 1})`;
}

export const EFFORT_LABELS: Record<AIEffort, MessageKey> = {
  "": "insights.ai.effort.default",
  none: "insights.ai.effort.none",
  low: "insights.ai.effort.low",
  medium: "insights.ai.effort.medium",
  high: "insights.ai.effort.high",
};

/** What happens to the temperature depends on the provider. */
export function temperatureHint(provider: string): MessageKey {
  switch (provider) {
    case "anthropic":
    case "openai":
    case "gemini":
      return `insights.ai.temperature.${provider}`;
    default:
      return "insights.ai.temperature.default";
  }
}

type FailureDetails = { reason?: unknown; status?: unknown; message?: unknown };

/** Explains why a test failed, from the details of the API's 502 response. */
export function describeProviderFailure(t: Translate, details: unknown): string {
  const { reason, status, message } = (details ?? {}) as FailureDetails;
  const cause = typeof reason === "string" ? reason : "";
  const values = { status: Number(status) };
  const explain = (): string => {
    if (status === 401 || status === 403) return t("insights.ai.failure.key");
    if (status === 404) return t("insights.ai.failure.model");
    if (status === 429) return t("insights.ai.failure.quota");
    if (values.status >= 500) return t("insights.ai.failure.server", values);
    if (values.status > 0) return t("insights.ai.failure.rejected", values);
    if (message) return t("insights.ai.failure.reported");
    if (cause.includes("empty answer")) return t("insights.ai.failure.empty");
    if (cause.includes("refused to answer")) return t("insights.ai.failure.refused");
    if (cause.includes("context window")) return t("insights.ai.failure.tooLong");
    if (cause.includes("deadline exceeded")) return t("insights.ai.failure.timeout");
    return t("insights.ai.failure.unreachable");
  };
  return typeof message === "string" && message ? `${explain()} ${t("insights.ai.failure.quote", { message })}` : explain();
}
