import type { Metadata } from "next";
import localFont from "next/font/local";
import { notFound } from "next/navigation";

import { ChatWindow } from "@/components/chat/ChatWindow";
import { AskBar } from "@/components/home/AskBar";
import { AskScene } from "@/components/home/AskScene";
import type { ExampleLine } from "@/components/home/ask-scene";
import { ContactSection } from "@/components/home/ContactSection";
import { Marker } from "@/components/home/Marker";
import { PageSection } from "@/components/home/PageSection";
import { PriceList } from "@/components/home/PriceList";
import { ProjectList } from "@/components/home/ProjectList";
import { SiteFooter } from "@/components/home/SiteFooter";
import { SiteHeader } from "@/components/home/SiteHeader";
import { SkillList } from "@/components/home/SkillList";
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

/** For a single word, so the file has only the letters: 11 kB. See assets/fonts/README.md. */
const accent = localFont({ src: "../assets/fonts/dm-serif-display-italic.woff2", variable: "--font-accent", style: "italic", weight: "400", adjustFontFallback: false });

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
      <div className={`surface overflow-x-clip [--ask-width:27rem] xl:[--ask-width:32.5rem] ${accent.variable}`}>
        {/* A layer of its own, as large as the window: its light is in the corners of what is
            seen, and scrolling does not paint it again. */}
        <div aria-hidden="true" className="ls-ground fixed inset-0 -z-10" />
        <SiteHeader sections={sections} />
        <main id="main" className="lg:grid lg:grid-cols-[var(--ask-width)_minmax(0,1fr)]">
          <ChatWindow
            intro={buildChatIntro(knowledge, t)}
            // Only what is on the page can be marked on it.
            lines={linesOf({ services, projects, skills })}
            object={<Marker />}
          >
            <Identity profile={profile} />
          </ChatWindow>
          <div className="max-w-[70rem] space-y-24 px-4 pt-14 pb-10 sm:px-8 lg:space-y-28 lg:pt-28 lg:pr-10 lg:pl-20">
            {services.length || projects.length || skills.length ? (
              <div className="relative pb-28 lg:pb-0">
                <div className="space-y-24 lg:space-y-28">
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

/** What the opening scene can ask about the first service. The short one fits every field. */
function exampleLines([first]: KnowledgeService[], t: Translate): ExampleLine[] {
  const anchor = lineAnchor({ kind: "service", id: first.id });
  return [t("site.intro.askAbout", { name: first.name }), t("site.intro.askPrice")].map((question) => ({ anchor, question }));
}

/** A long word would break in the middle at the larger sizes. */
const longestWord = (text: string) => Math.max(...text.split(/\s+/).map((word) => word.length));

async function Identity({ profile }: { profile: KnowledgeProfile }) {
  const { t } = await getI18n();
  const role = [profile.title, profile.location].filter(Boolean).join(", ");
  const name = profile.name || "tany.ai";
  return (
    <div className="flow-root space-y-4 px-4 pt-7 pb-6 sm:px-6 lg:min-h-0 lg:overflow-y-auto short:space-y-2 short:pt-4 short:pb-4">
      {/* The highlighter lies here. Texts flow around it. */}
      <span aria-hidden="true" className="float-right mb-0 h-24 w-22 sm:w-28 lg:h-26 short:h-24" />
      {profile.avatarUrl ? (
        <div className="relative h-20 w-20 overflow-hidden rounded-[24px]">
          <AvatarImage
            src={profile.avatarUrl}
            alt={t("site.hero.photo", { name: profile.name })}
            name={profile.name}
            fallbackClassName="q-3 ls-glass flex h-full w-full items-center justify-center"
            fill
            className="object-cover"
            sizes="80px"
            priority
          />
        </div>
      ) : null}
      <h1 className={longestWord(name) > 12 ? "q-page" : "q-1 short:q-2"}>{name}</h1>
      <div className="hero-more max-w-[30em] space-y-1.5">
        {role ? <p className="font-semibold">{role}</p> : null}
        <p>{profile.bio || t("site.defaultBio")}</p>
      </div>
    </div>
  );
}
