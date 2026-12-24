import type { Format } from "./i18n/format";
import type { Translate } from "./i18n/translator";
import type { KnowledgeBase } from "./knowledge";

export type ChatIntro = {
  greeting: string;
  /** Example questions the visitor can send with one tap. */
  suggestions: string[];
};

/** What the chat shows before the first question, taken from the knowledge base. */
export function buildChatIntro({ profile, services, projects }: KnowledgeBase, t: Translate, format: Format): ChatIntro {
  const names = services.slice(0, 3).map((service) => service.name);
  const project = projects.find((item) => item.isFeatured) ?? projects[0];
  const greeting = [
    profile.name ? t("site.intro.greetingNamed", { name: profile.name }) : t("site.intro.greeting"),
    names.length ? t("site.intro.topics", { topics: format.list(names) }) : t("site.intro.help"),
    project ? t("site.intro.project", { title: project.title }) : "",
  ];
  return {
    greeting: greeting.filter(Boolean).join(" "),
    suggestions: [
      t("site.intro.askPrice"),
      t("site.intro.askDuration"),
      ...(project ? [t("site.intro.askProjects")] : []),
      ...names.map((name) => t("site.intro.askAbout", { name })),
    ],
  };
}
