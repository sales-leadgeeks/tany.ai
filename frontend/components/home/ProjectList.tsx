import { getI18n } from "@/lib/i18n/server";
import type { KnowledgeProject } from "@/lib/knowledge";
import { lineAnchor } from "@/lib/marks";

import { AskAbout } from "./AskAbout";

const LINK =
  "inline-flex min-h-11 items-center text-small font-semibold underline decoration-control underline-offset-4 hover:decoration-ink @2xl:min-h-8";

/** "https://www.example.com/a" is shown as "example.com/a": people read where a link goes. */
function address(url: string): string {
  return url.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "");
}

/** Finished work with its facts. The projects that the owner features come first. */
export async function ProjectList({ projects }: { projects: KnowledgeProject[] }) {
  const { t, format } = await getI18n();
  return (
    <ul className="border-b border-rule">
      {projects.map((project) => {
        const facts = [
          [t("site.portfolio.category"), project.category],
          [t("site.portfolio.duration"), project.durationLabel],
          [t("site.portfolio.budget"), project.budgetLabel],
          [t("site.portfolio.package"), project.priceLabel],
          [t("site.portfolio.technology"), format.list(project.techStack)],
        ].filter(([, value]) => value);
        return (
          <li
            key={project.id}
            id={lineAnchor({ kind: "project", id: project.id })}
            className="space-y-4 border-t border-rule py-6 @2xl:grid @2xl:grid-cols-[minmax(0,1fr)_minmax(0,19rem)] @2xl:gap-x-10 @2xl:space-y-0"
          >
            <div className="space-y-2">
              <h3 className="q-3">
                <span data-kind="project" className="mark mark-target">
                  {project.title}
                </span>
              </h3>
              {project.description ? <p className="max-w-[34em]">{project.description}</p> : null}
              <div className="flex flex-wrap gap-x-6">
                <AskAbout question={t("site.intro.askAbout", { name: project.title })} className={LINK}>
                  {t("site.services.ask")}
                  <span className="sr-only">: {project.title}</span>
                </AskAbout>
              {project.projectUrl ? (
                <a
                  href={project.projectUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`${LINK} break-all`}
                >
                  {address(project.projectUrl)}
                  <span className="sr-only"> {t("common.newTab")}</span>
                </a>
              ) : null}
              </div>
            </div>
            <dl className="grid grid-cols-[7.5rem_minmax(0,1fr)] content-start gap-x-3 gap-y-1 text-small @2xl:pt-1">
              {facts.map(([name, value]) => (
                <div key={name} className="contents">
                  <dt className="text-ink-2">{name}</dt>
                  <dd className="min-w-0 break-words">{value}</dd>
                </div>
              ))}
            </dl>
          </li>
        );
      })}
    </ul>
  );
}
