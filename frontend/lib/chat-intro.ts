import type { Translate } from "./i18n/translator";
import type { KnowledgeBase } from "./knowledge";

export type ChatIntro = {
  greeting: string;
  /** Questions the visitor can ask with one tap. Each line of the page adds its own. */
  suggestions: { topic: "price" | "time" | "projects"; question: string }[];
};

/** What the chat shows before the first question, taken from the knowledge base. */
export function buildChatIntro({ profile, projects }: KnowledgeBase, t: Translate): ChatIntro {
  return {
    greeting: profile.name ? t("site.intro.greetingNamed", { name: profile.name }) : t("site.intro.greeting"),
    suggestions: [
      { topic: "price", question: t("site.intro.askPrice") },
      { topic: "time", question: t("site.intro.askDuration") },
      ...(projects.length ? [{ topic: "projects" as const, question: t("site.intro.askProjects") }] : []),
    ],
  };
}
