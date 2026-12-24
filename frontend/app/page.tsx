import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { MapPin, MessageCircle } from "lucide-react";
import { clsx } from "clsx";

import { ChatWindow } from "@/components/chat/ChatWindow";
import { ContactSection } from "@/components/home/ContactSection";
import { PortfolioShowcase } from "@/components/home/PortfolioShowcase";
import { Section } from "@/components/home/Section";
import { ServiceGrid } from "@/components/home/ServiceGrid";
import { SiteFooter } from "@/components/home/SiteFooter";
import { SiteHeader } from "@/components/home/SiteHeader";
import { Tags } from "@/components/home/Tags";
import { AmbientBackground } from "@/components/ui/AmbientBackground";
import { AvatarImage } from "@/components/ui/AvatarImage";
import { PointerEffects } from "@/components/ui/PointerEffects";
import { buildChatIntro } from "@/lib/chat-intro";
import { initialsFromName } from "@/lib/format";
import { I18nProvider } from "@/lib/i18n/client";
import { homePath, LOCALES } from "@/lib/i18n/config";
import { isApiError } from "@/lib/api-client";
import { getI18n, getMessages } from "@/lib/i18n/server";
import { fetchKnowledgeBase, type KnowledgeProfile, type KnowledgeProject } from "@/lib/knowledge";
import { CARD_SIZE, languageAlternates, OPEN_GRAPH_LOCALES } from "@/lib/seo";
import { siteOrigin } from "@/lib/site";
import { serializeJsonLd, structuredData } from "@/lib/structured-data";

const MAX_PROJECTS = 5;

export async function generateMetadata(): Promise<Metadata> {
  let profile: KnowledgeProfile;
  try {
    ({ profile } = await fetchKnowledgeBase());
  } catch {
    return {}; // the page itself reports the failure; the layout has defaults
  }
  const { t, locale } = await getI18n();
  const url = homePath(locale);
  const images = [{ url: `/card/${locale}`, ...CARD_SIZE, alt: t("site.card.alt") }];
  const name = profile.name || "tany.ai";
  const title = profile.title ? `${name} – ${profile.title}` : name;
  const description = (profile.bio || t("site.defaultBio")).slice(0, 200);
  return {
    title,
    description,
    alternates: { canonical: url, languages: languageAlternates(await siteOrigin()) },
    openGraph: {
      type: "website",
      locale: OPEN_GRAPH_LOCALES[locale],
      alternateLocale: LOCALES.filter((other) => other !== locale).map((other) => OPEN_GRAPH_LOCALES[other]),
      siteName: name,
      url,
      title,
      description,
      images,
    },
    twitter: { card: "summary_large_image", title, description, images },
  };
}

export default async function HomePage() {
  const knowledge = await fetchKnowledgeBase().catch((error: unknown) => {
    // A domain that points here but belongs to no site of this installation.
    if (isApiError(error) && error.status === 404) notFound();
    throw error;
  });
  const { t, format } = await getI18n();
  const { profile, services } = knowledge;
  const projects = [...knowledge.projects]
    .sort((a, b) => Number(b.isFeatured) - Number(a.isFeatured))
    .slice(0, MAX_PROJECTS);
  const sections = [
    { id: "chat", label: t("site.nav.chat") },
    ...(services.length ? [{ id: "services", label: t("site.nav.services") }] : []),
    ...(projects.length ? [{ id: "portfolio", label: t("site.nav.portfolio") }] : []),
    { id: "contact", label: t("site.nav.contact") },
  ];

  return (
    <I18nProvider messages={await getMessages("site", "chat", "errors")}>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(structuredData(knowledge, await siteOrigin())) }}
      />
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:text-white"
      >
        {t("common.skipToContent")}
      </a>
      <PointerEffects />
      <SiteHeader name={profile.name || "tany.ai"} sections={sections} />
      <main id="main" className="relative bg-app">
        <AmbientBackground />
        <div className="relative mx-auto flex max-w-6xl flex-col gap-24 px-6 py-14 lg:px-10 lg:py-20">
          <Hero profile={profile} project={projects[0]} />

          <Section
            id="chat"
            eyebrow={t("site.chat.eyebrow")}
            title={t("site.chat.title")}
            description={t("site.chat.description")}
          >
            <div className="space-y-3">
              <div className="h-[min(42rem,85dvh)] rounded-3xl border border-border bg-card/80 p-3 shadow-sm sm:p-6">
                <ChatWindow intro={buildChatIntro(knowledge, t, format)} />
              </div>
              <p className="text-xs text-muted-foreground">
                {t("site.chat.notice")}
                {profile.updatedAt ? ` ${t("site.chat.updated", { date: format.date(profile.updatedAt) })}` : null}
              </p>
            </div>
          </Section>

          {services.length ? (
            <Section
              id="services"
              eyebrow={t("site.nav.services")}
              title={t("site.services.title")}
              description={t("site.services.description")}
            >
              <ServiceGrid services={services} />
            </Section>
          ) : null}

          {projects.length ? (
            <Section
              id="portfolio"
              eyebrow={t("site.nav.portfolio")}
              title={t("site.portfolio.title")}
              description={t("site.portfolio.description")}
            >
              <PortfolioShowcase projects={projects} />
            </Section>
          ) : null}

          <ContactSection profile={profile} />
        </div>
      </main>
      <SiteFooter profile={profile} sections={sections} />
    </I18nProvider>
  );
}

async function Hero({ profile, project }: { profile: KnowledgeProfile; project?: KnowledgeProject }) {
  const { t } = await getI18n();
  const initialsClass = "flex h-full w-full items-center justify-center text-xl font-semibold";
  return (
    <section className={clsx("grid gap-10 lg:items-center lg:gap-16", project && "lg:grid-cols-[1.2fr_1fr]")}>
      <div className="space-y-6">
        <div className="flex items-center gap-5">
          <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-3xl border border-border bg-muted">
            {profile.avatarUrl ? (
              <AvatarImage
                src={profile.avatarUrl}
                alt={t("site.hero.photo", { name: profile.name })}
                name={profile.name}
                fallbackClassName={initialsClass}
                fill
                className="object-cover"
                sizes="80px"
                priority
              />
            ) : (
              <div aria-hidden="true" className={initialsClass}>
                {initialsFromName(profile.name)}
              </div>
            )}
          </div>
          <div className="min-w-0 space-y-2">
            <h1 className="font-display text-4xl leading-tight tracking-tight sm:text-5xl">{profile.name || "tany.ai"}</h1>
            {profile.title ? <p className="text-lg font-medium text-link">{profile.title}</p> : null}
          </div>
        </div>
        <p className="max-w-xl text-lg leading-relaxed text-foreground/80">{profile.bio || t("site.defaultBio")}</p>
        {profile.location ? (
          <p className="inline-flex items-center gap-2 text-sm text-muted-foreground">
            <MapPin className="h-4 w-4" aria-hidden="true" /> {profile.location}
          </p>
        ) : null}
        <div className="flex flex-wrap items-center gap-4">
          <span data-pointer-effect="pull" className="inline-block">
            <a
              href="#chat"
              className="btn-accent inline-flex min-h-12 items-center gap-2 rounded-xl px-6 text-base font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            >
              <MessageCircle className="h-5 w-5" aria-hidden="true" /> {t("site.hero.startChat")}
            </a>
          </span>
          <a
            href="#contact"
            className="inline-flex min-h-12 items-center px-2 text-base font-semibold text-link underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {t("site.hero.sendMessage")}
          </a>
        </div>
      </div>
      {project ? (
        <article className="space-y-4 rounded-3xl border border-border bg-card/80 p-6 shadow-sm sm:p-8">
          <p className="text-sm font-semibold text-link">{t("site.hero.highlight")}</p>
          <h2 className="font-display text-2xl leading-tight sm:text-3xl">{project.title}</h2>
          {project.description ? <p className="leading-relaxed text-foreground/80">{project.description}</p> : null}
          <Tags items={[project.category, project.durationLabel && t("site.duration", { duration: project.durationLabel }), ...project.techStack.slice(0, 3)]} />
        </article>
      ) : null}
    </section>
  );
}
