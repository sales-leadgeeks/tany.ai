import { ArrowUpRight, Sparkles } from "lucide-react";
import { clsx } from "clsx";

import { getI18n } from "@/lib/i18n/server";
import type { KnowledgeProject } from "@/lib/knowledge";

import { Tags } from "./Tags";

export function PortfolioShowcase({ projects }: { projects: KnowledgeProject[] }) {
  return (
    <ul className="grid gap-6 md:grid-cols-2">
      {projects.map((project, index) => (
        <li key={project.id} className={clsx("reveal", project.isFeatured && index < 2 && "md:col-span-2")}>
          <ProjectCard project={project} />
        </li>
      ))}
    </ul>
  );
}

async function ProjectCard({ project }: { project: KnowledgeProject }) {
  const { t } = await getI18n();
  return (
    <article
      data-pointer-effect="tilt"
      className="flex h-full flex-col gap-5 rounded-3xl border border-border bg-card/80 p-6 shadow-sm transition-colors hover:border-ring/60 sm:p-8"
    >
      {project.isFeatured ? (
        <p className="inline-flex items-center gap-2 text-sm font-semibold text-link">
          <Sparkles className="h-4 w-4" aria-hidden="true" /> {t("site.portfolio.featured")}
        </p>
      ) : null}
      <h3 className="font-display text-2xl leading-tight">{project.title}</h3>
      {project.description ? <p className="leading-relaxed text-foreground/80">{project.description}</p> : null}
      <Tags
        items={[
          project.category,
          project.durationLabel && t("site.duration", { duration: project.durationLabel }),
          project.priceLabel,
          project.budgetLabel,
        ]}
      />
      {project.techStack.length ? (
        <p className="text-sm text-muted-foreground">
          <span className="sr-only">{t("site.portfolio.technology")} </span>
          {project.techStack.join(" · ")}
        </p>
      ) : null}
      {project.projectUrl ? (
        <a
          href={project.projectUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-auto inline-flex min-h-11 w-fit items-center gap-2 text-sm font-semibold text-link underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {t("site.portfolio.view")}
          <span className="sr-only">
            {project.title} {t("common.newTab")}
          </span>
          <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
        </a>
      ) : null}
    </article>
  );
}
