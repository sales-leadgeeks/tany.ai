import { describe, expect, it } from "vitest";

import { i18nFor } from "@/tests/helpers/render";

import { describeProviderFailure, providerColor, providerLabel } from "./ai";

const { t } = i18nFor();

describe("describeProviderFailure", () => {
  it.each([
    [{ status: 401, message: "bad key" }, /API key ditolak.*bad key/],
    [{ status: 404, message: "no such model" }, /Model tidak ditemukan/],
    [{ status: 429 }, /Kuota habis/],
    [{ status: 503 }, /bermasalah \(HTTP 503\)/],
    [{ status: 400, message: "temperature is not supported" }, /ditolak \(HTTP 400\).*temperature/],
    [{ status: 0, message: "overloaded" }, /melaporkan kesalahan.*overloaded/],
    [{ reason: "openai: provider returned an empty answer" }, /naikkan batas token/],
    [{ reason: "openai: provider refused to answer" }, /menolak menjawab/],
    [{ reason: "request does not fit into the context window" }, /terlalu panjang/],
    [{ reason: "context deadline exceeded" }, /tepat waktu/],
    [{ reason: "dial tcp: connection refused by host" }, /tidak bisa dihubungi/],
    [null, /tidak bisa dihubungi/],
  ])("explains %j", (details, text) => {
    expect(describeProviderFailure(t, details)).toMatch(text);
  });
});

describe("providers", () => {
  it("have their own colour and a readable name", () => {
    expect(new Set(["gemini", "openai", "anthropic", "ollama"].map(providerColor)).size).toBe(4);
    expect(providerLabel(t, "openai")).toBe("OpenAI");
    expect(providerLabel(t, "new-one")).toBe("new-one");
    expect(providerColor("new-one")).toBe("var(--chart-5)");
  });
});
