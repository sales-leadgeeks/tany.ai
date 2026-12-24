import { notFound } from "next/navigation";
import { ImageResponse } from "next/og";

import { isLocale } from "@/lib/i18n/config";
import { createI18n } from "@/lib/i18n";
import { fetchKnowledgeBase, type KnowledgeProfile } from "@/lib/knowledge";
import { CARD_SIZE } from "@/lib/seo";
import { MESSAGES } from "@/messages";

// The profile can change at any time and the API is not reachable during a build.
export const dynamic = "force-dynamic";

/** The image that chats and social networks show for a link to the site. */
export async function GET(_request: Request, { params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const { t } = createI18n(locale, MESSAGES[locale]);
  const profile: Partial<KnowledgeProfile> = await fetchKnowledgeBase().then(
    (base) => base.profile,
    () => ({}),
  );
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          gap: 28,
          padding: 88,
          color: "#f1f5f9",
          backgroundColor: "#0d101c",
          backgroundImage: "radial-gradient(circle at 85% 10%, #3b3a8f, transparent 55%)",
        }}
      >
        <div style={{ fontSize: 84, fontWeight: 700, lineHeight: 1.1 }}>{(profile.name || "tany.ai").slice(0, 60)}</div>
        {profile.title ? (
          <div style={{ fontSize: 40, color: "#a5b4fc" }}>{profile.title.slice(0, 90)}</div>
        ) : null}
        <div style={{ fontSize: 32, color: "#94a3b8" }}>{t("site.card.tagline")}</div>
      </div>
    ),
    { ...CARD_SIZE, headers: { "Cache-Control": "public, max-age=3600, stale-while-revalidate=86400" } },
  );
}
