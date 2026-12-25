import type { Translate } from "./i18n/translator";
import type { KnowledgeBase } from "./knowledge";

export type ChatIntro = {
  greeting: string;
  /** Questions the visitor can ask with one tap. Each line of the page adds its own. */
  suggestions: string[];
};

/** What the chat shows before the first question, taken from the knowledge base. */
export function buildChatIntro({ profile, projects }: KnowledgeBase, t: Translate): ChatIntro {
  return {
    greeting: profile.name ? t("site.intro.greetingNamed", { name: profile.name }) : t("site.intro.greeting"),
    suggestions: [
      t("site.intro.askPrice"),
      t("site.intro.askDuration"),
      ...(projects.length ? [t("site.intro.askProjects")] : []),
    ],
  };
}
