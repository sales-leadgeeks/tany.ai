import type { AIEffort } from "./types/admin";

const PROVIDER_LABELS: Record<string, string> = {
  gemini: "Google Gemini",
  openai: "OpenAI",
  anthropic: "Anthropic",
  ollama: "Ollama",
  leapcell: "Leapcell",
  mock: "Mock (jawaban contoh)",
};

export function providerLabel(name: string): string {
  return PROVIDER_LABELS[name] ?? name;
}

/** Colours belong to a provider, so a filter never repaints the others. */
export function providerColor(name: string): string {
  const slot = Object.keys(PROVIDER_LABELS).indexOf(name);
  return `var(--chart-${slot === -1 || slot > 4 ? 5 : slot + 1})`;
}

export const EFFORT_LABELS: Record<AIEffort, string> = {
  "": "Bawaan model",
  none: "Tanpa penalaran",
  low: "Rendah (lebih cepat)",
  medium: "Sedang",
  high: "Tinggi (lebih teliti)",
};

/** What happens to the temperature depends on the provider. */
export function temperatureHint(provider: string): string {
  switch (provider) {
    case "anthropic":
      return "Tidak didukung Anthropic, jadi diabaikan.";
    case "openai":
      return "OpenAI hanya memakainya kalau penalaran dimatikan.";
    case "gemini":
      return "Kosongkan untuk bawaan. Model Gemini terbaru mengabaikannya.";
    default:
      return "0 paling konsisten, 2 paling bervariasi. Kosongkan untuk bawaan.";
  }
}

type FailureDetails = { reason?: unknown; status?: unknown; message?: unknown };

/** Explains why a test failed, from the details of the API's 502 response. */
export function describeProviderFailure(details: unknown): string {
  const { reason, status, message } = (details ?? {}) as FailureDetails;
  const quote = typeof message === "string" && message ? ` Pesan penyedia: "${message}"` : "";
  if (status === 401 || status === 403) return `API key ditolak.${quote}`;
  if (status === 404) return `Model tidak ditemukan.${quote}`;
  if (status === 429) return `Kuota habis atau terlalu banyak permintaan.${quote}`;
  if (typeof status === "number" && status >= 500) return `Penyedia sedang bermasalah (HTTP ${status}).${quote}`;
  if (typeof status === "number" && status > 0) return `Permintaan ditolak (HTTP ${status}).${quote}`;
  if (quote) return `Penyedia melaporkan kesalahan.${quote}`;
  if (typeof reason === "string") {
    if (reason.includes("empty answer")) return "Model tidak menulis jawaban. Coba naikkan batas token.";
    if (reason.includes("refused to answer")) return "Penyedia menolak menjawab pertanyaan ini.";
    if (reason.includes("context window")) return "Pertanyaan terlalu panjang untuk model ini.";
    if (reason.includes("deadline exceeded")) return "Penyedia tidak menjawab tepat waktu.";
  }
  return "Penyedia tidak bisa dihubungi. Periksa alamat dan koneksi server.";
}
