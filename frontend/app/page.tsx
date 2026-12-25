import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { ChatWindow } from "@/components/chat/ChatWindow";
import { AskBar } from "@/components/home/AskBar";
import { AskScene } from "@/components/home/AskScene";
import type { ExampleLine } from "@/components/home/ask-scene";
import { ContactSection } from "@/components/home/ContactSection";
import { PageSection } from "@/components/home/PageSection";
import { PriceList } from "@/components/home/PriceList";
import { ProjectList } from "@/components/home/ProjectList";
import { SiteFooter } from "@/components/home/SiteFooter";
import { SiteHeader } from "@/components/home/SiteHeader";
import { SkillList } from "@/components/home/SkillList";
import { Desk } from "@/components/Desk";
import { AvatarImage } from "@/components/ui/AvatarImage";
import { buildChatIntro } from "@/lib/chat-intro";
import { I18nProvider } from "@/lib/i18n/client";
import { homePath, LOCALES } from "@/lib/i18n/config";
import { isApiError } from "@/lib/api-client";
import { getI18n, getMessages } from "@/lib/i18n/server";
import type { Translate } from "@/lib/i18n/translator";
import { fetchKnowledgeBase, type KnowledgeProfile, type KnowledgeService } from "@/lib/knowledge";
import { lineAnchor, linesOf } from "@/lib/marks";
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
  const { t } = await getI18n();
  const { profile, services, skills } = knowledge;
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
      <a href="#main" className="skip-link">
        {t("common.skipToContent")}
      </a>
      <div className="[--ask-width:26rem] [--control-radius:0.75rem] xl:[--ask-width:31rem]">
        <SiteHeader sections={sections} />
        <main id="main" className="lg:grid lg:grid-cols-[var(--ask-width)_minmax(0,1fr)]">
          <ChatWindow
            intro={buildChatIntro(knowledge, t)}
            // Only what is on the page can be marked on it.
            lines={linesOf({ services, projects, skills })}
            scene={<Desk />}
          >
            <Identity profile={profile} />
          </ChatWindow>
          <div className="max-w-[68rem] space-y-24 px-5 pt-14 pb-10 sm:px-8 lg:px-14 lg:pt-28">
            {services.length || projects.length || skills.length ? (
              <div className="relative pb-28 lg:pb-0">
                <div className="space-y-24">
                {services.length ? (
                  <PageSection id="services" question={t("site.services.title")}>
                    <PriceList services={services} />
                    <AskScene lines={exampleLines(services, t)} />
                  </PageSection>
                ) : null}
                {projects.length ? (
                  <PageSection id="portfolio" question={t("site.portfolio.title")}>
                    <ProjectList projects={projects} />
                  </PageSection>
                ) : null}
                {skills.length ? (
                  <PageSection id="skills" question={t("site.skills.title")}>
                    <SkillList skills={skills} />
                  </PageSection>
                ) : null}
                </div>
                <AskBar />
              </div>
            ) : null}
            <ContactSection profile={profile} />
            <SiteFooter profile={profile} />
          </div>
        </main>
      </div>
    </I18nProvider>
  );
}

/** The questions that the list itself asks, and a short one for fields that are too narrow. */
function exampleLines(services: KnowledgeService[], t: Translate): ExampleLine[] {
  const lines = services.map(({ id, name }) => ({ anchor: lineAnchor({ kind: "service", id }), question: t("site.intro.askAbout", { name }) }));
  return [...lines, { anchor: lines[0].anchor, question: t("site.intro.askPrice") }];
}

/** A long word would break in the middle at the largest size. */
const longestWord = (text: string) => Math.max(...text.split(/\s+/).map((word) => word.length));

async function Identity({ profile }: { profile: KnowledgeProfile }) {
  const { t } = await getI18n();
  const role = [profile.title, profile.location].filter(Boolean).join(", ");
  const name = profile.name || "tany.ai";
  return (
    <div className="space-y-4 pt-6 lg:pt-12 short:space-y-2 short:pt-6">
      {profile.avatarUrl ? (
        <div className="relative h-20 w-20 overflow-hidden rounded-control">
          <AvatarImage
            src={profile.avatarUrl}
            alt={t("site.hero.photo", { name: profile.name })}
            name={profile.name}
            fallbackClassName="q-3 flex h-full w-full items-center justify-center bg-ask-field"
            fill
            className="object-cover"
            sizes="80px"
            priority
          />
        </div>
      ) : null}
      <h1 className={longestWord(name) > 12 ? "q-2" : "q-1 short:q-2"}>{name}</h1>
      <div className="max-w-[27em] space-y-2 text-lead">
        {role ? <p className="font-semibold">{role}</p> : null}
        <p>{profile.bio || t("site.defaultBio")}</p>
      </div>
    </div>
  );
}
