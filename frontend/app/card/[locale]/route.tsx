import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { notFound } from "next/navigation";
import { ImageResponse } from "next/og";

import { isLocale } from "@/lib/i18n/config";
import { createI18n } from "@/lib/i18n";
import { fetchKnowledgeBase, type KnowledgeProfile } from "@/lib/knowledge";
import { CARD_SIZE } from "@/lib/seo";
import { MESSAGES } from "@/messages";

// The profile can change at any time and the API is not reachable during a build.
export const dynamic = "force-dynamic";

/** The two voices of the site. ImageResponse cannot read variable fonts or WOFF2. */
const FONTS = Promise.all([
  readFile(join(process.cwd(), "assets/fonts/special-gothic-question.ttf")),
  readFile(join(process.cwd(), "assets/fonts/special-gothic-answer.ttf")),
]);

/** The image that chats and social networks show for a link to the site. */
export async function GET(_request: Request, { params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const { t } = createI18n(locale, MESSAGES[locale]);
  const profile: Partial<KnowledgeProfile> = await fetchKnowledgeBase().then(
    (base) => base.profile,
    () => ({}),
  );
  const [question, answer] = await FONTS;
  const name = (profile.name || "tany.ai").slice(0, 60);
  // Up to three lines of a long name fit above the rule.
  const nameSize = name.length > 36 ? 96 : name.length > 18 ? 128 : 168;
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "64px 72px",
          color: "#191a1e",
          backgroundColor: "#f2bfc8",
          fontFamily: "answer",
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
          <div style={{ fontFamily: "question", fontSize: nameSize, lineHeight: 0.92 }}>{name}</div>
          {profile.title ? <div style={{ fontSize: 44, lineHeight: 1.25 }}>{profile.title.slice(0, 90)}</div> : null}
        </div>
        <div style={{ borderTop: "2px solid #8f5561", paddingTop: 24, fontFamily: "question", fontSize: 52, lineHeight: 1.1 }}>
          {t("site.card.tagline")}
        </div>
      </div>
    ),
    {
      ...CARD_SIZE,
      fonts: [
        { name: "question", data: question },
        { name: "answer", data: answer },
      ],
      headers: { "Cache-Control": "public, max-age=3600, stale-while-revalidate=86400" },
    },
  );
}
