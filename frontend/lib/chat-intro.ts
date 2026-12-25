import type { Translate } from "./i18n/translator";
import type { KnowledgeBase } from "./knowledge";

export type ChatIntro = {
  /** One sentence. The word in <em> gets a voice of its own. */
  greeting: string;
  /** Where the answers come from. */
  promise: string;
  /** Questions the visitor can ask with one tap. Each line of the page adds its own. */
  suggestions: { topic: "price" | "time" | "projects"; question: string }[];
};

/** What the chat shows before the first question, taken from the knowledge base. */
export function buildChatIntro({ profile, projects }: KnowledgeBase, t: Translate): ChatIntro {
  return {
    greeting: profile.name ? t("site.intro.greetingNamed", { name: profile.name }) : t("site.intro.greeting"),
    promise: profile.name ? t("site.intro.promiseNamed") : t("site.intro.promise"),
    suggestions: [
      { topic: "price", question: t("site.intro.askPrice") },
      { topic: "time", question: t("site.intro.askDuration") },
      ...(projects.length ? [{ topic: "projects" as const, question: t("site.intro.askProjects") }] : []),
    ],
  };
}
