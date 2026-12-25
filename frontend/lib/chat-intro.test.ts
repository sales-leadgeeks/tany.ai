import { describe, expect, it } from "vitest";

import { i18nFor } from "@/tests/helpers/render";

import { buildChatIntro } from "./chat-intro";
import type { KnowledgeBase } from "./knowledge";

const { t } = i18nFor();
const base: KnowledgeBase = {
  profile: { name: "Tanya" },
  skills: [],
  services: [{ id: "a", name: "A", order: 0 }],
  projects: [{ id: "1", title: "Biasa", techStack: [], isFeatured: false, order: 0 }],
};

describe("buildChatIntro", () => {
  it("names the owner and says who answers", () => {
    const { greeting, promise, suggestions } = buildChatIntro(base, t);
    expect(greeting).toBe("<em>Tanya</em> langsung soal Tanya.");
    expect(promise).toBe("Asisten AI menjawab dari data yang ditulisnya sendiri.");
    expect(suggestions).toEqual([
      { topic: "price", question: "Berapa harga layanannya?" },
      { topic: "time", question: "Berapa lama pengerjaannya?" },
      { topic: "projects", question: "Apa saja contoh proyeknya?" },
    ]);
  });

  it("speaks English on the English page", () => {
    const { greeting, promise, suggestions } = buildChatIntro(base, i18nFor("en").t);
    expect(greeting).toBe("<em>Ask</em> about Tanya right here.");
    expect(promise).toContain("AI assistant");
    expect(suggestions[0].question).toBe("What do the services cost?");
  });

  it("does not offer to talk about projects that do not exist", () => {
    const { greeting, suggestions } = buildChatIntro({ profile: { name: "" }, skills: [], services: [], projects: [] }, t);
    expect(greeting).not.toMatch(/undefined|\{/);
    expect(suggestions).toHaveLength(2);
  });
});
