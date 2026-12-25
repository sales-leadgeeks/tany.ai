import { clsx } from "clsx";

import { buttonClass } from "@/components/admin/ui/button";
import { getI18n } from "@/lib/i18n/server";
import type { KnowledgeProject } from "@/lib/knowledge";
import { lineAnchor } from "@/lib/marks";

import { AskAbout } from "./AskAbout";

const LINK = "inline-flex min-h-11 items-center text-small font-semibold underline decoration-control underline-offset-4 hover:decoration-ink @xl:min-h-8";

/** "https://www.example.com/a" is shown as "example.com/a": people read where a link goes. */
function address(url: string): string {
  return url.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "");
}

/**
 * Finished work as a stack of sheets. The projects that the owner features come first, and
 * the first of all is large.
 */
export async function ProjectList({ projects }: { projects: KnowledgeProject[] }) {
  const { t, format } = await getI18n();
  const factsOf = (project: KnowledgeProject) =>
    [
      [t("site.portfolio.category"), project.category],
      [t("site.portfolio.duration"), project.durationLabel],
      [t("site.portfolio.budget"), project.budgetLabel],
      [t("site.portfolio.package"), project.priceLabel],
      [t("site.portfolio.technology"), format.list(project.techStack)],
    ].filter(([, value]) => value);

  return (
    // The sheets behind the card need a place to be behind, and room above it.
    <div className="isolate pt-5">
      <ul className="ls-card ls-stack grid gap-3 p-2.5 sm:p-3 @xl:grid-cols-2">
        {projects.map((project, index) => {
          const isFirst = index === 0;
          // Without a neighbour in its row it takes the whole row.
          const isAlone = index === projects.length - 1 && index % 2 === 1;
          return (
            <li
              key={project.id}
              id={lineAnchor({ kind: "project", id: project.id })}
              className={clsx(
                "min-w-0",
                isFirst
                  ? "space-y-5 px-3.5 pt-5 pb-4 sm:px-6 sm:pt-6 @xl:col-span-2 @xl:grid @xl:grid-cols-[minmax(0,1fr)_minmax(0,14rem)] @3xl:grid-cols-[minmax(0,1fr)_minmax(0,17rem)] @xl:gap-x-10 @xl:space-y-0"
                  : "ls-well space-y-4 p-4 sm:p-6",
                isAlone && "@xl:col-span-2 @xl:grid @xl:grid-cols-2 @xl:gap-x-10 @xl:space-y-0",
              )}
            >
              <div className="space-y-2.5">
                <h3 className={isFirst ? "q-page" : "q-3"}>
                  <span className="mark mark-target">{project.title}</span>
                </h3>
                {project.description ? <p className={clsx("max-w-[34em]", isFirst ? "text-lead" : "text-small text-ink-2")}>{project.description}</p> : null}
                <div className="flex flex-wrap items-center gap-x-5">
                  <AskAbout question={t("site.intro.askAbout", { name: project.title })} className={isFirst ? buttonClass({ variant: "pill", className: "my-1" }) : LINK}>
                    {t("site.services.ask")}
                    <span className="sr-only">: {project.title}</span>
                  </AskAbout>
                  {project.projectUrl ? (
                    <a href={project.projectUrl} target="_blank" rel="noopener noreferrer" className={`${LINK} break-all`}>
                      {address(project.projectUrl)}
                      <span className="sr-only"> {t("common.newTab")}</span>
                    </a>
                  ) : null}
                </div>
              </div>
              <dl className="grid grid-cols-[6.5rem_minmax(0,1fr)] content-start gap-x-3 gap-y-1 text-small @xl:pt-1">
                {factsOf(project).map(([name, value]) => (
                  <div key={name} className="contents">
                    <dt className="text-ink-2">{name}</dt>
                    <dd className="min-w-0 font-semibold break-words">{value}</dd>
                  </div>
                ))}
              </dl>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
