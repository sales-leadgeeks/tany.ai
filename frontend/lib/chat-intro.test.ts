import { describe, expect, it } from "vitest";

import { i18nFor } from "@/tests/helpers/render";

import { buildChatIntro } from "./chat-intro";
import type { KnowledgeBase } from "./knowledge";

const { t, format } = i18nFor();
const service = (name: string, order: number) => ({ id: name, name, order });

describe("buildChatIntro", () => {
  it("introduces the owner, services and featured project", () => {
    const base: KnowledgeBase = {
      profile: { name: "Tanya" },
      skills: [],
      services: ["A", "B", "C", "D"].map(service),
      projects: [
        { id: "1", title: "Biasa", techStack: [], isFeatured: false, order: 0 },
        { id: "2", title: "Unggulan", techStack: [], isFeatured: true, order: 1 },
      ],
    };
    const { greeting, suggestions } = buildChatIntro(base, t, format);
    expect(greeting).toBe("Halo! Saya asisten AI Tanya. Tanyakan apa saja tentang A, B, dan C. Contoh proyek: Unggulan.");
    expect(suggestions).toContain("Ceritakan tentang C");
    expect(suggestions).not.toContain("Ceritakan tentang D");
  });

  it("speaks English on the English page", () => {
    const english = i18nFor("en");
    const base: KnowledgeBase = { profile: { name: "Tanya" }, skills: [], services: ["A", "B"].map(service), projects: [] };
    const { greeting, suggestions } = buildChatIntro(base, english.t, english.format);
    expect(greeting).toBe("Hello! I am the AI assistant of Tanya. Ask me anything about A and B.");
    expect(suggestions).toContain("What do the services cost?");
  });

  it("makes no claims about an empty knowledge base", () => {
    const { greeting, suggestions } = buildChatIntro({ profile: { name: "" }, skills: [], services: [], projects: [] }, t, format);
    expect(greeting).toBe("Halo! Saya asisten AI di situs ini. Ada yang bisa saya bantu?");
    expect(suggestions).toHaveLength(2);
  });
});
