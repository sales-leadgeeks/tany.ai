import type { KnowledgeBase } from "./knowledge";

export type ChatIntro = {
  greeting: string;
  /** Example questions the visitor can send with one tap. */
  suggestions: string[];
};

/** What the chat shows before the first question, taken from the knowledge base. */
export function buildChatIntro({ profile, services, projects }: KnowledgeBase): ChatIntro {
  const names = services.slice(0, 3).map((service) => service.name);
  const project = projects.find((item) => item.isFeatured) ?? projects[0];
  const greeting = [
    profile.name ? `Halo! Saya asisten AI ${profile.name}.` : "Halo! Saya asisten AI di situs ini.",
    names.length ? `Tanyakan apa saja tentang ${new Intl.ListFormat("id-ID").format(names)}.` : "Ada yang bisa saya bantu?",
    project ? `Contoh proyek: ${project.title}.` : "",
  ];
  return {
    greeting: greeting.filter(Boolean).join(" "),
    suggestions: [
      "Berapa harga layanannya?",
      "Berapa lama pengerjaannya?",
      ...(project ? ["Apa saja contoh proyeknya?"] : []),
      ...names.map((name) => `Ceritakan tentang ${name}`),
    ],
  };
}
