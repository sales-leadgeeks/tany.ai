import { getI18n } from "@/lib/i18n/server";
import type { KnowledgeProfile } from "@/lib/knowledge";

export async function SiteFooter({ profile }: { profile: KnowledgeProfile }) {
  const { t, format } = await getI18n();
  return (
    <footer className="flex flex-wrap justify-between gap-x-8 gap-y-1 pt-2 text-fine text-ink-2">
      <p>
        © {new Date().getFullYear()} {profile.name || "tany.ai"}. {t("site.footer.credit")}
      </p>
      {profile.updatedAt ? <p>{t("site.footer.updated", { date: format.date(profile.updatedAt) })}</p> : null}
    </footer>
  );
}
